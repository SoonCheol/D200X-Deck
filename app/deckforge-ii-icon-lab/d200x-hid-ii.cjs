'use strict';
const {EventEmitter}=require('node:events');
const W=require('./d200x-wire-ii.cjs');
class Deck extends EventEmitter{
 constructor({hid=null,platform=process.platform,now=()=>new Date(),stats=null}={}){
  super();this.hid=hid;this.platform=platform;this.now=now;this.stats=stats;this.connected=false;this.handle=null;this.epoch=0;this.tail=Promise.resolve();this.opening=null;this.closing=Promise.resolve();this.message='D200X 미연결';this.info=null;
 }
 status(){return {connected:this.connected,message:this.message,info:this.info};}
 publish(message){this.message=message;this.emit('status',this.status());}
 async connectAsync(){
  if(this.connected)return true;
  if(this.opening)return this.opening;
  const epoch=++this.epoch;
  const work=(async()=>{
   await this.closing;
   if(epoch!==this.epoch)return false;
   if(this.platform!=='win32')throw Error('Windows HID only');
   const api=this.hid||require('node-hid');
   const selected=W.interfacePath(await api.devicesAsync(0x2207,0x0019));
   if(epoch!==this.epoch)return false;
   const h=await api.HIDAsync.open(selected,{nonExclusive:false});
   if(epoch!==this.epoch){await h.close();return false;}
   this.handle=h;
   h.on('error',e=>{if(this.handle===h)this.fail(e);});
   h.on('data',data=>{
    if(this.handle!==h)return;
    const v=W.input(data);if(v?.type==='key'&&this.connected)this.emit('key',v.event);
    if(v?.type==='info'){this.info=v.text;if(this.connected)this.publish('D200X 연결됨');}
   });
   try{
    const handshake=this.writeFrames([W.packet(W.COMMAND.INPUT_ENABLE),W.packet(W.COMMAND.INFO)],h,epoch);this.tail=handshake;await handshake;
    if(this.handle!==h||epoch!==this.epoch)return false;
    this.connected=true;this.publish('D200X 연결됨');return true;
   }catch(e){if(this.handle===h)this.fail(e);throw e;}
  })();
  this.opening=work;try{return await work;}finally{if(this.opening===work)this.opening=null;}
 }
 async writeFrames(frames,h,epoch){
  for(const frame of frames){
   if(this.handle!==h||this.epoch!==epoch)throw Error('D200X connection changed');
   const data=W.report(frame),written=await h.write(Array.from(data));
   if(written!==data.length)throw Error('Incomplete HID write: '+written);
   if(this.handle!==h||this.epoch!==epoch)throw Error('D200X connection changed');
  }
 }
 enqueue(frames){
  const h=this.handle,epoch=this.epoch;
  if(!this.connected||!h)return Promise.reject(Error('D200X 미연결'));
  const task=this.tail.catch(()=>{}).then(async()=>{
   try{await this.writeFrames(frames,h,epoch);return true;}
   catch(e){if(this.handle===h&&this.epoch===epoch)this.fail(e);throw e;}
  });
  this.tail=task;return task;
 }
 fail(e){this.disconnect('D200X 통신 오류: '+String(e?.message||e));}
 disconnect(message='D200X 연결 해제'){
  ++this.epoch;const h=this.handle;this.handle=null;this.connected=false;this.info=null;
  const prior=this.tail,closing=this.closing;
  // Do not reopen a handle until pending writes and close have settled.
  this.closing=Promise.allSettled([prior,closing]).then(async results=>{if(results[1].status==='rejected')throw results[1].reason;if(h)await h.close();});
  void this.closing.catch(e=>this.emit('diagnostic',{message:'HID close failed: '+String(e.message||e)}));
  this.publish(message);return this.closing;
 }
 pushPage(zip){return this.enqueue(W.transfer(W.COMMAND.PAGE,zip));}
 pushKey(zip){return this.enqueue(W.transfer(W.COMMAND.KEY,zip));}
 setBrightness(value){return this.enqueue([W.brightness(value)]);}
 setSleepTime(seconds){
  if(!Number.isInteger(seconds)||seconds<0)return Promise.reject(Error('Invalid sleep value'));
  return this.enqueue([W.packet(0x001a,Buffer.from(String(seconds),'ascii'))]);
 }
 setWideMode(mode){
  const time=this.now().toTimeString().slice(0,8);
  let value;
  if(mode==='blank')value='2|||||24H|';
  else if(mode==='clock')value='1|'+time.slice(3,5)+'|'+time.slice(6,8)+'|'+time+'|0|24H|';
  else if(mode==='stats'){
   const s=this.stats?.();
   if(!s||!['cpu','mem','gpu'].every(k=>Number.isFinite(s[k])&&s[k]>=0&&s[k]<=100))return Promise.reject(Error('시스템 통계 공급자 미연결'));
   value='0|'+s.cpu+'|'+s.mem+'|'+time+'|'+s.gpu+'|24H|';
  }else return Promise.reject(Error('Invalid wide mode'));
  return this.enqueue([W.packet(W.COMMAND.WIDE,Buffer.from(value,'ascii'))]);
 }
}
module.exports={Deck};
