'use strict';
const fs=require('node:fs');
function endpoint(value){
 if(!value||value.version!==1||value.host!=='127.0.0.1'||!Number.isInteger(value.port)||value.port<1||value.port>65535||typeof value.token!=='string'||!/^[a-f0-9]{64}$/.test(value.token))return null;
 return {url:'ws://127.0.0.1:'+value.port+'/v1',token:value.token};
}
function command(v){
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 if(v.type==='cancel-all')return true;
 if(typeof v.token!=='string'||!/^p-[0-9]+$/.test(v.token))return false;
 if(v.type==='home')return true;
 if(v.type==='page')return v.direction===-1||v.direction===1;
 return v.type==='key'&&Number.isInteger(v.index)&&v.index>=0&&v.index<14&&['down','up','cancel'].includes(v.phase);
}
function frame(v){
 return v?.type==='frame'&&v.version===1&&/^p-[0-9]+$/.test(v.token)&&Number.isInteger(v.page)&&Number.isInteger(v.count)&&v.page>=1&&v.page<=v.count&&typeof v.locked==='boolean'&&v.metrics&&Number.isFinite(v.metrics.edge)&&v.metrics.edge>=35&&v.metrics.edge<=150&&Number.isFinite(v.metrics.gap)&&v.metrics.gap>=0&&v.metrics.gap<=30&&Array.isArray(v.keys)&&v.keys.length<=14&&v.keys.every(k=>Number.isInteger(k.index)&&k.index>=0&&k.index<14&&typeof k.enabled==='boolean'&&Array.isArray(k.nodes));
}
function createConnection({WebSocket,discovery,onFrame,onStatus,retryMs=1000}){
 let socket=null,timer=null,running=false,token=null;
 function status(connected){onStatus(connected);}
 function schedule(){if(running&&timer===null)timer=setTimeout(()=>{timer=null;connect();},retryMs);}
 function connect(){
  if(!running||socket)return;
  let info;try{info=endpoint(JSON.parse(fs.readFileSync(discovery,'utf8')));}catch{}
  if(!info){status(false);schedule();return;}
  let ws;try{ws=new WebSocket(info.url,{headers:{Authorization:'Bearer '+info.token},maxPayload:32*1024*1024,handshakeTimeout:3000,perMessageDeflate:false});}catch{schedule();return;}
  socket=ws;
  ws.on('message',(bytes,binary)=>{
   if(socket!==ws||binary)return;
   let v;try{v=JSON.parse(bytes.toString('utf8'));}catch{return;}
   if(v.type==='hello'&&v.version===1){status(true);return;}
   if(!frame(v))return;
   token=v.token;onFrame(v);
  });
  ws.on('error',()=>ws.terminate());
  ws.on('close',()=>{if(socket!==ws)return;socket=null;token=null;status(false);schedule();});
 }
 function send(v){
  if(!command(v)||!socket||socket.readyState!==1||v.type!=='cancel-all'&&v.token!==token)return false;
  if(socket.bufferedAmount>8192){socket.terminate();return false;}
  socket.send(JSON.stringify(v));return true;
 }
 function start(){if(running)return;running=true;connect();}
 function stop(){
  if(!running&&!socket&&timer===null)return;
  running=false;clearTimeout(timer);timer=null;
  if(socket){const ws=socket;if(ws.readyState===1)send({type:'cancel-all'});socket=null;try{ws.close();}catch{ws.terminate();}}
  token=null;status(false);
 }
 return {start,stop,send};
}
module.exports={endpoint,command,frame,createConnection};
