'use strict';
// II-specific process boundary for the transient Windows OLE target.
const path=require('node:path');
const {spawn}=require('node:child_process');
const readline=require('node:readline');
function nativeDropPath(directory){
 const parent=path.dirname(directory);
 const physical=path.basename(parent)==='app.asar'?path.join(parent+'.unpacked',path.basename(directory)):directory;
 return path.join(physical,'native-drop-helper.exe');
}
function physicalSlots(rects,bounds,zoom,convert){
 if(!Array.isArray(rects)||rects.length===0||rects.length>13||!Number.isFinite(zoom)||zoom<=0)return [];
 const slots=[],seen=new Set();
 for(const r of rects){
  if(!r||!Number.isInteger(r.index)||r.index<0||r.index>=13||seen.has(r.index))return [];
  if(![r.x,r.y,r.width,r.height].every(Number.isFinite))return [];
  const left=Math.round(r.x*zoom),top=Math.round(r.y*zoom);
  const right=Math.round((r.x+r.width)*zoom),bottom=Math.round((r.y+r.height)*zoom);
  if(left<0||top<0||right>bounds.width+1||bottom>bounds.height+1||right<=left||bottom<=top)return [];
  const first=convert({x:bounds.x+left,y:bounds.y+top}),last=convert({x:bounds.x+right,y:bounds.y+bottom});
  const width=last.x-first.x,height=last.y-first.y;
  if(![first.x,first.y,width,height].every(Number.isFinite)||width<=0||height<=0||width>4096||height>4096)return [];
  seen.add(r.index);slots.push({index:r.index,x:first.x,y:first.y,width,height});
 }
 return slots;
}
class NativeDropHost {
 constructor(directory,notify,diagnostic=()=>{},deps={}){
  Object.assign(this,{directory,notify,diagnostic,child:null,ready:false,active:null});
  this.launch=deps.spawn||spawn;this.platform=deps.platform||process.platform;
 }
 warm(){
  if(this.platform!=='win32'||this.child)return;
  let child;
  try{child=this.launch(nativeDropPath(this.directory),[],{windowsHide:true,stdio:['pipe','pipe','pipe']});}
  catch(error){this.diagnostic('exit',{code:null,error:error.message,active:null});return;}
  this.child=child;this.ready=false;
  const reader=readline.createInterface({input:child.stdout,crlfDelay:Infinity});
  reader.on('line',line=>{
   if(this.child!==child||line.length>1024*1024)return;
   let msg;try{msg=JSON.parse(line);}catch{return;}
   if(!msg||typeof msg!=='object')return;
   this.diagnostic('event',{type:msg.type,id:msg.id||null,active:this.active,reason:msg.reason||null,detail:msg.detail||null,index:msg.result?.index,candidateKind:msg.result?.candidate?.kind||null,error:msg.error||msg.result?.error||null,formats:msg.result?.formats||null});
   if(msg.type==='ready'){this.ready=true;return;}
   if(!this.active||msg.id!==this.active)return;
   if(msg.type==='entered')this.notify(msg);
   else if(['result','end','error'].includes(msg.type)){this.active=null;this.notify(msg);}
  });
  child.stdin.on('error',()=>{});
  child.stderr.on('data',data=>{const message=String(data).slice(0,1000);this.diagnostic('stderr',{message});console.warn('Native drop helper:',message);});
  const exited=reason=>{
   reader.close();
   if(this.child!==child)return;
   const id=this.active;this.child=null;this.ready=false;this.active=null;
   this.diagnostic('exit',{code:typeof reason==='number'?reason:null,error:reason instanceof Error?reason.message:null,active:id});
   if(id)this.notify({type:'end',id});
  };
  child.once('error',exited);child.once('exit',exited);
 }
 write(message){
  if(!this.child?.stdin.writable)return false;
  try{this.child.stdin.write(JSON.stringify(message)+'\n');return true;}catch{return false;}
 }
 start(id,owner,rects,virtualSource=false){
  if(!this.ready||this.active||typeof id!=='string'||!/^[a-z0-9-]{1,80}$/i.test(id)||!Array.isArray(rects)||!rects.length)return false;
  this.active=id;
  if(!this.write({type:'show',id,owner,rects,virtualSource:virtualSource===true})){this.active=null;return false;}
  return true;
 }
 cancel(id){
  if(!this.active||(id&&id!==this.active))return;
  const current=this.active;this.active=null;this.diagnostic('cancel',{id:current});
  this.write({type:'hide',id:current});this.notify({type:'end',id:current});
 }
 stop(){
  this.cancel();const child=this.child;this.child=null;this.ready=false;
  if(child){try{child.stdin.end();child.kill();}catch{}}
 }
}
module.exports={NativeDropHost,nativeDropPath,physicalSlots};
