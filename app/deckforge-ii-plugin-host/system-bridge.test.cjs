'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {UlanziHost}=require('./host.cjs'),{createSystemBridge}=require('./system-bridge.cjs'),hotkeys=require('../deckforge-ii-icon-lab/hotkeys-ii.cjs');
const root=path.resolve(process.argv[2]),{WebSocketServer}=require(path.join(root,'node_modules','ws'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
 const calls=[],diagnostics=[];
 const system=createSystemBridge({hotkeys,sendHotkey:key=>calls.push(['key',key]),openExternal:url=>calls.push(['url',url]),openLocal:(file,url)=>calls.push(['file',file,url]),toast:v=>calls.push(['toast',v]),log:v=>calls.push(['log',v])});
 const host=new UlanziHost({WebSocketServer,system});host.on('diagnostic',v=>diagnostics.push(v));
 try{
  const {uuid}=await host.start(root,{trusted:true});
  const a={uuid:uuid+'.hotkey',key:'0_0',actionid:'key'},b={uuid:uuid+'.url',key:'1_0',actionid:'url'};
  host.mount(uuid,a);host.mount(uuid,b);host.input(uuid,a,'run');host.input(uuid,b,'run');
  const end=Date.now()+5000;while(calls.length<2&&Date.now()<end)await sleep(10);
  assert.deepEqual(calls,[['key','Ctrl+A'],['url','https://example.com/']]);
  const execute=message=>system.execute({plugin:uuid,root,message});
  await execute({cmd:'openurl',url:'https://example.com/path',param:{q:'한글 & test'}});
  assert.equal(new URL(calls.at(-1)[1]).searchParams.get('q'),'한글 & test');
  await execute({cmd:'openurl',url:'inspector/index.html',local:true,param:{id:'a'}});
  assert.equal(calls.at(-1)[1],path.join(root,'inspector','index.html'));
  assert.equal(new URL(calls.at(-1)[2]).searchParams.get('id'),'a');
  await execute({cmd:'toast',msg:'hello'});await execute({cmd:'logMessage',message:'hello',level:'debug'});
  assert.deepEqual(calls.at(-2),['toast',{plugin:uuid,message:'hello'}]);assert.deepEqual(calls.at(-1),['log',{plugin:uuid,message:'hello',level:'debug'}]);
  const n=calls.length;
  await assert.rejects(execute({cmd:'hotkey',keylist:'not a key'}));
  await assert.rejects(execute({cmd:'openurl',url:'javascript:alert(1)'}));
  await assert.rejects(execute({cmd:'openurl',url:'../manifest.json',local:true}));
  await assert.rejects(system.execute({plugin:uuid,root,message:{cmd:'hotkey',keylist:'Ctrl+A'},current:()=>false}));
  assert.equal(calls.length,n);assert.equal(system.supports('openview'),false);
  console.log('ULANZI_SYSTEM_PHASE6A_OK: original SDK hotkey/openurl requests, injected OS callbacks, query encoding, local package resources, toast/log, invalid request rejection');
 }finally{await host.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
