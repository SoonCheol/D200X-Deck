'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {UlanziHost}=require('./host.cjs');
const root=path.resolve(process.argv[2]);
const {WebSocketServer,WebSocket}=require(path.join(root,'node_modules','ws'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
 const host=new UlanziHost({WebSocketServer}),inbox=[],diagnostics=[];
 host.on('visual',v=>inbox.push(v));host.on('diagnostic',v=>diagnostics.push(v));
 try{
  const meta=host.inspect(root);assert.equal(meta.manifest.Version,'0.1.4');assert.equal(meta.actions.size,25);
  await assert.rejects(host.start(root),/trust/);
  const launch=await host.start(root,{trusted:true}),uuid=launch.uuid;
  await assert.rejects(host.start(root,{trusted:true}),/already/);
  const next=async pred=>{const end=Date.now()+5000;while(Date.now()<end){const i=inbox.findIndex(pred);if(i>=0)return inbox.splice(i,1)[0].message;await sleep(10);}throw Error('Expected visual not received');};
  const ctx=(kind,key,id)=>({uuid:uuid+'.'+kind,key,actionid:id});
  const a=ctx('titlecounter','0_0','a'),b=ctx('titlecounter','1_0','b'),counter=ctx('counter','2_0','c'),dial=ctx('dial','3_3','d');
  const title=async(c,value)=>assert.equal((await next(x=>x.message.cmd==='setTitle'&&x.message.param?.actionid===c.actionid)).param.text,value);
  // Mount includes add/paramfromapp/setactive; titlecounter renders on add and activation.
  host.mount(uuid,a);await title(a,'0');await title(a,'0');
  host.mount(uuid,b);await title(b,'0');await title(b,'0');
  host.input(uuid,a,'keydown');host.input(uuid,a,'run');host.input(uuid,a,'keyup');await title(a,'1');
  host.input(uuid,b,'run');await title(b,'1');
  host.input(uuid,a,'run');await title(a,'2');
  host.active(uuid,a,false);assert.equal(host.input(uuid,a,'run'),false);await sleep(100);
  assert(!inbox.some(x=>x.message.param?.actionid==='a'));
  host.active(uuid,a,true);await title(a,'2');
  host.clear(uuid,a);assert.throws(()=>host.input(uuid,a,'run'),/Unknown action/);
  host.mount(uuid,a);await title(a,'0');await title(a,'0');
  host.mount(uuid,counter);
  const state=async n=>{const v=(await next(x=>x.message.cmd==='state'&&x.message.param.statelist.some(v=>v.actionid==='c'))).param.statelist[0];assert.equal(v.state,n%2);assert.equal(v.textData,String(n));};
  await state(0);await state(0);host.input(uuid,counter,'run');await state(1);
  host.mount(uuid,dial);
  const feedback=async label=>assert.equal((await next(x=>x.message.cmd==='setFeedback'&&x.message.actionid==='d')).layout.title.text,label);
  await feedback('READY');await feedback('READY');
  host.input(uuid,dial,'dialdown');await feedback('DOWN 0');await sleep(800);
  host.input(uuid,dial,'dialrotate',{rotateEvent:'hold-right'});await feedback('HR 1');host.input(uuid,dial,'dialup');await feedback('UP 1');
  assert.throws(()=>host.input(uuid,dial,'dialrotate',{rotateEvent:'invalid'}),/Invalid rotate/);
  assert.throws(()=>host.input(uuid,a,'dialdown'),/Not an encoder/);
  const other=new WebSocket('ws://127.0.0.1:'+launch.port);
  await new Promise((resolve,reject)=>{other.once('close',resolve);other.once('error',reject);});assert.equal(other.readyState,WebSocket.CLOSED);
  host.input(uuid,b,'run');await title(b,'2');
  await host.stop(uuid);assert.equal(host.plugins.size,0);
  const restart=await host.start(root,{trusted:true});assert.equal(restart.uuid,uuid);
  host.mount(uuid,b);await title(b,'0');await title(b,'0');
  await host.close();assert.equal(host.plugins.size,0);await assert.rejects(host.start(root,{trusted:true}),/closed/);
  console.log('ULANZI_HOST_PHASE1_OK: original Node plugin, isolated port, registration, independent contexts, add/clear/active, state/title/encoder routing, stop/restart');
 }finally{await host.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
