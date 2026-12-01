'use strict';
const {app,BrowserWindow,screen}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {UlanziHost}=require('./host.cjs'),{openInspectorWindow,ownedBounds}=require('./inspector-window.cjs');
const root=path.resolve(process.argv.at(-1)),{WebSocketServer}=require(path.join(root,'node_modules','ws'));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'df-ii-pi-'));app.setPath('userData',temp);
let host;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){const end=Date.now()+8000;while(Date.now()<end){if(await fn())return;await sleep(50);}throw Error('Inspector condition timeout');}
async function main(){
 host=new UlanziHost({WebSocketServer,settingsFile:path.join(temp,'settings.json')});
 const {uuid}=await host.start(root,{trusted:true});const context={uuid:uuid+'.settings',key:'0_0',actionid:'browser-A'},visual=[];
 host.on('visual',v=>visual.push(v.message));host.mount(uuid,context);
 const owner=new BrowserWindow({width:900,height:700,show:false});
 let win=await openInspectorWindow({host,uuid,context,BrowserWindow,parent:owner,show:false});
 assert.equal(win.getParentWindow(),owner);assert.equal(win.isModal(),true);
 assert.deepEqual(win.getBounds(),ownedBounds(owner,420,440));
 const area=screen.getDisplayMatching(owner.getBounds()).workArea,b=win.getBounds();assert(b.x>=area.x&&b.y>=area.y&&b.x+b.width<=area.x+area.width&&b.y+b.height<=area.y+area.height);
 console.log('ULANZI_OWNED_PI_OK: modal parent and owner monitor bounds');
 const exec=js=>win.webContents.executeJavaScript(js);
 await until(()=>exec("document.getElementById('save').disabled===false"));
 assert.equal(await exec("typeof require"),'undefined');
 await exec("$UD.setSettings({label:'Auto Saved'})");
 await until(()=>visual.some(m=>m.cmd==='setTitle'&&m.param.text==='Auto Saved'));await sleep(350);assert(!win.isDestroyed(),'automatic save must not close');
 win.show();win.focus();
 const clickSave=async()=>{
  const point=await exec("(()=>{const r=document.getElementById('save').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
  const d=win.webContents.debugger;d.attach('1.3');
  try{await d.sendCommand('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});await d.sendCommand('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});}finally{if(!win.isDestroyed()&&d.isAttached())d.detach();}
 };
 const original=host.settings.setAction;host.settings.setAction=()=>{throw Error('Injected storage failure');};
 await exec("document.getElementById('label').value='Failed Save'");await clickSave();await sleep(400);assert(!win.isDestroyed(),'failed save must keep window');
 host.settings.setAction=original;
 await exec("document.getElementById('label').value='Browser Saved'");await clickSave();
 await until(()=>visual.some(m=>m.cmd==='setTitle'&&m.param.actionid===context.actionid&&m.param.text==='Browser Saved'));
 await until(()=>win.isDestroyed());console.log('ULANZI_PI_SAVE_CLOSE_OK: automatic save stays open, failed save stays open, explicit successful save closes');
 owner.destroy();await host.close();
 host=new UlanziHost({WebSocketServer,settingsFile:path.join(temp,'settings.json')});await host.start(root,{trusted:true});host.mount(uuid,context);
 win=await openInspectorWindow({host,uuid,context,BrowserWindow,show:false});
 await until(()=>exec("document.getElementById('label').value==='Browser Saved'"));
 win.destroy();console.log('ULANZI_REAL_HTML_PI_OK: unchanged official HTML SDK in sandboxed Electron, save to Node plugin, reopen after restart');
}
app.whenReady().then(main).then(async()=>{await host?.close();app.exit(0);}).catch(async e=>{console.error(e);await host?.close();app.exit(1);});
