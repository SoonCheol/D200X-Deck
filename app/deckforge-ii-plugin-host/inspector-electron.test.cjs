'use strict';
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {UlanziHost}=require('./host.cjs'),{openInspectorWindow}=require('./inspector-window.cjs');
const root=path.resolve(process.argv.at(-1)),{WebSocketServer}=require(path.join(root,'node_modules','ws'));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'df-ii-pi-'));app.setPath('userData',temp);
let host;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){const end=Date.now()+8000;while(Date.now()<end){if(await fn())return;await sleep(50);}throw Error('Inspector condition timeout');}
async function main(){
 host=new UlanziHost({WebSocketServer,settingsFile:path.join(temp,'settings.json')});
 const {uuid}=await host.start(root,{trusted:true});const context={uuid:uuid+'.settings',key:'0_0',actionid:'browser-A'},visual=[];
 host.on('visual',v=>visual.push(v.message));host.mount(uuid,context);
 let win=await openInspectorWindow({host,uuid,context,BrowserWindow,show:false});
 const exec=js=>win.webContents.executeJavaScript(js);
 await until(()=>exec("document.getElementById('save').disabled===false"));
 assert.equal(await exec("typeof require"),'undefined');
 await exec("document.getElementById('label').value='Browser Saved';document.getElementById('save').click()");
 await until(()=>visual.some(m=>m.cmd==='setTitle'&&m.param.actionid===context.actionid&&m.param.text==='Browser Saved'));
 win.destroy();await host.close();
 host=new UlanziHost({WebSocketServer,settingsFile:path.join(temp,'settings.json')});await host.start(root,{trusted:true});host.mount(uuid,context);
 win=await openInspectorWindow({host,uuid,context,BrowserWindow,show:false});
 await until(()=>exec("document.getElementById('label').value==='Browser Saved'"));
 win.destroy();console.log('ULANZI_REAL_HTML_PI_OK: unchanged official HTML SDK in sandboxed Electron, save to Node plugin, reopen after restart');
}
app.whenReady().then(main).then(async()=>{await host?.close();app.exit(0);}).catch(async e=>{console.error(e);await host?.close();app.exit(1);});
