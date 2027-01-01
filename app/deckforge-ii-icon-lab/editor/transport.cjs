'use strict';
// D200X device-only transport. One owner for page and keep-alive HID writes.
// Do not reuse the legacy editor, action handlers or plugin infrastructure.
const { EventEmitter } = require('node:events');
const { createHash } = require('node:crypto');
const { Deck } = require('../lib/deck');
const { buildPage, buildKeyUpdate, COLUMNS, WIDE_INDEX } = require('../lib/page');
const { PROTO } = require('../lib/protocol');

const KEEPALIVE_MS = 5000;
const CONNECTED_SLEEP_RENEW_MS = 60_000;
// Never dim the hardware screen below a visible safety floor.
const MIN_BRIGHTNESS = 20;
const RECONNECT_MS = 4000;
const TICK_MS = 1000;
// Valid D200X mode-2 packet: numeric placeholders and HH:mm:ss, not empty fields.
const IMAGE_MODE_PAYLOAD = Buffer.from('2|0|0|00:00:00|0', 'ascii');

// Only a complete page is eligible for the bounded ZIP cache. It is a
// compression cache, not an acknowledgement or proof of device display.
const MAX_PAGE_CACHE_BYTES=8*1024*1024;
const MAX_INCREMENTAL_WRITES=16;
function fullPageSignature(images,mode){
  if(!Array.isArray(images)||images.length!==14)return null;
  const seen=new Set(),slots=[];
  for(const image of images){
    if(!Number.isInteger(image?.index)||image.index<0||image.index>=14||seen.has(image.index)||!Buffer.isBuffer(image.png))return null;
    seen.add(image.index);
    slots[image.index]=createHash('sha256').update(image.png).digest('hex');
  }
  return JSON.stringify([mode,slots]);
}
// Never infer eligibility from bitmap equality alone: only a caller-confirmed
// live update on an established PAGE can be considered. The production
// caller does not opt in until the firmware behavior is verified.
function singleChangedKey(previous,next){
  if(!previous||!next)return null;
  const [oldMode,oldSlots]=JSON.parse(previous),[newMode,newSlots]=JSON.parse(next);
  if(oldMode!=='blank'||newMode!==oldMode||oldSlots[WIDE_INDEX]!==newSlots[WIDE_INDEX])return null;
  const changed=newSlots.map((v,i)=>v!==oldSlots[i]?i:-1).filter(i=>i>=0);
  return changed.length===1&&changed[0]<WIDE_INDEX?changed[0]:null;
}
class D200XTransport extends EventEmitter {
  constructor(options = {}) {
    super();
    this.deck = options.deck || new Deck();
    this.buildPage = options.buildPage || buildPage;
    this.buildKeyUpdate=options.buildKeyUpdate||buildKeyUpdate;
    this.incrementalKeys=options.incrementalKeys===true;
    this.directImages=options.directImages===true;this.directBase=null;this.directFault=false;
    this.incrementalFault=false;
    this.incrementalBase=null;
    this.incrementalCount=0;
    this.now = options.now || (() => Date.now());
    this.timer = null;
    this.connecting = null;
    this.inFlight = false;
    this.pending = null;
    this.currentImages = null;
    this.currentPageToken=null;
    this.pageZipCache = null;
    this.wideMode = 'blank';
    this.appliedWideMode = null;
    this.closed = false;
    this.wasConnected = false;
    this.lastWriteAt = 0;
    this.lastConnectAttempt = 0;
    this.brightness = null; // Never invent/override the user's brightness.
    this.session = 0;
    this.sleeping = false;
    this.connectedSleepSeconds = options.connectedSleepSeconds || 0;
    this.nextConnectedSleepAt = 0;
    // II opts into input gating for the shared transport. Legacy clients keep their existing contract.
    this.guardWakeInput=options.guardWakeInput===true;this.inputSuspended=this.guardWakeInput;
    this.suppressedKeys=new Set();this.forwardedDown=new Set();
    this.deck.on('status', status => {
      if(this.closed)return;
      const connected = Boolean(status.connected);
      if(this.guardWakeInput&&(!connected||!this.wasConnected)){
        this.inputSuspended=true;this.suppressedKeys.clear();this.forwardedDown.clear();
      }
      this.emit('status', status);
      if (!connected) {
        if (this.wasConnected) this.log('disconnect', status.message || 'Disconnected');
        this.wasConnected = false;
        this.appliedWideMode = null;
        this.incrementalBase=null;this.incrementalCount=0;this.directBase=null;this.directFault=false;
        // A failed large page transfer must not discard the saved page.
        if (this.currentImages) this.pending = this.currentImages;
        return;
      }
      if (!this.wasConnected) {
        this.wasConnected = true;
        this.sleeping = false;
        this.session++;
        this.lastWriteAt = this.now();
        this.log('connected', 'HID connection opened; restoring saved page');
        if (this.currentImages) this.schedule(this.currentImages, this.wideMode);
      }
      // Device info may cause repeated connected status events. Do not resend
      // the entire page for each such event.
    });
    this.deck.on('key', event => {
      if(this.guardWakeInput){
        if(this.closed||!this.deck.connected)return;
        const id=String(event.kind)+':'+String(event.index);
        const down=event.pressed===true,up=event.state===0||event.kind===1&&event.pressed===false;
        if(this.sleeping||this.inputSuspended){
          if(down)this.suppressedKeys.add(id);
          if(up)this.suppressedKeys.delete(id);
          if(this.sleeping&&down)try{this.wakeDisplay();}catch(error){this.emit('error-message',String(error?.message||error));}
          return;
        }
        if(this.suppressedKeys.has(id)){if(up)this.suppressedKeys.delete(id);return;}
        if(down)this.forwardedDown.add(id);if(up)this.forwardedDown.delete(id);
        this.emit('key',event);return;
      }
      if(this.sleeping&&event.pressed===true){
        try{this.wakeDisplay();}catch(error){this.emit('error-message',String(error?.message||error));}
        // First key wakes the screen; it must not also run a dangerous action.
        return;
      }
      if(!this.sleeping)this.emit('key',event);
    });
    this.deck.on('brightness', value => {
      if (Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 100)
        this.brightness = Math.round(Number(value));
    });
    this.deck.on('error', message => this.emit('error-message', String(message)));
  }

