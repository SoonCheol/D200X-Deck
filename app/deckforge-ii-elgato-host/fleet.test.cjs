'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');
const {ElgatoFleet}=require('./fleet.cjs'),{ElgatoFrames}=require('./frames.cjs'),{inspectNodePackage}=require('./host.cjs'),{createElgatoRegistry}=require('./registry.cjs'),{PageRouter}=require('../deckforge-ii-plugin-host/page-router.cjs');
const counter=path.resolve(process.argv[2]),hello=path.resolve(process.argv[3]),{WebSocketServer}=require(path.resolve(process.argv[4]));
const c=inspectNodePackage(counter),h=inspectNodePackage(hello),temp=fs.mkdtempSync(path.join(os.tmpdir(),'df-elgato-fleet-'));
const userData=path.join(temp,'II'),file=path.join(userData,'elgato-settings.json');
const info={application:{font:'Arial',language:'en',platform:'windows',platformVersion:'10',version:'7.1.0'},colors:{buttonMouseOverBackgroundColor:'#444444',buttonPressedBackgroundColor:'#555555',buttonPressedBorderColor:'#999999',buttonPressedTextColor:'#ffffff',highlightColor:'#ffffff'},devicePixelRatio:1,devices:[{id:'deckforge-ii-virtual',name:'DeckForge II test',size:{columns:5,rows:3},type:0}]};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label){for(let i=0;i<150;i++){if(fn())return;await sleep(40);}throw Error('Timeout: '+label);}
async function main(){
 // SVG XML declaration and comments are valid before the root element, including
 // the actual official Hello World manifest asset. Preserve original bytes.
 const {dataImage}=require('../deckforge-ii-plugin-host/visuals.cjs');
 const svg='<?xml version="1.0" encoding="UTF-8"?>\n<!-- editor metadata -->\n<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"/>';
 const original='data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64');
 assert.equal(dataImage(original).data,original);
 assert.throws(()=>dataImage(Buffer.from('<!-- comment --><html></html>').toString('base64')),/Unsupported image format/);
 const fleet=new ElgatoFleet({WebSocketServer,registrationInfo:info,settingsFile:file}),registry=createElgatoRegistry({userData,host:fleet});
 const router=new PageRouter({host:fleet,registry,visuals:fleet.visuals}),frames=new Map();
 const a={slot:0,pluginUUID:c.manifest.UUID,actionUUID:[...c.actions.keys()][0],instanceId:randomUUID(),settings:{incrementBy:2}};
 const b={slot:1,pluginUUID:h.manifest.UUID,actionUUID:[...h.actions.keys()][0],instanceId:randomUUID(),settings:{}};
 const ctx=e=>({uuid:e.actionUUID,actionid:e.instanceId}),read=e=>fleet.settings.getAction(e.pluginUUID,ctx(e));
 router.on('frame',v=>frames.set(v.slot,v));router.on('removed',v=>frames.delete(v.slot));
 fleet.on('diagnostic',v=>console.log('ELGATO_FLEET_DIAGNOSTIC',v));
 try{
  registry.install(counter);registry.install(hello);await registry.setTrusted(a.pluginUUID,true);await registry.setTrusted(b.pluginUUID,true);
  const result=await router.reconcile('p1',[a,b]);assert.deepEqual(result.errors,[]);assert.deepEqual(result.slots,[0,1]);
  router.status({connected:true});router.displayedPage('p1');
  await until(()=>frames.get(0)?.frame.title==='0'&&frames.get(1)?.frame.title.length>0,'both original SDK processes');
  assert.equal(fleet.plugins.size,2);
  assert(frames.get(0).frame.image.startsWith('data:image/png;base64,'));
  assert(frames.get(1).frame.image.startsWith('data:image/svg+xml;base64,'));
  const press=(slot,pressed,token)=>router.input({index:slot,kind:1,pressed},token);
  assert(press(0,true,'p1'));await sleep(30);assert(press(0,false,'p1'));
  await until(()=>read(a).count===2&&frames.get(0).frame.title==='2','counter hardware route');
  assert(press(1,true,'p1'));assert(press(1,false,'p1'));await until(()=>typeof read(b).titleKey==='string','second SDK settings');
  await sleep(100);const oldB=read(b);
  const moved={...a,slot:3};frames.clear();
  assert.deepEqual((await router.reconcile('p2',[moved])).errors,[]);router.displayedPage('p2');
  await until(()=>frames.get(3)?.frame.title==='2','moved instance retains settings');
  assert.equal(fleet.plugins.get(b.pluginUUID).host.current.contexts.size,0);
  assert(press(3,true,'p1'));assert(press(3,false,'p1'));await sleep(100);assert.equal(read(a).count,2);
  assert(press(3,true,'p2'));await sleep(30);assert(press(3,false,'p2'));
  await until(()=>read(a).count===4,'new page event');
  assert.deepEqual(read(b),oldB);
  assert.deepEqual((await router.reconcile('p3',[moved,b])).errors,[]);router.displayedPage('p3');
  await until(()=>frames.get(1)?.token==='p3'&&frames.get(1).frame.title.length>0,'willAppear after page return');
  await registry.setTrusted(b.pluginUUID,false);assert.equal(fleet.plugins.size,1);assert(!router.active.has(1));
  assert.equal(read(a).count,4);assert.deepEqual(read(b),oldB);
  const f=new ElgatoFrames(c.root,[...c.actions.values()][0],'Default');
  f.apply('setTitle',{title:'Hardware',target:1});assert.equal(f.snapshot().title,'Default');assert.equal(f.snapshot().hardware.title,'Hardware');
  f.apply('setTitle',{title:'Software',target:2});assert.equal(f.snapshot().title,'Software');assert.equal(f.snapshot().hardware.title,'Hardware');
  f.apply('setTitle',{});assert.equal(f.snapshot().title,'Default');assert.equal(f.snapshot().hardware.title,'Default');
  const image=f.snapshot().image;f.apply('setImage',{image,target:0});assert.equal(f.snapshot().hardware.image,image);f.apply('setImage',{});assert.equal(f.snapshot().image,image);
  console.log('ELGATO_FLEET_ROUTER_OK: two original plugins, shared durable settings, manifest images, hardware key route, page tokens, disappear/appear, trust stop, separate display targets');
 }finally{await router.close();await fleet.close();}
}
main().then(()=>fs.rmSync(temp,{recursive:true,force:true})).catch(e=>{console.error(e);process.exitCode=1;fs.rmSync(temp,{recursive:true,force:true});});
