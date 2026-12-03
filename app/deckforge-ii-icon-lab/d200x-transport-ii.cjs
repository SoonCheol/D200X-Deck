'use strict';
const {EventEmitter}=require('node:events'),{createHash}=require('node:crypto');
const signature=item=>createHash('sha256').update(item.format||'png').update(item.png).digest('hex');
class D200XTransport extends EventEmitter{
 constructor({deck,buildPage,buildKeyUpdate,guardWakeInput=true}){
  super();Object.assign(this,{deck,buildPage,buildKeyUpdate,guardWakeInput});this.running=false;this.generation=0;this.pending=null;this.pump=null;this.sent=null;this.inputSuspended=true;this.sleeping=false;this.brightness=null;this.blocked=new Set();this.held=new Set();this.paused=false;this.wakeTask=null;this.controlTail=Promise.resolve();
  this.onStatus=s=>{if(!this.running)return;if(!s.connected){this.sent=null;this.suspend(true);}this.emit('status',s);};
  this.onKey=e=>this.key(e);
 }
 suspend(value){if(value)for(const id of this.held)this.blocked.add(id);if(this.inputSuspended!==value){this.inputSuspended=value;this.emit('input-suspended',value);}}
 async start(){
  if(this.running)return this.deck.connected;this.running=true;
  this.deck.on('status',this.onStatus);this.deck.on('key',this.onKey);
  try{const connected=await this.deck.connectAsync();if(!this.running)return false;if(!connected)throw Error('D200X 연결 실패');return true;}
  catch(e){this.stop();throw e;}
 }
 stop(){
  this.running=false;++this.generation;this.pending=null;this.sent=null;this.blocked.clear();this.held.clear();this.suspend(true);
  this.deck.removeListener('status',this.onStatus);this.deck.removeListener('key',this.onKey);return this.deck.disconnect();
 }
 key(e){
  if(!this.running||!this.deck.connected)return;
  const id=e.kind+':'+e.index,down=e.pressed===true,up=e.pressed===false;
  if(down)this.held.add(id);if(up)this.held.delete(id);
  if(this.sleeping){
   if(down)this.blocked.add(id);if(up)this.blocked.delete(id);
   if(!this.wakeTask)this.wakeTask=this.wakeDisplay().catch(err=>this.emit('error-message',String(err.message||err))).finally(()=>{this.wakeTask=null;});
   return;
  }
  if(this.blocked.has(id)){if(up)this.blocked.delete(id);return;}
  if(this.inputSuspended||this.paused){if(down)this.blocked.add(id);return;}
  this.emit('key',e);
 }
 setInputPaused(value){this.paused=!!value;if(this.paused)for(const id of this.held)this.blocked.add(id);}
 schedule(images,mode,_live,token){
  if(!this.running||!this.deck.connected)return false;
  if(!Array.isArray(images)||images.length!==14||typeof token!=='string'||!token||!['blank','clock','stats'].includes(mode))throw Error('Invalid page snapshot');
  const items=images.map(a=>({...a,png:Buffer.from(a.png)})).sort((a,b)=>a.index-b.index);
  if(items.some((a,i)=>a.index!==i))throw Error('Invalid page slots');
  const frame={items,mode,token,hashes:items.map(signature)};
  this.pending=frame;this.latest=frame;
  if(!this.sent||this.sent.token!==token||this.sent.mode!==mode)this.suspend(true);
  this.kick();return true;
 }
 kick(){
  if(this.pump||!this.running||this.sleeping)return;
  const generation=this.generation;
  const task=this.drain(generation);this.pump=task;
  task.catch(e=>{if(this.running&&generation===this.generation){this.sent=null;this.pending=null;this.suspend(true);this.emit('error-message',String(e.message||e));}})
   .finally(()=>{if(this.pump===task){this.pump=null;if(this.pending&&this.running&&this.deck.connected)this.kick();}});
 }
 async drain(generation){
  const alive=()=>this.running&&generation===this.generation&&this.deck.connected&&!this.sleeping;
  while(alive()&&this.pending){
   const frame=this.pending;this.pending=null;const prior=this.sent;
   const full=!prior||prior.token!==frame.token||prior.mode!==frame.mode;
   const changes=frame.items.filter((_,i)=>!prior||frame.hashes[i]!==prior.hashes[i]);
   if(!full&&!changes.length){if(!this.pending||this.pending.token===frame.token&&this.pending.mode===frame.mode){this.suspend(false);this.emit('synced',{pageToken:frame.token,unchanged:true});}continue;}
   let bundles=[];
   if(!full){
    for(const item of changes){const zip=await this.buildKeyUpdate(item);bundles.push(zip);}
   }
   const whole=full||bundles.some(b=>b.length>65536);
   if(whole){
    this.suspend(true);
    const zip=await this.buildPage(frame.items,frame.mode);
    if(!alive())return;
    // Discard stale prepared page before starting a USB transaction.
    if(this.pending&&this.pending.token!==frame.token)continue;
    await this.deck.setWideMode(frame.mode);if(!alive())return;
    await this.deck.pushPage(zip);if(!alive())return;
    await this.deck.setWideMode(frame.mode);
   }else for(const zip of bundles){if(!alive())return;await this.deck.pushKey(zip);}
   if(!alive())return;
   this.sent=frame;
   if(!this.pending||this.pending.token===frame.token&&this.pending.mode===frame.mode){this.suspend(false);this.emit('synced',{pageToken:frame.token,full:whole,changed:whole?14:changes.length});}
  }
 }
 control(fn){
  const task=this.controlTail.catch(()=>{}).then(()=>{if(!this.running||!this.deck.connected)throw Error('D200X 미연결');return fn();});
  this.controlTail=task;return task;
 }
 setSafeBrightness(value){
  if(!Number.isInteger(value)||value<0||value>100)return Promise.reject(Error('Invalid brightness'));
  return this.control(async()=>{await this.deck.setBrightness(value);this.brightness=value;return value;});
 }
 adjustBrightness(direction,count){
  if(![-1,1].includes(direction)||![1,2,5,10].includes(count))return Promise.reject(Error('Invalid brightness adjustment'));
  return this.control(async()=>{if(this.brightness===null)throw Error('밝기 기준값 미확인 · 절대 밝기를 먼저 설정하세요.');const value=Math.max(0,Math.min(100,this.brightness+direction*count));await this.deck.setBrightness(value);this.brightness=value;return value;});
 }
 async sleepDisplay(){
  this.sleeping=true;this.suspend(true);
  try{if(this.pump)await this.pump;this.sent=null;if(this.latest)this.pending=this.latest;await this.control(()=>this.deck.setSleepTime(1));return true;}
  catch(e){this.sleeping=false;throw e;}
 }
 async wakeDisplay(){
  await this.control(()=>this.deck.setSleepTime(0));this.sleeping=false;
  if(this.pending)this.kick();else if(this.sent)this.suspend(false);
  // Retain last transmitted frame for recovery only when confirmed.
  return true;
 }
}
module.exports={D200XTransport};
