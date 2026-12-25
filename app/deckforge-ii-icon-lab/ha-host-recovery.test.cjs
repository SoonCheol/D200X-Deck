'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const Module=require('node:module');
const origLoad=Module._load;
Module._load=function(request,...args){if(request==='ws')return {WebSocket:class{}};return origLoad.call(this,request,...args);};
const {createHA}=require('./ha-host.cjs');
Module._load=origLoad;

function makeFixture(fetcher){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'df-ii-ha-recovery-'));
 const file=path.join(dir,'ha-connection.json');
 const secure={
  isEncryptionAvailable:()=>true,
  encryptString:s=>Buffer.from(s,'utf8'),
  decryptString:b=>b.toString('utf8')
 };
 const sockets=[];
 class FakeSocket extends EventEmitter{
  constructor(){super();this.readyState=1;this.sent=[];sockets.push(this);}
  send(data){this.sent.push(JSON.parse(data));}
  ping(){}
  terminate(){this.readyState=3;queueMicrotask(()=>this.emit('close',1006));}
 }
 const logs=[];
 const ha=createHA({file,secure,fetcher,Socket:FakeSocket,log:(k,v)=>logs.push([k,v])});
 return {ha,sockets,logs,cleanup:()=>{ha.stop();fs.rmSync(dir,{recursive:true,force:true});}};
}

const jsonResponse=(data,ok=true,status=200)=>({ok,status,json:async()=>data});
const entity=(id,state)=>({entity_id:id,state,attributes:{friendly_name:id}});

function bringLive(ws,rows){
 ws.emit('open');
 ws.emit('message',JSON.stringify({type:'auth_required'}));
 ws.emit('message',JSON.stringify({type:'auth_ok'}));
 ws.emit('message',JSON.stringify({type:'result',id:1,success:true}));
 ws.emit('message',JSON.stringify({type:'result',id:2,success:true,result:rows}));
}

test('resume refreshes stale switch state before executing toggle',async()=>{
 let switchState='on';
 const serviceCalls=[];
 let releaseRefresh=null;
 let holdNextStates=false;
 const fx=makeFixture(async(url,opts)=>{
  if(url.endsWith('/api/'))return jsonResponse({message:'API running'});
  if(url.endsWith('/api/states')){
   if(holdNextStates){holdNextStates=false;await new Promise(r=>{releaseRefresh=r;});}
   return jsonResponse([entity('switch.lamp',switchState)]);
  }
  if(opts?.method==='POST'){
   serviceCalls.push({url,body:JSON.parse(opts.body)});
   return jsonResponse([]);
  }
  throw Error('unexpected '+url);
 });
 try{
  await fx.ha.save({url:'http://ha.local',token:'tok'});
  bringLive(fx.sockets.at(-1),[entity('switch.lamp','on')]);
  assert.equal(fx.ha.info().live,true);

  // Switch turned off externally while PC slept.
  switchState='off';
  holdNextStates=true;
  fx.ha.resume();
  assert.equal(fx.ha.info().live,false);
  const runPromise=fx.ha.run('ha-toggle',{entityId:'switch.lamp'});
  await new Promise(r=>setImmediate(r));
  assert.equal(serviceCalls.length,0,'must wait for fresh state after resume');
  releaseRefresh();
  await runPromise;
  assert.deepEqual(serviceCalls,[{url:'http://ha.local/api/services/switch/turn_on',body:{entity_id:'switch.lamp'}}]);
 }finally{fx.cleanup();}
});

test('transient offline after resume retries refresh on next action and fails cleanly when unreachable',async()=>{
 let failStates=false;
 const serviceCalls=[];
 const fx=makeFixture(async(url,opts)=>{
  if(url.endsWith('/api/'))return jsonResponse({message:'API running'});
  if(url.endsWith('/api/states')){
   if(failStates)throw Error('network down');
   return jsonResponse([entity('switch.lamp','off')]);
  }
  if(opts?.method==='POST'){
   serviceCalls.push(url);
   return jsonResponse([]);
  }
  throw Error('unexpected '+url);
 });
 try{
  await fx.ha.save({url:'http://ha.local',token:'tok'});
  failStates=true;
  fx.ha.resume();
  await assert.rejects(fx.ha.run('ha-toggle',{entityId:'switch.lamp'}),/HA 연결을 확인하세요/);
  assert.equal(fx.ha.info().online,false);
  assert.equal(serviceCalls.length,0);

  // Network comes back before the 3s timer ticks; action recovers immediately.
  failStates=false;
  await fx.ha.run('ha-toggle',{entityId:'switch.lamp'});
  assert.equal(fx.ha.info().online,true);
  assert.deepEqual(serviceCalls,['http://ha.local/api/services/switch/turn_on']);
 }finally{fx.cleanup();}
});

test('websocket close backoff escalates 1.5s->3s->5s and resets on live and resume',async()=>{
 const realNow=Date.now,realSetInterval=global.setInterval,realClearInterval=global.clearInterval;
 let now=100000;
 let pollTick=null;
 Date.now=()=>now;
 global.setInterval=(fn,ms)=>{if(ms===3000)pollTick=fn;return {ms,unref(){}};};
 global.clearInterval=t=>{if(t?.ms===3000)pollTick=null;};
 const fx=makeFixture(async url=>{
  if(url.endsWith('/api/'))return jsonResponse({message:'API running'});
  if(url.endsWith('/api/states'))return jsonResponse([]);
  throw Error('unexpected '+url);
 });
 try{
  await fx.ha.save({url:'http://ha.local',token:'tok'});
  assert.equal(fx.sockets.length,1);
  // First close -> 1500ms backoff.
  fx.sockets.at(-1).emit('close',1006);
  now+=1499;pollTick();assert.equal(fx.sockets.length,1);
  now+=1;pollTick();assert.equal(fx.sockets.length,2);
  // Second close -> 3000ms backoff.
  fx.sockets.at(-1).emit('close',1006);
  now+=2999;pollTick();assert.equal(fx.sockets.length,2);
  now+=1;pollTick();assert.equal(fx.sockets.length,3);
  // Third close -> 5000ms backoff.
  fx.sockets.at(-1).emit('close',1006);
  now+=4999;pollTick();assert.equal(fx.sockets.length,3);
  now+=1;pollTick();assert.equal(fx.sockets.length,4);
  // Going live resets backoff back to 1500ms.
  bringLive(fx.sockets.at(-1),[]);
  assert.equal(fx.ha.info().live,true);
  fx.sockets.at(-1).emit('close',1006);
  now+=1499;pollTick();assert.equal(fx.sockets.length,4);
  now+=1;pollTick();assert.equal(fx.sockets.length,5);
  // resume() clears retryAt and reconnects immediately.
  fx.sockets.at(-1).emit('close',1006);
  fx.ha.resume();
  assert.equal(fx.sockets.length,6);
 }finally{Date.now=realNow;global.setInterval=realSetInterval;global.clearInterval=realClearInterval;fx.cleanup();}
});
