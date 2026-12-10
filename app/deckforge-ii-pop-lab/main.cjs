'use strict';
const {app,BrowserWindow,screen,ipcMain}=require('electron');
const path=require('node:path'),assert=require('node:assert/strict'),{popupBounds}=require('./geometry.cjs');
const testing=process.argv.includes('--self-test');
const choices=['선','원','사각형','돌출','필렛','모따기','이동','측정'];
let popup=null,settled=false,result=null;
function authorized(e){return popup&&!popup.isDestroyed()&&e.sender===popup.webContents&&e.senderFrame===popup.webContents.mainFrame;}
function finish(index){
 if(settled)return false;
 settled=true;result=index;
 console.log(index===null?'POP_CANCEL':'POP_SELECT '+index+' '+choices[index]);
 if(!testing)popup?.close();
 return true;
}
ipcMain.handle('pop-lab:choose',(e,index)=>{
 if(!authorized(e)||!Number.isInteger(index)||index<0||index>=choices.length)return false;
 return finish(index);
});
ipcMain.handle('pop-lab:close',e=>authorized(e)&&finish(null));
async function open(){
 const point=screen.getCursorScreenPoint(),display=screen.getDisplayNearestPoint(point),bounds=popupBounds(point,display.workArea);
 popup=new BrowserWindow({...bounds,show:false,frame:false,transparent:true,resizable:false,movable:true,skipTaskbar:true,alwaysOnTop:true,focusable:false,hasShadow:false,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,devTools:false}});
 popup.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 popup.webContents.on('will-navigate',e=>e.preventDefault());
 popup.on('closed',()=>{popup=null;if(!testing)app.quit();});
 await popup.loadFile(path.join(__dirname,'index.html'),{query:{version:app.getVersion()}});
 popup.showInactive();
}
async function verify(){
 assert(popup.isVisible());
 assert.equal(popup.isFocusable(),false);
 assert.equal(popup.isMovable(),true);
 const wc=popup.webContents;
 assert.equal(app.getVersion(),require('./package.json').version);
 assert.equal(await wc.executeJavaScript("document.getElementById('version').textContent"),'v'+app.getVersion());
 const layout=await wc.executeJavaScript("(()=>{const b=[...document.querySelectorAll('[data-slot]')];return {count:b.length,distinct:new Set(b.map(x=>x.dataset.slot)).size,fit:b.every(x=>{const r=x.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;})}})()");
 assert.deepEqual(layout,{count:8,distinct:8,fit:true});
 const regions=await wc.executeJavaScript("(()=>{const region=e=>getComputedStyle(e).getPropertyValue('-webkit-app-region').trim();return {wheel:region(document.querySelector('.wheel')),buttons:[...document.querySelectorAll('button')].map(region)}})()");
 assert.equal(regions.wheel,'drag');assert.equal(regions.buttons.length,9);assert(regions.buttons.every(v=>v==='no-drag'));
 assert.equal(await wc.executeJavaScript('window.popLab.choose(99)'),false);
 const selectionAudit=await wc.executeJavaScript("(()=>{const hub=document.getElementById('close'),read=()=>[...document.querySelectorAll('.slot.selected')].map(b=>Number(b.dataset.slot)),wheel=d=>hub.dispatchEvent(new WheelEvent('wheel',{deltaY:d,bubbles:true,cancelable:true})),out=[read()];wheel(-120);out.push(read());wheel(120);out.push(read());document.querySelector('[data-slot=\\\"3\\\"]').dispatchEvent(new PointerEvent('pointerenter'));out.push(read());wheel(-120);out.push(read());return out})()");
 assert.deepEqual(selectionAudit,[[0],[7],[0],[3],[2]]);
 await wc.executeJavaScript("document.getElementById('close').dispatchEvent(new MouseEvent('auxclick',{button:1,bubbles:true,cancelable:true}));true");
 for(let i=0;i<100&&!settled;i++)await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(result,2);
 assert.equal(await wc.executeJavaScript('window.popLab.choose(3)'),false);
 settled=false;result=undefined;
 assert.equal(await wc.executeJavaScript('window.popLab.close()'),true);
 assert.equal(result,null);
 console.log('POP_LAB_SELF_TEST_OK');app.exit(0);
}
if(!app.requestSingleInstanceLock()){app.quit();}
else{
 app.on('second-instance',()=>{if(popup&&!popup.isDestroyed())popup.showInactive();});
 app.whenReady().then(async()=>{await open();if(testing)await verify();}).catch(error=>{console.error(error);app.exit(1);});
 if(testing)setTimeout(()=>{console.error('POP self-test timeout');app.exit(1);},20000).unref();
}