  log(type, detail,metrics={}) {
    const info = { type, detail, at: new Date(this.now()).toISOString(),session:this.session,...metrics };
    this.emit('diagnostic', info);
  }

  async connect() {
    if (this.closed || this.deck.connected || this.connecting) return this.connecting;
    this.lastConnectAttempt = this.now();
    this.connecting = Promise.resolve().then(() => this.deck.connectAsync());
    try {
      const result=await this.connecting;
      // An asynchronous HID scan can finish after stop(). Close the late handle.
      if(this.closed){if(this.deck.connected)this.deck.disconnect('Editor closed');return false;}
      return result;
    }
    catch (error) {
      this.emit('error-message', String(error?.message || error));
      return false;
    } finally {
      this.connecting = null;
    }
  }

  async start() {
    if (this.closed) return;
    await this.connect();
    if (this.closed || this.timer) return;
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.emit('status', this.deck.status());
  }

  tick() {
    if (this.closed) return;
    if (!this.deck.connected) {
      if (!this.connecting && this.now() - this.lastConnectAttempt >= RECONNECT_MS)
        this.connect().catch(error => this.emit('error-message', String(error?.message || error)));
      return;
    }
    if (this.sleeping || this.inFlight) return;
    // Keep the firmware timeout armed even if the host later stops unexpectedly.
    if (this.connectedSleepSeconds && this.now() >= this.nextConnectedSleepAt) {
      try { this.armConnectedSleep(); }
      catch (error) {
        this.log('write-failure', 'Connected sleep renewal failed');
        this.emit('error-message', String(error?.message || error));
        return;
      }
    }
    if (this.pending || this.now() - this.lastWriteAt < KEEPALIVE_MS) return;
    // Native clock and stats modes have their own firmware update timer.
    if (this.brightness === null && this.wideMode !== 'blank') return;
    try {
      // Re-state known brightness (as OpenDeck does) without redrawing keys.
      // When no brightness has ever been observed, use the existing image-mode
      // time packet used by D200X controllers; don't change brightness blindly.
      if (this.brightness !== null) this.deck.setBrightness(this.brightness);
      if (this.wideMode === 'blank' || this.brightness === null)
        this.deck.sendFrame(0, PROTO.CLOCK, IMAGE_MODE_PAYLOAD);
      this.lastWriteAt = this.now();
      this.log('keepalive', this.brightness === null ? 'image-mode packet' : 'existing brightness');
    } catch (error) {
      this.log('write-failure', 'Keep-alive failed');
      this.emit('error-message', String(error?.message || error));
      // Deck.sendFrame already drops an invalid handle.
    }
  }

