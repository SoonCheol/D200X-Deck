'use strict';
const {app,BrowserWindow}=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createWindowServices,dialogFilters}=require('./window-services.cjs'),{createSystemBridge}=require('./system-bridge.cjs');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'df-ii-window-'));
app.setPath('userData',path.join(temp,'electron'));
const root=path.join(temp,'example.ulanziPlugin');fs.mkdirSync(root);
fs.writeFileSync(path.join(root,'popup.html'),'<!doctype html><meta charset="utf-8"><p id="message"></p><script>document.getElementById("message").textContent=new URLSearchParams(location.search).get("text");</script>');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){const deadline=Date.now()+5000;while(Date.now()<deadline){if(await fn())return;await sleep(30);}throw Error('Window close timeout');}
async function main(){
 let selection={canceled:false,filePaths:[path.join(temp,'picked.txt')]},options;
 const service=createWindowServices({BrowserWindow,dialog:{showOpenDialog:async o=>{options=o;return selection;}},show:false});
 const bridge=createSystemBridge(service),plugin='com.test.sample.popup',execute=message=>bridge.execute({plugin,root,message});
 try{
  assert.deepEqual(dialogFilters('image(*.jpg *.png *.gif);;All (*.*)'),[{name:'image',extensions:['jpg','png','gif']},{name:'All',extensions:['*']}]);
  assert.deepEqual(await execute({cmd:'selectdialog',type:'file',filter:'file(*.txt *.json)'}),{path:selection.filePaths[0].replace(/\\/g,'/')});
  assert.deepEqual(options.properties,['openFile']);assert.deepEqual(options.filters,[{name:'file',extensions:['txt','json']}]);
  selection={canceled:true,filePaths:[]};assert.equal(await execute({cmd:'selectdialog',type:'folder'}),null);assert.deepEqual(options.properties,['openDirectory']);
  assert.equal(await execute({cmd:'openview',url:'popup.html',width:320,height:240,x:40,y:60,param:{text:'한글 & test'}}),true);
  const win=BrowserWindow.getAllWindows()[0];assert(win);assert.deepEqual(win.getSize(),[320,240]);
  assert.equal(await win.webContents.executeJavaScript('document.getElementById("message").textContent'),'한글 & test');
  assert.equal(await win.webContents.executeJavaScript('typeof require'),'undefined');
  await win.webContents.executeJavaScript('setTimeout(()=>window.close(),0)');await until(()=>win.isDestroyed());
  await execute({cmd:'openview',url:'popup.html'});assert.equal(BrowserWindow.getAllWindows().length,1);
  bridge.closePlugin(plugin);assert.equal(BrowserWindow.getAllWindows().length,0);
  await assert.rejects(execute({cmd:'openview',url:'../outside.html'}));await assert.rejects(execute({cmd:'selectdialog',type:'invalid'}));
  console.log('ULANZI_WINDOW_PHASE6B_OK: real isolated HTML window, query/size, self-close, plugin cleanup, picker callback contract');
 }finally{bridge.closePlugin(plugin);}
}
app.whenReady().then(main).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1);});
