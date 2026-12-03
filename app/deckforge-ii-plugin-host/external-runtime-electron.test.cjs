'use strict';
const {app,BrowserWindow}=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createExternalRuntime}=require('./external-runtime.cjs'),{createRasterWindow}=require('./device-raster.cjs');
const {parseState}=require('../deckforge-ii-icon-lab/sdk-state.cjs');
const hotkeys=require('../deckforge-ii-icon-lab/hotkeys-ii.cjs');
const root=path.resolve(process.argv.at(-1)),{WebSocketServer}=require(path.join(root,'node_modules','ws'));
const encoder=require('../host-output-build/node_modules/gifenc');
const {createDeviceHost,TestDeck}=require('../host-output-build/device-host.cjs');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'df-ii-runtime-'));app.setPath('userData',path.join(temp,'electron'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){const end=Date.now()+10000;while(Date.now()<end){const result=await fn();if(result)return result;await sleep(30);}throw Error('External runtime timeout');}
async function main(){
 const events=[],keys=[],urls=[],logs=[];
 const runtime=createExternalRuntime({userData:path.join(temp,'II'),WebSocketServer,BrowserWindow,dialog:{showOpenDialog:async()=>({canceled:true,filePaths:[]})},parseState,encoder,hotkeys,sendHotkey:v=>keys.push(v),openExternal:v=>urls.push(v),toast:()=>{},log:(...v)=>logs.push(v),publish:v=>events.push(v),showWindows:false});
 const raster=createRasterWindow(BrowserWindow),deck=new TestDeck(),device=createDeviceHost({log:()=>{},send:(event,v)=>{if(event==='status')runtime.status(v);if(event==='synced')runtime.displayed(v.pageToken);}});
 try{
  const {uuid}=runtime.install(root);assert.equal(runtime.list().plugins[0].trusted,false);await runtime.trust(uuid,true);
  const item=(kind,slot,id)=>({slot,pluginUUID:uuid,actionUUID:uuid+'.'+kind,instanceId:id});
  const a=item('titlecounter',0,'A'),k=item('hotkey',1,'K'),u=item('url',2,'U');
  const blank=await raster.renderStatic({image:null,title:'',width:196,height:196}),wide=await raster.renderStatic({image:null,title:'',width:392,height:196});
  const base=Array.from({length:14},(_,index)=>({index,png:index===13?wide:blank,format:'png'}));
  const key=(index,pressed)=>({kind:1,index,pressed,state:pressed?1:0});
  await device.attach(deck);
  const result=await runtime.reconcile('page-A',[a,k,u]);assert.deepEqual(result.errors,[]);
  await until(()=>events.some(v=>v.slot===0&&v.frame?.title==='0'));
  const first=await until(async()=>{const v=await runtime.compose('page-A',base);return !v.stale&&v;});
  assert.notEqual(first.images[0].png,blank);
  assert.equal(first.images[3].png,blank);
  device.sync(first.images,'blank',false,'page-A');await until(()=>deck.pages.length===1);
  // The only physical sender is the existing device host. Explicitly
  // acknowledge the simulated device page before routing test input.
  runtime.displayed('page-A');
  assert(runtime.input(key(0,true),'page-A'));assert(runtime.input(key(0,false),'page-A'));
  await until(()=>events.some(v=>v.slot===0&&v.frame?.title==='1'));
  const next=await until(async()=>{const v=await runtime.compose('page-A',base);return !v.stale&&v;});
  device.sync(next.images,'blank',false,'page-A');await until(()=>deck.keys.length>=1);
  runtime.input(key(1,true),'page-A');runtime.input(key(1,false),'page-A');await until(()=>keys[0]==='Ctrl+A');
  runtime.input(key(2,true),'page-A');runtime.input(key(2,false),'page-A');await until(()=>urls[0]==='https://example.com/');
  assert.equal(runtime.input(key(3,true),'page-A'),false);
  await runtime.reconcile('page-B',[]);assert.equal((await runtime.compose('page-A',base)).stale,true);
  assert.equal(runtime.input(key(0,true),'page-B'),false);
  await runtime.close();assert.equal((await runtime.compose('page-B',base)).stale,true);
  console.log('ULANZI_RUNTIME_INTEGRATION_OK: unified main boundary, original installed SDK, base-image merge, existing single device host, actual input and system requests, stale page rejection');
 }finally{device.detach();raster.close();await runtime.close();}
}
app.whenReady().then(main).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1);});
