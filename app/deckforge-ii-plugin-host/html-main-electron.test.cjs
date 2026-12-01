'use strict';
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {UlanziHost}=require('./host.cjs'),{PluginRegistry}=require('./registry.cjs'),{VisualStore}=require('./visuals.cjs');
const {parseState}=require('../deckforge-ii-icon-lab/sdk-state.cjs');
const source=path.resolve(process.argv.at(-2)),reference=path.resolve(process.argv.at(-1));
const {WebSocketServer,WebSocket}=require(path.join(reference,'node_modules','ws'));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'df-ii-html-main-'));app.setPath('userData',path.join(temp,'electron'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){const end=Date.now()+8000;while(Date.now()<end){const v=await fn();if(v)return v;await sleep(40);}throw Error('HTML main test timeout');}
async function main(){
 const host=new UlanziHost({WebSocketServer,BrowserWindow}),registry=new PluginRegistry({userData:path.join(temp,'II'),host}),visuals=new VisualStore({host,parseState}),frames=[];
 visuals.on('frame',v=>frames.push(v));host.on('diagnostic',v=>console.log('diagnostic',v));visuals.on('diagnostic',v=>console.log('visual diagnostic',v));
 try{
  const meta=host.inspect(source);assert.equal(meta.runtime,'html');const {uuid}=registry.install(source);
  assert.equal(registry.list().plugins[0].runtime,'html');await assert.rejects(registry.start(uuid),/trust required/);
  await registry.setTrusted(uuid,true);const started=await registry.start(uuid);assert.equal(started.runtime,'html');
  const win=BrowserWindow.getAllWindows()[0];assert(win&&!win.isVisible());
  assert.equal(await win.webContents.executeJavaScript('typeof require'),'undefined');
  const c={uuid:meta.manifest.Actions[0].UUID,key:'0_0',actionid:'clock-A'};
  host.mount(uuid,c);
  const first=await until(()=>frames.find(f=>f.context.actionid===c.actionid&&f.format==='png'&&f.title));
  const second=await until(()=>frames.find(f=>f.context.actionid===c.actionid&&f.format==='png'&&f.title!==first.title&&f.title));
  assert.notEqual(first.title,second.title);
  host.active(uuid,c,false);await sleep(250);const n=frames.length;await sleep(1400);assert.equal(frames.length,n);
  host.active(uuid,c,true);await until(()=>frames.length>n);
  host.clear(uuid,c);assert.equal(visuals.get(c),null);
  await host.stop(uuid);assert(win.isDestroyed());assert.equal(host.plugins.size,0);
  await registry.start(uuid);assert.equal(BrowserWindow.getAllWindows().length,1);
  await registry.setTrusted(uuid,false);assert.equal(BrowserWindow.getAllWindows().length,0);
  console.log('ULANZI_HTML_MAIN_OK: unchanged official Analog Clock, installed original HTML runtime, canvas PNG updates, inactive/reactivation, clear, shutdown/restart');
 }finally{await host.close();visuals.close();}
}
app.whenReady().then(main).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1);});