  setSafeBrightness(value) {
    if(this.closed||!this.deck.connected)throw new Error('D200X가 연결되지 않았습니다.');
    if(!Number.isInteger(value)||value<MIN_BRIGHTNESS||value>100)
      throw new Error('밝기는 20~100% 범위만 설정할 수 있습니다.');
    this.deck.setBrightness(value);
    this.brightness=value;
    this.lastWriteAt=this.now();
    this.log('brightness-change',String(value));
    return value;
  }

  adjustBrightness(direction,count=1) {
    if(this.closed||!this.deck.connected)throw new Error('D200X가 연결되지 않았습니다.');
    if(this.brightness===null)throw new Error('기기 밝기 값을 아직 확인하지 못했습니다.');
    if(![-1,1].includes(direction)||![1,2,5,10].includes(count))throw new Error('잘못된 밝기 조절 요청입니다.');
    const next=Math.max(MIN_BRIGHTNESS,Math.min(100,this.brightness+direction*count));
    if(next!==this.brightness){
      this.deck.setBrightness(next);this.brightness=next;
      this.lastWriteAt=this.now();this.log('brightness-change',String(next));
    }
    return next;
  }

  suspendInput(){
    if(!this.guardWakeInput)return;
    for(const id of this.forwardedDown)this.suppressedKeys.add(id);
    this.forwardedDown.clear();
    if(!this.inputSuspended){this.inputSuspended=true;this.emit('input-suspended',true);}
  }
  completedSync(details){
    if(this.guardWakeInput&&this.inputSuspended&&!this.closed&&!this.sleeping&&this.deck.connected&&(!details.pageToken||details.pageToken===this.currentPageToken)){
      this.inputSuspended=false;this.emit('input-suspended',false);
    }
    this.emit('synced',details);
  }

  armConnectedSleep(){
    this.deck.setSleepTime(this.connectedSleepSeconds);
    this.nextConnectedSleepAt = this.now() + CONNECTED_SLEEP_RENEW_MS;
  }

  sleepDisplay(){
    if(this.closed||!this.deck.connected)throw new Error('D200X가 연결되지 않았습니다.');
    if(this.sleeping)return true;
    // Native Ulanzi D200X SLEEP protocol; a one-second idle timer.
    this.deck.setSleepTime(1);
    this.sleeping=true;
    this.suspendInput();
    this.incrementalBase=null;this.incrementalCount=0;this.directBase=null;
    this.lastWriteAt=this.now();
    this.log('display-sleep','Native device sleep requested');
    return true;
  }

  wakeDisplay(){
    if(this.closed||!this.deck.connected)throw new Error('D200X가 연결되지 않았습니다.');
    if(!this.sleeping)return true;
    this.deck.setSleepTime(0);
    this.sleeping=false;
    this.lastWriteAt=this.now();
    if(this.currentImages)this.schedule(this.currentImages,this.wideMode);
    this.log('display-wake','Display sleep disabled; page restore requested');
    if(this.connectedSleepSeconds)this.armConnectedSleep();
    return true;
  }

  schedule(images,wideMode='blank',liveOnly=false,pageToken=this.currentPageToken) {
    if(!['blank','clock','stats'].includes(wideMode))return;
    if (this.closed) return;
    // A full request invalidates eligibility immediately, even if a newer
    // live request supersedes it before compression or transmission.
    if(liveOnly!==true||wideMode!==this.wideMode){this.incrementalBase=null;this.incrementalCount=0;}
    if(this.directImages&&(pageToken!==this.currentPageToken||wideMode!==this.wideMode))this.directBase=null;
    this.wideMode=wideMode;
    this.currentImages = images;
    this.currentPageToken=pageToken;
    this.pending = images;
    this.flush().catch(error => this.emit('error-message', String(error?.message || error)));
  }

