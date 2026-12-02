'use strict';
const {app,BrowserWindow}=require('electron');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {ElgatoNodeHost,inspectNodePackage}=require('./host.cjs');
const {openElgatoInspector}=require('./inspector-window.cjs');
const folder=path.resolve(process.argv[2]),{WebSocketServer}=require(path.resolve(process.argv[3])),node=process.argv[4];
const meta=inspectNodePackage(folder),action=meta.manifest.Actions[0].UUID,device='deckforge-ii-virtual';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'df-elgato-pi-'));
app.setPath('userData',dir);app.on('window-all-closed',()=>{});
const info={application:{font:'Arial',language:'en',platform:'windows',platformVersion:'10',version:'7.1.0'},colors:{buttonMouseOverBackgroundColor:'#444444',buttonPressedBackgroundColor:'#555555',buttonPressedBorderColor:'#999999',buttonPressedTextColor:'#ffffff',highlightColor:'#ffffff'},devicePixelRatio:1,devices:[{id:device,name:'DeckForge II virtual test',size:{columns:5,rows:3},type:0}]};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label){for(let i=0;i<200;i++){if(await fn())return;await sleep(50);}throw Error('Timeout: '+label);}
async function main(){
 const host=new ElgatoNodeHost({WebSocketServer,node,nodeMajor:20,settingsFile:path.join(dir,'settings.json'),registrationInfo:info});
 host.on('diagnostic',v=>console.log('ELGATO_PI_DIAGNOSTIC',v));
 const id=randomUUID(),other=randomUUID(),titles=[];
 host.on('visual',v=>{if(v.event==='setTitle')titles.push(v);});
 let win,parent;
 const read=key=>host.settings.getAction(meta.manifest.UUID,{uuid:action,actionid:key});
 try{
  await host.start(folder,{trusted:true});
  host.mount({actionUUID:action,instanceId:id,device,coordinates:{column:0,row:0},settings:{incrementBy:2,count:0}});
  host.mount({actionUUID:action,instanceId:other,device,coordinates:{column:1,row:0},settings:{incrementBy:1,count:0}});
  parent=new BrowserWindow({show:false});
  const open=()=>openElgatoInspector({host,instanceId:id,BrowserWindow,parent,show:false});
  win=await open();
  const slider="document.querySelector('sdpi-range')?.shadowRoot?.querySelector('input[type=range]')";
  await until(()=>win.webContents.executeJavaScript('Number(('+slider+')?.value)===2'),'original SDPI slider with source settings');
  assert.equal(await win.webContents.executeJavaScript('typeof require'), 'undefined');
  await win.webContents.executeJavaScript("(()=>{const el="+slider+";el.value='4';el.dispatchEvent(new Event('change',{bubbles:true,composed:true}));return true;})()");
  await until(()=>read(id).incrementBy===4,'actual original HTML range save');
  // The second action has only fallback settings; no plugin write yet.
  assert.deepEqual(read(other),{});
  assert.equal(host.current.contexts.get(other).settings.incrementBy,1);
  host.input(id,'keyDown');await sleep(30);host.input(id,'keyUp');
  await until(()=>titles.some(v=>v.context===id&&v.payload.title==='4'),'original SDK receives new setting');
  win.close();await until(()=>win.isDestroyed(),'PI close');
  win=await open();
  await until(()=>win.webContents.executeJavaScript('Number(('+slider+')?.value)===4'),'reopened original slider');
  host.unmount(id);await until(()=>win.isDestroyed(),'PI closes on action disappearance');
  console.log('ELGATO_ORIGINAL_ELECTRON_PI_OK: actual original HTML and SDPI widget, persisted slider edit, independent action, original SDK key event, reopen and unmount');
 }finally{if(win&&!win.isDestroyed())win.destroy();if(parent&&!parent.isDestroyed())parent.destroy();await host.stop();}
}
app.whenReady().then(main).then(()=>app.exit(0),e=>{console.error(e);app.exit(1);});
