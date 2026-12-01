'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {UlanziHost}=require('./host.cjs'),{PluginRegistry}=require('./registry.cjs'),{VisualStore}=require('./visuals.cjs'),{PageRouter}=require('./page-router.cjs');
const {parseState}=require('../deckforge-ii-icon-lab/sdk-state.cjs');
const root=path.resolve(process.argv[2]),{WebSocketServer}=require(path.join(root,'node_modules','ws'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'df-ii-page-'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
 const host=new UlanziHost({WebSocketServer,settingsFile:path.join(tmp,'settings.json')}),registry=new PluginRegistry({userData:tmp,host}),visuals=new VisualStore({host,parseState}),router=new PageRouter({host,registry,visuals}),frames=[];
 router.on('frame',f=>frames.push(f));
 const {uuid}=registry.install(root);await registry.setTrusted(uuid,true);
 const action=(kind,slot,id)=>({slot,instanceId:id,pluginUUID:uuid,actionUUID:uuid+'.'+kind});
 const a=action('titlecounter',0,'a'),b=action('titlecounter',0,'b'),down=action('down',1,'down'),up=action('up',2,'up'),hold=action('hold',3,'hold'),dial=action('dial',16,'dial');
 const key=(index,pressed)=>({kind:1,index,state:pressed?1:0,pressed});
 const knob=state=>({kind:2,index:17,state,pressed:state===1});
 const next=async(token,slot,pred)=>{const end=Date.now()+5000;while(Date.now()<end){const i=frames.findIndex(f=>f.token===token&&f.slot===slot&&pred(f.frame));if(i>=0)return frames.splice(i,1)[0].frame;await sleep(10);}throw Error('Expected routed frame missing '+token+'/'+slot);};
 const title=(token,slot,text)=>next(token,slot,f=>f.title===text);
 const feedback=(token,text)=>next(token,16,f=>f.feedback.title?.text===text);
 try{
  router.status({connected:true});assert.deepEqual((await router.reconcile('A',[a,down,up,hold,dial])).errors,[]);
  await title('A',0,'0');await title('A',1,'DOWN 0');await title('A',2,'UP 0');await title('A',3,'READY');await feedback('A','READY');
  router.input(key(0,true),'A');router.input(key(0,false),'A');await sleep(100);
  assert.equal(visuals.get(router.active.get(0).context).title,'0');
  router.displayedPage('A');
  router.input(key(0,true),'A');router.input(key(0,true),'A');await title('A',0,'1');router.input(key(0,false),'A');router.input(key(0,false),'A');
  router.input(key(1,true),'A');await title('A',1,'DOWN 1');router.input(key(1,false),'A');
  router.input(key(2,true),'A');router.input(key(2,false),'A');await title('A',2,'UP 1');
  router.input(key(3,true),'A');await title('A',3,'HOLD');await sleep(800);router.input(key(3,false),'A');await title('A',3,'LONG');
  router.input(knob(1),'A');await feedback('A','DOWN 0');await sleep(800);router.input(knob(5),'A');await feedback('A','HR 1');router.input(knob(0),'A');await feedback('A','UP 1');
  router.input(knob(4),'A');await feedback('A','HL 0');
  router.input(key(0,true),'A');await title('A',0,'2');
  assert.deepEqual((await router.reconcile('B',[b])).errors,[]);router.displayedPage('B');await title('B',0,'0');
  router.input(key(0,false),'B');router.input(key(0,true),'A');await sleep(100);assert.equal(visuals.get(router.active.get(0).context).title,'0');
  router.input(key(0,true),'B');router.input(key(0,false),'B');await title('B',0,'1');
  await router.reconcile('A2',[a,down,up,hold,dial]);router.displayedPage('A2');await title('A2',0,'2');
  router.input(key(0,true),'A2');await title('A2',0,'3');router.status({connected:true,paused:true});router.input(key(0,true),'A2');router.status({connected:true});router.input(key(0,false),'A2');
  router.input(key(0,true),'A2');router.input(key(0,false),'A2');await title('A2',0,'4');
  await router.reconcile('C',[],{deleted:['a']});assert(![...router.mounted.values()].some(m=>m.context.actionid==='a'));
  assert.equal(router.input(key(0,true),'C'),false);
  const stale=router.reconcile('stale',[a]),latest=router.reconcile('latest',[b]);assert.equal((await stale).stale,true);await latest;assert.equal(router.token,'latest');
  await registry.setTrusted(uuid,false);assert.equal(router.active.size,0);
  console.log('ULANZI_PAGE_INPUT_OK: actual original SDK down/run/up, dedup, long press, dial hold, stale page releases, pause, reactivation, delete and trust revoke');
 }finally{await router.close();visuals.close();await host.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