  async flushDirectKeys(images,signature,mode,pageToken,generation){
    const base=this.directBase;
    if(!this.directImages||this.directFault||!base||!signature||base.token!==pageToken||base.mode!==mode||this.appliedWideMode!==mode)return false;
    const [,next]=JSON.parse(signature),slots=base.slots.slice();
    if(slots[WIDE_INDEX]!==next[WIDE_INDEX])return false;
    const changed=next.flatMap((hash,index)=>hash!==slots[index]?[index]:[]);
    if(!changed.length){this.completedSync({slots:0,kind:'unchanged',...(pageToken?{pageToken}:{})});return true;}
    try{
      for(const index of changed){
        const image=images.find(item=>item.index===index),keyZip=await this.buildKeyUpdate(image);
        if(this.pending||this.closed||!this.deck.connected||generation!==this.session||this.directBase!==base)return true;
        if(this.sleeping){this.pending=this.currentImages;return true;}
        this.deck.pushKey(keyZip);slots[index]=next[index];base.slots=slots.slice();this.lastWriteAt=this.now();
        this.log('key-sent','slot '+(index+1)+' · '+keyZip.length+' ZIP bytes',{slot:index,slots:1,zipBytes:keyZip.length,format:image.format||'png',imageBytes:image.png.length,wideMode:mode,incremental:true});
      }
      this.completedSync({slots:changed.length,kind:'key',...(pageToken?{pageToken}:{})});return true;
    }catch(error){
      this.directBase=null;this.directFault=!!this.deck.connected;
      this.log('key-fallback','KEY failed; complete PAGE required',{message:String(error?.message||error),wideMode:mode});
      if(this.pending||this.closed||!this.deck.connected||generation!==this.session){if(!this.closed&&!this.pending)this.pending=this.currentImages;return true;}
      return false;
    }
  }
  async flush() {
    if (this.inFlight || !this.deck.connected || !this.pending || this.closed || this.sleeping) return;
    this.inFlight = true;
    let failed = false;
    try {
      while (this.pending && this.deck.connected && !this.closed && !this.sleeping) {
        const images = this.pending;
        this.pending = null;
        const generation = this.session,mode=this.wideMode,pageToken=this.currentPageToken;
        let zip;
        try {
          const signature=fullPageSignature(images,mode);
          if(this.directImages&&await this.flushDirectKeys(images,signature,mode,pageToken,generation))continue;
          if(this.pending||this.closed||!this.deck.connected||generation!==this.session)continue;
          const base=this.incrementalBase;
          const index=this.incrementalKeys&&!this.incrementalFault&&!this.sleeping&&this.incrementalCount<MAX_INCREMENTAL_WRITES&&this.appliedWideMode===mode
            ?singleChangedKey(base,signature):null;
          if(index!==null){
            try{
              const image=images.find(item=>item.index===index);
              const keyZip=await this.buildKeyUpdate(index%COLUMNS+'_'+Math.floor(index/COLUMNS),image.png);
              if(this.pending||this.closed||!this.deck.connected||generation!==this.session)continue;
              if(this.sleeping){this.pending=this.currentImages;continue;}
              if(this.incrementalBase===base){
                if(!Buffer.isBuffer(keyZip)||keyZip.length>MAX_PAGE_CACHE_BYTES)throw Error('invalid KEY archive');
                this.deck.pushKey(keyZip);
                this.incrementalBase=signature;this.incrementalCount++;
                this.lastWriteAt=this.now();
                this.log('key-sent','slot '+(index+1)+' · '+keyZip.length+' ZIP bytes',{slot:index,slots:1,zipBytes:keyZip.length,wideMode:mode,incremental:true});
                this.completedSync({slots:1,kind:'key',...(pageToken?{pageToken}:{})});
                continue;
              }
            }catch(error){
              // Never repeat an uncertain KEY write. Disable the candidate
              // for this process and restore the newest complete PAGE.
              this.incrementalFault=true;this.incrementalBase=null;this.incrementalCount=0;
              this.log('key-fallback','KEY failed; complete PAGE required',{slot:index,incremental:false,wideMode:mode});
              if(this.pending||this.closed||!this.deck.connected||generation!==this.session){
                if(!this.closed&&!this.pending)this.pending=this.currentImages;
                continue;
              }
            }
          }
          const cached=!this.directImages&&signature&&this.pageZipCache?.signature===signature?this.pageZipCache:null;
          zip=cached?cached.zip:await this.buildPage(images,mode);
          if (this.pending || this.closed || !this.deck.connected || generation !== this.session) continue;
          if(this.sleeping){this.pending=this.currentImages;continue;}
          // Synchronous multi-report write: the keep-alive timer cannot
          // interleave its HID reports inside a page transfer.
          // Firmware can retain the previous native CPU/RAM/GPU renderer
          // over a newly uploaded PNG. Select image mode both before and
          // after the complete page transfer; never send a stats/clock reset
          // packet as that activates the corresponding native overlay.
          this.deck.setWideMode(this.wideMode);
          if(this.wideMode==='blank')
            this.deck.sendFrame(0,PROTO.CLOCK,IMAGE_MODE_PAYLOAD);
          this.deck.pushPage(zip);
          if(this.wideMode==='blank')
            this.deck.sendFrame(0,PROTO.CLOCK,IMAGE_MODE_PAYLOAD);
          // Publish a cache entry only after the entire existing PAGE path
          // completes. Reconnect and wake still send a full PAGE packet.
          if(!this.directImages&&signature&&Buffer.isBuffer(zip)&&zip.length<=MAX_PAGE_CACHE_BYTES)
            this.pageZipCache={signature,zip};
          else this.pageZipCache=null;
          this.incrementalBase=this.sleeping?null:signature;this.incrementalCount=0;
          this.appliedWideMode=this.wideMode;
          if(this.directImages)this.directBase=signature?{token:pageToken,mode,slots:JSON.parse(signature)[1]}:null;
          this.lastWriteAt = this.now();
          this.log('page-sent', String(images.length)+' slots · '+zip.length+' ZIP bytes'+(cached?' · cached ZIP':''),{slots:images.length,zipBytes:zip.length,wideMode:mode,cached:!!cached,incremental:false,...(this.directImages?{gifImages:images.filter(item=>item.format==='gif').map(item=>({slot:item.index+1,imageBytes:item.png.length}))}:{})});
          this.completedSync( { slots: images.length,...(pageToken?{pageToken}:{}) });
        } catch (error) {
          this.pageZipCache=null;this.directBase=null;
          this.incrementalBase=null;this.incrementalCount=0;
          if(this.closed)break;
          // A failed obsolete compression must not erase a newer page.
          // Preserve the newer queue (including a reconnect's full snapshot).
          if(this.pending&&this.deck.connected&&this.pending!==images){
            this.log('page-superseded','Obsolete transfer failed; newer PAGE retained');
            continue;
          }
          if(this.pending&&this.deck.connected&&generation!==this.session)continue;
          if(this.sleeping){this.pending=this.currentImages;break;}
          failed=true;
          // Do not retry the same failing payload in a tight loop. A later
          // edit or reconnection restores the latest complete image snapshot.
          this.pending=this.deck.connected?null:this.currentImages;
          this.log('write-failure','Page transfer failed');
          this.emit('error-message',String(error?.message||error));
          break;
        }
      }
    } finally {
      this.inFlight = false;
      if (!failed && this.pending && this.deck.connected && !this.closed && !this.sleeping)
        queueMicrotask(() => this.flush().catch(error =>
          this.emit('error-message', String(error?.message || error))));
    }
  }

  stop() {
    this.closed = true;
    this.sleeping = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.pending = null;
    this.pageZipCache=null;this.incrementalBase=null;this.directBase=null;
    this.deck.disconnect('Editor closed');
  }
}

module.exports = { D200XTransport, KEEPALIVE_MS, RECONNECT_MS, MIN_BRIGHTNESS };
