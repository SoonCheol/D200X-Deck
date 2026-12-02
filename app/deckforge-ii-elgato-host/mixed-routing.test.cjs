'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');
const {UlanziHost}=require('../deckforge-ii-plugin-host/host.cjs'),{PluginRegistry}=require('../deckforge-ii-plugin-host/registry.cjs'),{VisualStore}=require('../deckforge-ii-plugin-host/visuals.cjs'),{PageRouter}=require('../deckforge-ii-plugin-host/page-router.cjs');
const {parseState}=require('../deckforge-ii-icon-lab/sdk-state.cjs'),{ElgatoFleet}=require('./fleet.cjs'),{createElgatoRegistry}=require('./registry.cjs'),{createMixedRouting}=require('./mixed-routing.cjs');
const probe=path.resolve(process.argv[2]),counter=path.resolve(process.argv[3]),{WebSocketServer}=require(path.resolve(process.argv[4]));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'df-ii-mixed-')),userData=path.join(tmp,'II');
const info={application:{font:'Arial',language:'en',platform:'windows',platformVersion:'10',version:'7.1.0'},colors:{buttonMouseOverBackgroundColor:'#444444',buttonPressedBackgroundColor:'#555555',buttonPressedBorderColor:'#999999',buttonPressedTextColor:'#ffffff',highlightColor:'#ffffff'},devicePixelRatio:1,devices:[{id:'deckforge-ii-virtual',name:'DeckForge II test',size:{columns:5,rows:3},type:0}]};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label){for(let i=0;i<150;i++){if(fn())return;await sleep(40);}throw Error('Timeout: '+label);}
async function main(){
 const uHost=new UlanziHost({WebSocketServer,settingsFile:path.join(userData,'ulanzi-plugin-settings.json')});
 const uRegistry=new PluginRegistry({userData,host:uHost}),uVisuals=new VisualStore({host:uHost,parseState});
 const bundled=process.argv[5]?require('./node-runtime.cjs').createBundledNodeResolver(path.resolve(process.argv[5])):null;
 if(bundled){assert.equal(bundled(20).nodeMajor,20);assert.equal(bundled(24).nodeMajor,24);assert.throws(()=>bundled(22),/Unsupported declared/);console.log('ELGATO_BUNDLED_NODE_OK: both official x64 binaries launch with exact declared major');}
 const eHost=new ElgatoFleet({WebSocketServer,registrationInfo:info,settingsFile:path.join(userData,'elgato-plugin-settings.json'),resolveNode:bundled||undefined});
 const eRegistry=createElgatoRegistry({userData,host:eHost});
 const mixed=createMixedRouting({ulanzi:{host:uHost,registry:uRegistry,visuals:uVisuals},elgato:{host:eHost,registry:eRegistry,visuals:eHost.visuals}});
 const router=new PageRouter(mixed),frames=new Map(),stops=[];
 mixed.host.on('plugin-stopped',(uuid,reason)=>stops.push({uuid,reason}));
 router.on('frame',v=>frames.set(v.slot,v));router.on('removed',v=>frames.delete(v.slot));
 const press=(slot,token)=>{assert(router.input({index:slot,kind:1,pressed:true},token));assert(router.input({index:slot,kind:1,pressed:false},token));};
 try{
  const u=mixed.registry.install(probe),e=mixed.registry.install(counter);
  assert.equal(u.format,'ulanzi');assert.equal(e.format,'elgato');
  const list=mixed.registry.list().plugins;assert.equal(list.length,2);assert(list.every(p=>!p.trusted&&!p.running));
  const a={slot:0,pluginUUID:u.uuid,actionUUID:u.uuid+'.titlecounter',instanceId:randomUUID()};
  const b={slot:1,pluginUUID:e.uuid,actionUUID:list.find(p=>p.uuid===e.uuid).actions[0].uuid,instanceId:randomUUID(),settings:{incrementBy:2}};
  const denied=await router.reconcile('untrusted',[a,b]);assert.equal(denied.errors.length,2);assert.equal(uHost.plugins.size,0);assert.equal(eHost.plugins.size,0);
  await mixed.registry.setTrusted(u.uuid,true);await mixed.registry.setTrusted(e.uuid,true);
  router.status({connected:true});assert.deepEqual((await router.reconcile('p1',[a,b])).errors,[]);router.displayedPage('p1');
  const title=(slot,value)=>frames.get(slot)?.frame.title===value;
  await until(()=>title(0,'0')&&title(1,'0'),'both native SDKs mounted');
  press(0,'p1');press(1,'p1');await until(()=>title(0,'1')&&title(1,'2'),'independent input and output');
  assert.equal(uHost.plugins.size,1);assert.equal(eHost.plugins.size,1);
  if(bundled)assert.equal(eHost.plugins.get(e.uuid).host.current.child.spawnfile,bundled(20).node);
  const moved={...b,slot:2};frames.clear();
  assert.deepEqual((await router.reconcile('p2',[a,moved])).errors,[]);router.displayedPage('p2');
  await until(()=>title(0,'1')&&title(2,'2'),'page move retains state');
  press(2,'p1');await sleep(100);assert(title(2,'2'));
  press(2,'p2');await until(()=>title(2,'4'),'new page input');
  // Exercise the unchanged native processes through the common device-status gate.
  router.status({connected:true,paused:true});
  press(0,'p2');press(2,'p2');await sleep(150);
  assert(title(0,'1')&&title(2,'4'),'paused input must not reach either engine');
  router.status({connected:true});press(2,'p2');
  await until(()=>title(2,'6'),'resume native input');
  router.status({connected:false});
  press(0,'p2');press(2,'p2');await sleep(150);
  assert(title(0,'1')&&title(2,'6'),'offline input must not reach either engine');
  router.status({connected:true});
  press(0,'p2');press(2,'p2');await sleep(150);
  assert(title(0,'1')&&title(2,'6'),'reconnection must wait for displayed-page acknowledgement');
  router.displayedPage('p2');press(2,'p2');
  await until(()=>title(2,'8'),'reconnected input after display acknowledgement');
  // Kill only the test Counter child, not the host or user's processes.
  const oldChild=eHost.lookup(e.uuid).host.current.child;
  const surviving=uHost.plugins.get(u.uuid);
  assert(oldChild.kill(),'failed to terminate test Counter');
  await until(()=>!eHost.plugins.has(e.uuid)&&!router.active.has(2)&&!frames.has(2),'crashed plugin context removed');
  assert.equal(uHost.plugins.get(u.uuid),surviving);
  assert.deepEqual(stops,[{uuid:e.uuid,reason:'unexpected'}]);
  press(0,'p2');await until(()=>title(0,'2'),'Ulanzi remains available after Elgato child exit');
  assert.deepEqual((await router.reconcile('recovery',[a,moved])).errors,[]);
  router.displayedPage('recovery');
  await until(()=>frames.get(2)?.token==='recovery'&&title(2,'8'),'restarted original Counter persisted state');
  assert.notEqual(eHost.lookup(e.uuid).host.current.child,oldChild);
  assert.equal(uHost.plugins.get(u.uuid),surviving);
  press(2,'recovery');await until(()=>title(2,'10'),'restarted native input');
  console.log('MIXED_NATIVE_RECOVERY_OK: pause, disconnect, display acknowledgement, child exit isolation, explicit reconciliation and persisted settings');
  // Verify the opposite failure direction with the unchanged Probe.
  const config={slot:3,pluginUUID:u.uuid,actionUUID:u.uuid+'.settings',instanceId:randomUUID(),settings:{label:'fallback'}};
  uHost.settings.setAction(u.uuid,{uuid:config.actionUUID,actionid:config.instanceId},{label:'saved probe'});
  assert.deepEqual((await router.reconcile('probe-before-exit',[a,moved,config])).errors,[]);
  router.displayedPage('probe-before-exit');
  await until(()=>title(0,'2')&&title(2,'10')&&title(3,'saved probe'),'both engines before Probe exit');
  const oldProbe=uHost.plugins.get(u.uuid).child,liveCounter=eHost.lookup(e.uuid).host.current.child;
  assert(oldProbe.kill(),'failed to terminate test Probe');
  await until(()=>!uHost.plugins.has(u.uuid)&&!router.active.has(0)&&!router.active.has(3)&&!frames.has(0)&&!frames.has(3),'all crashed Probe contexts removed');
  assert.equal(eHost.lookup(e.uuid).host.current.child,liveCounter);
  assert.deepEqual(stops,[{uuid:e.uuid,reason:'unexpected'},{uuid:u.uuid,reason:'unexpected'}]);
  press(2,'probe-before-exit');await until(()=>title(2,'12'),'Elgato remains available after Ulanzi child exit');
  assert.deepEqual((await router.reconcile('probe-recovery',[a,moved,config])).errors,[]);
  router.displayedPage('probe-recovery');
  await until(()=>frames.get(0)?.token==='probe-recovery'&&title(0,'0')&&title(2,'12')&&title(3,'saved probe'),'Probe restart restores saved settings, not transient counter');
  assert.notEqual(uHost.plugins.get(u.uuid).child,oldProbe);
  assert.equal(eHost.lookup(e.uuid).host.current.child,liveCounter);
  press(0,'probe-recovery');await until(()=>title(0,'1'),'restarted Probe input');
  console.log('MIXED_NATIVE_ULANZI_RECOVERY_OK: Probe child exit, context cleanup, surviving Elgato process, explicit reconciliation and saved settings');
  await mixed.registry.setTrusted(e.uuid,false);assert.equal(eHost.plugins.size,0);assert.equal(uHost.plugins.size,1);assert(!router.active.has(2));
  assert.deepEqual(stops,[{uuid:e.uuid,reason:'unexpected'},{uuid:u.uuid,reason:'unexpected'},{uuid:e.uuid,reason:'requested'}]);
  console.log('MIXED_NATIVE_STOP_REASON_OK: unexpected child exits distinguished from explicit trust revocation');
  press(0,'probe-recovery');await until(()=>title(0,'2'),'other engine continues after revocation');
  assert.notEqual(uRegistry.root,eRegistry.root);assert.notEqual(uRegistry.trustFile,eRegistry.trustFile);
  assert.deepEqual((await router.reconcile('p3',[],{deleted:[a.instanceId,config.instanceId]})).errors,[]);
  assert.equal(router.active.size,0);
  // Enable the same shared recovery path used in the editor, after the
  // explicit-reconciliation tests above. Never change original packages.
  router.autoRecover=true;router.recoveryDelayMs=500;
  const recovered=[];router.on('recovery',v=>recovered.push(v));
  await mixed.registry.setTrusted(e.uuid,true);
  const autoA={...a,instanceId:randomUUID()},autoB={...b,instanceId:randomUUID()},autoCfg={...config,instanceId:randomUUID(),settings:{label:'auto saved'}};
  assert.deepEqual((await router.reconcile('auto',[autoA,autoB,autoCfg])).errors,[]);router.displayedPage('auto');
  await until(()=>title(0,'0')&&title(1,'0')&&title(3,'auto saved'),'auto recovery baseline');
  press(1,'auto');await until(()=>title(1,'2'),'persisted Counter before auto restart');
  const firstCounter=eHost.lookup(e.uuid).host.current.child,firstProbe=uHost.plugins.get(u.uuid).child;
  assert(firstCounter.kill());
  await until(()=>recovered.some(v=>v.uuid===e.uuid&&v.status==='restored')&&title(1,'2'),'automatic Elgato recovery');
  assert.notEqual(eHost.lookup(e.uuid).host.current.child,firstCounter);assert.equal(uHost.plugins.get(u.uuid).child,firstProbe);
  press(1,'auto');await until(()=>title(1,'4'),'Counter input after automatic restart');
  const secondCounter=eHost.lookup(e.uuid).host.current.child;
  assert(firstProbe.kill());
  await until(()=>recovered.some(v=>v.uuid===u.uuid&&v.status==='restored')&&title(0,'0')&&title(3,'auto saved'),'automatic Ulanzi recovery');
  assert.notEqual(uHost.plugins.get(u.uuid).child,firstProbe);assert.equal(eHost.lookup(e.uuid).host.current.child,secondCounter);
  press(0,'auto');await until(()=>title(0,'1'),'Probe input after automatic restart');
  assert(secondCounter.kill());
  await until(()=>recovered.filter(v=>v.uuid===e.uuid&&v.status==='restored').length===2&&title(1,'4'),'second allowed automatic restart');
  assert(eHost.lookup(e.uuid).host.current.child.kill());
  await until(()=>recovered.some(v=>v.uuid===e.uuid&&v.status==='exhausted'),'bounded restart budget');
  await sleep(650);assert(!eHost.plugins.has(e.uuid));assert(!router.active.has(1));
  // Changing page or withdrawing approval cancels a pending recovery.
  assert(uHost.plugins.get(u.uuid).child.kill());
  await until(()=>router.recoveries.has(u.uuid),'pending recovery before page change');
  assert.deepEqual((await router.reconcile('away',[])).errors,[]);router.displayedPage('away');
  await sleep(650);assert(!uHost.plugins.has(u.uuid));assert.equal(router.active.size,0);
  assert.deepEqual((await router.reconcile('revoke',[autoA])).errors,[]);router.displayedPage('revoke');
  await until(()=>title(0,'0')&&router.active.has(0),'explicit page activation remains available');
  assert(uHost.plugins.get(u.uuid).child.kill());
  await until(()=>router.recoveries.has(u.uuid),'pending recovery before revoke');
  await router.stopOperation(u.uuid,()=>mixed.registry.setTrusted(u.uuid,false));
  await sleep(650);assert(!uHost.plugins.has(u.uuid));assert(!router.active.has(0));assert(!router.recoveries.has(u.uuid));
  console.log('MIXED_NATIVE_AUTO_RECOVERY_OK: both original processes, persisted settings, isolated restart, rolling budget, page cancellation and trust revocation');
  // Repeated page visits, temporary action deletion and reconnect gates with
  // the same two native processes. This is bounded churn, not a multi-hour soak.
  await mixed.registry.setTrusted(u.uuid,true);await mixed.registry.setTrusted(e.uuid,true);
  const steadyA={...a,instanceId:randomUUID()},steadyB={...b,instanceId:randomUUID()};
  const steady=[steadyA,steadyB];
  const enter=async(token,entries,deleted=[])=>{
   frames.clear();const result=await router.reconcile(token,entries,{deleted});
   assert.deepEqual(result.errors,[]);router.displayedPage(token);
  };
  await enter('steady',steady);
  await until(()=>title(0,'0')&&title(1,'0'),'churn baseline');
  const steadyProbe=uHost.plugins.get(u.uuid),steadyCounter=eHost.lookup(e.uuid).host.current.child;
  const baseline={mounted:router.mounted.size,ulanzi:steadyProbe.contexts.size,elgato:eHost.contexts.size,visuals:uVisuals.items.size};
  const initialStops=stops.length;
  const ctx=v=>({uuid:v.actionUUID,actionid:v.instanceId});
  for(let round=1;round<=40;round++){
   const token='churn-'+round,scratchU={...config,instanceId:randomUUID(),settings:{label:'round '+round}},scratchE={...b,slot:4,instanceId:randomUUID()};
   uHost.settings.setAction(u.uuid,ctx(scratchU),scratchU.settings);
   await enter(token,[...steady,scratchU,scratchE]);
   await until(()=>title(0,String(round-1))&&title(1,String((round-1)*2))&&title(3,'round '+round)&&title(4,'0'),'churn mount '+round);
   // Offline, paused, and old page tokens must not increment the counters.
   if(round%5===0){
    router.status({connected:true,paused:true});press(0,token);press(1,token);
    router.status({connected:false});press(0,token);press(1,token);
    router.status({connected:true,inputSuspended:true});press(0,token);press(1,token);
    router.status({connected:true});press(0,token);press(1,token);
    router.displayedPage(token);
   }
   press(0,'obsolete');press(1,'obsolete');
   press(0,token);press(1,token);press(4,token);
   await until(()=>title(0,String(round))&&title(1,String(round*2))&&title(4,'2'),'churn input '+round);
   assert(Object.keys(eHost.settings.getAction(e.uuid,ctx(scratchE))).length>0,'Counter settings saved before deletion');
   await enter(token+'-return',steady,[scratchU.instanceId,scratchE.instanceId]);
   await until(()=>title(0,String(round))&&title(1,String(round*2)),'churn return '+round);
   assert.deepEqual(uHost.settings.getAction(u.uuid,ctx(scratchU)),{});
   assert.deepEqual(eHost.settings.getAction(e.uuid,ctx(scratchE)),{});
   assert.equal(router.mounted.size,baseline.mounted);assert.equal(steadyProbe.contexts.size,baseline.ulanzi);
   assert.equal(eHost.contexts.size,baseline.elgato);assert.equal(uVisuals.items.size,baseline.visuals);
   assert.equal(router.active.size,2);assert.equal(router.held.size,0);assert.equal(router.blocked.size,0);
   assert.equal(uHost.plugins.get(u.uuid),steadyProbe);assert.equal(eHost.lookup(e.uuid).host.current.child,steadyCounter);
   assert.equal(stops.length,initialStops);
  }
  await enter('churn-clean',[],steady.map(v=>v.instanceId));
  assert.equal(router.active.size,0);assert.equal(router.mounted.size,baseline.mounted-2);
  console.log('MIXED_NATIVE_CHURN_OK: 40 repeated page cycles, 120 valid presses, eight pause/reconnect gates, deleted settings and context counts, unchanged children');
  if(process.argv[6]){
   const layouts=mixed.registry.install(path.resolve(process.argv[6]));
   await mixed.registry.setTrusted(layouts.uuid,true);
   const dial={slot:16,pluginUUID:layouts.uuid,actionUUID:layouts.uuid+'.feedback',instanceId:randomUUID(),format:'elgato',settings:{value:50}};
   assert.deepEqual((await router.reconcile('dial',[dial])).errors,[]);router.displayedPage('dial');
   const read=()=>eHost.settings.getAction(layouts.uuid,{uuid:dial.actionUUID,actionid:dial.instanceId}).value;
   const title=()=>frames.get(16)?.frame.feedback?.title?.text;
   await until(()=>read()===50&&title()?.endsWith('50'),'original encoder initial feedback');
   const native=eHost.lookup(layouts.uuid).host,wire=[],input=native.input.bind(native);
   native.input=(id,event,extra)=>{wire.push({id,event,extra});return input(id,event,extra);};
   assert(router.input({index:17,kind:2,state:3},'dial'));await until(()=>read()===51&&title()?.endsWith('51'),'right tick');
   assert(router.input({index:17,kind:2,state:1},'dial'));
   assert(router.input({index:17,kind:2,state:4},'dial'));await until(()=>read()===50&&title()?.endsWith('50'),'held left tick');
   assert(router.input({index:17,kind:2,state:0},'dial'));
   assert.deepEqual(wire.map(v=>[v.event,v.extra]),[['dialRotate',{ticks:1,pressed:false}],['dialDown',{}],['dialRotate',{ticks:-1,pressed:true}],['dialUp',{}]]);
   assert.deepEqual(native.current.contexts.get(dial.instanceId).coordinates,{column:0,row:0});
   assert.equal(native.current.contexts.get(dial.instanceId).controller,'Encoder');
   assert.deepEqual((await router.reconcile('dial-away',[])).errors,[]);
   assert.deepEqual((await router.reconcile('dial-back',[dial])).errors,[]);
   await until(()=>read()===50&&title()?.endsWith('50'),'encoder page return');
   const custom={...dial,slot:17,actionUUID:layouts.uuid+'.custom-layout',instanceId:randomUUID(),settings:{value:0}};
   const built={...dial,slot:18,actionUUID:layouts.uuid+'.built-in-layout',instanceId:randomUUID(),settings:{value:0}};
   assert.deepEqual((await router.reconcile('layouts',[dial,custom,built])).errors,[]);router.displayedPage('layouts');
   const diagnostics=[];eHost.on('diagnostic',v=>diagnostics.push(v));
   const current=slot=>frames.get(slot)?.frame;
   const rotate=(slot,state=3)=>assert(router.input({index:slot+1,kind:2,state},'layouts'));
   rotate(17);await until(()=>current(17)?.originalLayout==='layouts/custom-layout-2.json'&&current(17)?.feedback?.icon?.image?.startsWith('data:image/png;base64,'),'original custom pixmap');
   const dog=current(17).feedback.icon.image;
   rotate(17);await until(()=>current(17)?.originalLayout==='layouts/custom-layout-3.json'&&current(17)?.feedback?.title?.text?.endsWith('50')&&current(17)?.feedback?.icon?.image?.startsWith('data:image/svg+xml;base64,'),'custom gauge and pixmap');
   assert.notEqual(current(17).feedback.icon.image,dog);
   rotate(17);await until(()=>current(17)?.originalLayout==='layouts/custom-layout-4.json'&&current(17)?.feedback?.icon?.image?.startsWith('data:image/svg+xml;base64,')&&current(17)?.feedback?.title?.text?.endsWith('0'),'custom multiple items');
   for(const expected of ['$A0','$A1','$B1','$B2','$C1']){
    rotate(18);await until(()=>current(18)?.originalLayout===expected&&current(18)?.feedback?.title?.text?.includes('Layout '+expected),'original built-in '+expected);
   }
   await until(()=>current(18)?.feedback?.title?.text?.endsWith('25 · 75'),'numbered built-in indicators');
   // The pinned original sample refers to a missing image; do not patch its bytes.
   assert(diagnostics.some(v=>v.plugin===layouts.uuid&&v.message.includes('Encoder feedback image icon1')));
   assert(current(18)?.feedback?.icon?.image?.startsWith('data:image/svg+xml;base64,'),'fallback action icon');
   const {ElgatoFrames}=require('./frames.cjs'),meta=eHost.lookup(layouts.uuid).meta;
   const warnings=[],numbered=new ElgatoFrames(meta.root,meta.actions.get(built.actionUUID),'','Encoder',m=>warnings.push(m));
   numbered.apply('setFeedbackLayout',{layout:'$C1'});
   numbered.apply('setFeedback',{title:'Layout $C1',icon1:{value:'imgs/actions/built-in-layout/built-in-layout.svg'},indicator1:25});
   const validIcon=numbered.snapshot().feedback.icon.image;
   numbered.apply('setFeedback',{icon1:{value:'../missing.svg'},indicator2:75});
   assert.equal(numbered.snapshot().feedback.icon.image,validIcon);assert(numbered.snapshot().feedback.title.text.endsWith('25 · 75'));assert.equal(warnings.length,1);
   const direct=new ElgatoFrames(meta.root,meta.actions.get(custom.actionUUID),'','Encoder');
   direct.apply('setFeedbackLayout',{layout:'layouts/custom-layout-2.json'});
   assert.throws(()=>direct.apply('setFeedbackLayout',{layout:'../missing.json'}));
   assert.equal(direct.snapshot().originalLayout,'layouts/custom-layout-2.json');
   direct.apply('setFeedback',{'my-image':'imgs/actions/custom-layout/doggo.png'});
   assert.equal(direct.snapshot().feedback.icon.image,dog);
   direct.apply('setFeedback',{'my-image':{enabled:false}});
   assert.notEqual(direct.snapshot().feedback.icon.image,dog);
   direct.apply('setFeedbackLayout',{layout:'layouts/custom-layout-3.json'});
   assert(direct.snapshot().feedback.title.text.endsWith('50'));
   console.log('ELGATO_LAYOUT_PROJECTION_OK: original custom layout keys, images and gauge values, built-in numbered fields, safe layout transitions');
   console.log('ELGATO_NATIVE_ENCODER_OK: unchanged Layout Previews, official dial input and projected feedback, persisted settings');
  }
  console.log('MIXED_NATIVE_ROUTER_OK: original Ulanzi Probe and Elgato Counter, one page router, separate trust and storage, isolated key events and frames, page move, revocation and deletion');
 }finally{await router.close();mixed.close();uVisuals.close();await Promise.all([uHost.close(),eHost.close()]);fs.rmSync(tmp,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
