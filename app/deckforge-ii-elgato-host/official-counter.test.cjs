'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');
const {ElgatoNodeHost,inspectNodePackage}=require('./host.cjs');
const {WebSocketServer}=require(path.resolve(process.argv[3]));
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
 }finally{await host.stop();fs.rmSync(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
