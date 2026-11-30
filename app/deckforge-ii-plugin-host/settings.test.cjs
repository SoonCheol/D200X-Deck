'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {UlanziHost}=require('./host.cjs');
const {SettingsStore}=require('./settings.cjs');
const root=path.resolve(process.argv[2]),{WebSocketServer,WebSocket}=require(path.join(root,'node_modules','ws'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'df-ii-settings-')),file=path.join(dir,'settings.json');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
 let host;const inbox=[],received=[];
 const start=async()=>{host=new UlanziHost({WebSocketServer,settingsFile:file});host.on('visual',v=>inbox.push(v.message));return host.start(root,{trusted:true});};
 const next=async(list,pred)=>{const end=Date.now()+5000;while(Date.now()<end){const n=list.findIndex(pred);if(n>=0)return list.splice(n,1)[0];await sleep(10);}throw Error('Expected message missing');};
 try{
  const {uuid}=await start(),ctx=(kind,id,key)=>({uuid:uuid+'.'+kind,key,actionid:id}),a=ctx('settings','stable-A','0_0'),b=ctx('settings','stable-B','1_0'),gw=ctx('globalwrite','gw','2_0'),gr=ctx('globalread','gr','3_0');
  const title=(c,v)=>next(inbox,m=>m.cmd==='setTitle'&&m.param.actionid===c.actionid&&m.param.text===v);
  host.mount(uuid,a);host.mount(uuid,b);await title(a,'설정 시험');await title(b,'설정 시험');
  const handle=await host.openInspector(uuid,a),u=new URL(handle.url);
  assert.equal(u.searchParams.get('uuid'),a.uuid);assert.equal(u.searchParams.get('actionid'),a.actionid);
  const html=await fetch(handle.url);assert.equal(html.status,200);assert.equal(await html.text(),fs.readFileSync(path.join(root,'inspector','index.html'),'utf8'));
  assert.equal((await fetch(new URL('/manifest.json',u))).status,404);
  const ws=new WebSocket('ws://127.0.0.1:'+u.searchParams.get('port'),{origin:u.origin});
  ws.on('message',m=>received.push(JSON.parse(String(m))));
  await new Promise((ok,fail)=>{ws.once('open',ok);ws.once('error',fail);});
  const send=(cmd,extra={},context=a)=>ws.send(JSON.stringify({cmd,...context,...extra}));
  send('connected',{code:0});await next(received,m=>m.cmd==='paramfromapp');
  send('getSettings');assert.deepEqual((await next(received,m=>m.cmd==='didReceiveSettings')).settings,{});
  send('setSettings',{settings:{label:'Saved A'}});
  await title(a,'Saved A');assert.deepEqual(new SettingsStore(file).getAction(uuid,a),{label:'Saved A'});
  send('setSettings',{settings:{label:'Forbidden'}},b);await sleep(100);
  assert.deepEqual(new SettingsStore(file).getAction(uuid,b),{});
  send('getSettings');assert.deepEqual((await next(received,m=>m.cmd==='didReceiveSettings')).settings,{label:'Saved A'});
  host.mount(uuid,gw);host.mount(uuid,gr);await title(gw,'G 0');await title(gr,'G 0');
  host.input(uuid,gw,'run');await title(gw,'G 1');await title(gr,'G 1');
  assert.deepEqual(new SettingsStore(file).getGlobal(uuid),{probeCount:1});
  send('getGlobalSettings');assert.deepEqual((await next(received,m=>m.cmd==='didReceiveGlobalSettings')).settings,{probeCount:1});
  handle.close();await host.close();inbox.length=0;
  await start();host.mount(uuid,{...a,key:'4_0'});host.mount(uuid,b);await title(a,'Saved A');await title(b,'설정 시험');
  host.mount(uuid,gr);await title(gr,'G 1');
  console.log('ULANZI_SETTINGS_PHASE3_OK: original Node SDK, original HTML bytes, inspector registration, context isolation, action/global settings and restart/move persistence');
 }finally{await host?.close();fs.rmSync(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
