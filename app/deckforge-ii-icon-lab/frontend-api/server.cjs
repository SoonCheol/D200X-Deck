'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const VERSION=1,MAX_FRAME=32*1024*1024;
function validCommand(v){
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 if(v.type==='cancel-all')return true;
 if(typeof v.token!=='string'||!/^p-[0-9]+$/.test(v.token))return false;
 if(v.type==='home')return true;
 if(v.type==='page')return v.direction===-1||v.direction===1;
 return v.type==='key'&&Number.isInteger(v.index)&&v.index>=0&&v.index<14&&['down','up','cancel'].includes(v.phase);
}
function authorize(req,secret){
 if(req.url!=='/v1'||req.headers.origin!==undefined||req.socket.remoteAddress!=='127.0.0.1')return false;
 const auth=Buffer.from(String(req.headers.authorization||'')),expected=Buffer.from('Bearer '+secret);
 return auth.length===expected.length&&crypto.timingSafeEqual(auth,expected);
}
function validFrame(v){
 return v&&typeof v.token==='string'&&/^p-[0-9]+$/.test(v.token)&&Number.isInteger(v.page)&&Number.isInteger(v.count)&&v.page>=1&&v.page<=v.count&&typeof v.locked==='boolean'&&v.metrics&&Number.isFinite(v.metrics.edge)&&v.metrics.edge>=35&&v.metrics.edge<=150&&Number.isFinite(v.metrics.gap)&&v.metrics.gap>=0&&v.metrics.gap<=30&&Array.isArray(v.keys)&&v.keys.length<=14&&new Set(v.keys.map(k=>k.index)).size===v.keys.length&&v.keys.every(k=>Number.isInteger(k.index)&&k.index>=0&&k.index<14&&typeof k.enabled==='boolean'&&Array.isArray(k.nodes));
}
function createFrontendApi({WebSocketServer,ipcMain,editor,userData,log=()=>{}}){
 const endpoint=path.join(userData,'frontend-v1.json'),secret=crypto.randomBytes(32).toString('hex');
 let wss=null,client=null,frame=null,timer=null,closed=false,previousThrottle=null;
 const getEditor=()=>{const w=editor();return w&&!w.isDestroyed()&&!w.webContents.isDestroyed()?w.webContents:null;};
 function sendEditor(channel,value){getEditor()?.send(channel,value);}
 function active(value){
  const wc=getEditor();
  if(value){frame=null;if(wc){previousThrottle=wc.getBackgroundThrottling();wc.setBackgroundThrottling(false);}}
  else{if(wc&&previousThrottle!==null)wc.setBackgroundThrottling(previousThrottle);previousThrottle=null;frame=null;}
  sendEditor('ii:frontend-active',value);
 }
 function send(v){
  if(!client||client.readyState!==1)return;
  const json=JSON.stringify(v);
  if(Buffer.byteLength(json)>MAX_FRAME||client.bufferedAmount>MAX_FRAME){client.close(1009,'frame limit');return;}
  client.send(json,e=>{if(e)client?.terminate();});
 }
 function onFrame(event,v){
  if(!client||event.sender!==getEditor()||!validFrame(v))return;
  if(!frame||frame.token!==v.token)frame={...v,keys:[]};
  const keys=new Map(frame.keys.map(k=>[k.index,k]));
  for(const k of v.keys)keys.set(k.index,k);
  frame={...v,keys:[...keys.values()]};
  send({type:'frame',version:VERSION,...v});
 }
 async function start(){
  if(closed||wss)throw Error('Frontend API already started or closed');
  wss=new WebSocketServer({host:'127.0.0.1',port:0,maxPayload:8192,perMessageDeflate:false,verifyClient:({req})=>authorize(req,secret)});
  await new Promise((ok,fail)=>{wss.once('listening',ok);wss.once('error',fail);});
  if(closed)throw Error('Frontend API closed');
  wss.on('error',e=>log('frontend-api-error',{message:String(e.message||e)}));
  ipcMain.on('ii:frontend-frame',onFrame);
  wss.on('connection',socket=>{
   if(closed||client){socket.close(1013,'client already connected');return;}
   client=socket;socket.alive=true;
   socket.on('pong',()=>{socket.alive=true;});
   socket.on('error',()=>socket.terminate());
   socket.on('close',()=>{if(client===socket){client=null;active(false);}});
   socket.on('message',(bytes,binary)=>{
    if(client!==socket||binary)return;
    let v;try{v=JSON.parse(bytes.toString('utf8'));}catch{return;}
    if(!validCommand(v))return;
    if(v.type!=='cancel-all'&&(!frame||frame.locked||frame.token!==v.token))return;
    sendEditor('ii:frontend-command',v);
   });
   active(true);send({type:'hello',version:VERSION});
  });
  const info={version:VERSION,host:'127.0.0.1',port:wss.address().port,token:secret,pid:process.pid};
  fs.mkdirSync(userData,{recursive:true});
  const tmp=endpoint+'.'+process.pid+'.tmp';
  try{fs.writeFileSync(tmp,JSON.stringify(info),{mode:0o600});fs.renameSync(tmp,endpoint);}finally{try{fs.unlinkSync(tmp);}catch{}}
  timer=setInterval(()=>{if(!client)return;if(!client.alive){client.terminate();return;}client.alive=false;client.ping();},5000);
  timer.unref?.();
  log('frontend-api-ready',{version:VERSION,port:info.port});
  return info;
 }
 function close(){
  if(closed)return;closed=true;clearInterval(timer);
  ipcMain.removeListener('ii:frontend-frame',onFrame);
  if(client){const socket=client;client=null;active(false);socket.terminate();}
  try{wss?.close();}catch{}
  try{if(JSON.parse(fs.readFileSync(endpoint,'utf8')).token===secret)fs.unlinkSync(endpoint);}catch{}
 }
 return {start,close};
}
module.exports={createFrontendApi,validCommand,authorize,validFrame,VERSION};
