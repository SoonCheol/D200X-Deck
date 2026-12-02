'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');
const {ElgatoNodeHost,inspectNodePackage}=require('./host.cjs');
const {WebSocketServer,WebSocket}=require(path.resolve(process.argv[3]));
const folder=path.resolve(process.argv[2]),meta=inspectNodePackage(folder),action=meta.manifest.Actions[0].UUID;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'df-elgato-')),file=path.join(dir,'settings.json'),device='deckforge-ii-virtual';
const info={application:{font:'Arial',language:'ko',platform:'windows',platformVersion:'10',version:'7.1.0'},colors:{buttonMouseOverBackgroundColor:'#444444',buttonPressedBackgroundColor:'#555555',buttonPressedBorderColor:'#999999',buttonPressedTextColor:'#ffffff',highlightColor:'#ffffff'},devicePixelRatio:1,devices:[{id:device,name:'DeckForge II virtual test',size:{columns:5,rows:3},type:0}]};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const events=[],diagnostics=[];
const make=()=>{const h=new ElgatoNodeHost({WebSocketServer,settingsFile:file,registrationInfo:info});h.on('visual',v=>events.push(v));h.on('diagnostic',v=>diagnostics.push(v));return h;};
async function title(id,value){
 for(let i=0;i<150;i++){
  const n=events.findIndex(v=>v.context===id&&v.event==='setTitle'&&v.payload.title===value);
  if(n>=0){events.splice(n,1);return;}
  await sleep(40);
 }
 throw Error('Expected title '+value+' for '+id+'; diagnostics '+JSON.stringify(diagnostics));
}
async function main(){
 let host=make();const a=randomUUID(),b=randomUUID();
 const mount=(id,column,settings={})=>host.mount({actionUUID:action,instanceId:id,device,coordinates:{column,row:0},settings});
 try{
  await assert.rejects(host.start(folder),/Explicit plugin trust/);
  await host.start(folder,{trusted:true});
  mount(a,0,{incrementBy:2});mount(b,1);await title(a,'0');await title(b,'0');
  host.input(a,'keyDown');await sleep(30);host.input(a,'keyUp');await title(a,'2');
  host.input(b,'keyDown');await sleep(30);host.input(b,'keyUp');await title(b,'1');
  assert.deepEqual(host.settings.getAction(meta.manifest.UUID,{uuid:action,actionid:a}),{incrementBy:2,count:2});
  assert.deepEqual(host.settings.getAction(meta.manifest.UUID,{uuid:action,actionid:b}),{incrementBy:1,count:1});
  host.unmount(a);host.unmount(b);await host.stop();events.length=0;
  host=make();await host.start(folder,{trusted:true});mount(a,3);mount(b,1);await title(a,'2');await title(b,'1');
  host.input(a,'keyDown');await sleep(30);host.input(a,'keyUp');await title(a,'4');
  assert.equal(host.settings.getAction(meta.manifest.UUID,{uuid:action,actionid:b}).count,1);
  console.log('ELGATO_OFFICIAL_COUNTER_OK: original SDK child, registration, key down/up, title, independent settings, restart and moved context');
  const pi=await host.openInspector(a),inbox=[];
  const response=await fetch(pi.url);assert.equal(response.status,200);
  assert.equal(await response.text(),fs.readFileSync(path.join(folder,meta.manifest.Actions[0].PropertyInspectorPath),'utf8'));
  assert.equal((await fetch(new URL('/manifest.json',pi.url))).status,404);
  assert.equal(pi.actionInfo.context,a);assert.equal(pi.actionInfo.payload.settings.count,4);
  const ws=new WebSocket('ws://127.0.0.1:'+pi.port,{origin:pi.origin});
  ws.on('message',raw=>inbox.push(JSON.parse(String(raw))));
  const next=async pred=>{for(let i=0;i<150;i++){const n=inbox.findIndex(pred);if(n>=0)return inbox.splice(n,1)[0];await sleep(40);}throw Error('PI response missing');};
  try{
   await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
   const send=(event,payload,context=a,id)=>ws.send(JSON.stringify({event,action,context,...(payload===undefined?{}:{payload}),...(id?{id}:{})}));
   ws.send(JSON.stringify({event:pi.registrationEvent,uuid:pi.uuid}));
   send('getSettings',undefined,a,'initial');
   assert.deepEqual((await next(m=>m.event==='didReceiveSettings'&&m.id==='initial')).payload.settings,{incrementBy:2,count:4});
   send('setSettings',{incrementBy:5,count:0},b);await sleep(100);
   assert.equal(host.settings.getAction(meta.manifest.UUID,{uuid:action,actionid:b}).count,1);
   send('setSettings',{incrementBy:3,count:4});
   assert.deepEqual((await next(m=>m.event==='didReceiveSettings'&&m.payload.settings.incrementBy===3)).payload.settings,{incrementBy:3,count:4});
   host.input(a,'keyDown');await sleep(30);host.input(a,'keyUp');await title(a,'7');
   assert.deepEqual((await next(m=>m.event==='didReceiveSettings'&&m.payload.settings.count===7)).payload.settings,{incrementBy:3,count:7});
   ws.send(JSON.stringify({event:'setGlobalSettings',context:pi.uuid,payload:{shared:true}}));
   assert.deepEqual((await next(m=>m.event==='didReceiveGlobalSettings')).payload.settings,{shared:true});
  }finally{pi.close();ws.terminate();}
  assert.equal(host.settings.getAction(meta.manifest.UUID,{uuid:action,actionid:a}).count,7);
  assert.equal(host.settings.getAction(meta.manifest.UUID,{uuid:action,actionid:b}).count,1);
  const reopened=await host.openInspector(a);assert.equal(reopened.actionInfo.payload.settings.count,7);reopened.close();
  console.log('ELGATO_PI_PROTOCOL_OK: original HTML bytes, official PI registration, context isolation, both settings directions, global settings, reopen');
 }finally{await host.stop();fs.rmSync(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
