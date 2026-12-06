'use strict';
const {app,BrowserWindow,Tray,Menu,ipcMain,screen,nativeImage}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const WebSocket=require('ws'),{createConnection}=require('./connection.cjs');
app.setPath('userData',path.join(app.getPath('appData'),'DeckForge-II-Touch'));
app.setAppUserModelId('net.homedisk.deckforge.ii.touch');
const selfTest=process.argv.includes('--self-test');
if(selfTest)app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'deckforge-ii-touch-test-')));
let win=null,tray=null,connection=null,quitting=false,ready=false,shown=false;
const positionFile=()=>path.join(app.getPath('userData'),'position.json');
function initialPosition(width,height){
 let p;try{p=JSON.parse(fs.readFileSync(positionFile(),'utf8'));}catch{}
 const valid=Number.isFinite(p?.x)&&Number.isFinite(p?.y);
 const area=screen.getDisplayNearestPoint(valid?{x:Math.round(p.x+width/2),y:Math.round(p.y+height/2)}:screen.getCursorScreenPoint()).workArea;
 return {x:Math.round(Math.max(area.x,Math.min(area.x+area.width-width,valid?p.x:area.x+(area.width-width)/2))),y:Math.round(Math.max(area.y,Math.min(area.y+area.height-height,valid?p.y:area.y+(area.height-height)/2)))};
}
function savePosition(){if(!win||win.isDestroyed()||selfTest)return;try{const {x,y}=win.getNormalBounds();fs.mkdirSync(app.getPath('userData'),{recursive:true});fs.writeFileSync(positionFile(),JSON.stringify({x,y}));}catch{}}
function notify(channel,value){if(ready&&win&&!win.isDestroyed())win.webContents.send(channel,value);}
function connected(value){
 tray?.setToolTip('DeckForge II Touch '+app.getVersion()+' Beta · '+(value?'연결됨':'본체 연결 대기'));
 notify('touch:status',value);
}
function frame(v){
 if(!win||win.isDestroyed())return;
 const {edge,gap}=v.metrics,w=Math.ceil(5*edge+4*gap+20),h=Math.ceil(3*edge+2*gap+74),[a,b]=win.getContentSize();
 if(a!==w||b!==h){
  const {x,y}=win.getBounds(),area=screen.getDisplayMatching(win.getBounds()).workArea;
  win.setBounds({width:w,height:h,x:Math.round(Math.max(area.x,Math.min(area.x+area.width-w,x))),y:Math.round(Math.max(area.y,Math.min(area.y+area.height-h,y)))});
 }
 notify('touch:frame',v);
}
function show(){
 if(!win||win.isDestroyed()||!ready)return;
 if(win.isMinimized())win.restore();
 win.showInactive();shown=true;connection?.start();
}
function hide(){
 if(!win||win.isDestroyed())return;
 savePosition();connection?.stop();shown=false;win.hide();
}
function quit(){quitting=true;app.quit();}
if(!selfTest&&!app.requestSingleInstanceLock()){app.quit();}
else{
 app.on('second-instance',show);
 app.whenReady().then(async()=>{
  const icon=nativeImage.createFromPath(path.join(__dirname,'app.png')),trayIcon=nativeImage.createFromPath(path.join(__dirname,'tray.png'));
  if(icon.isEmpty()||trayIcon.isEmpty())throw Error('Touch icon missing');
  const width=464,height=336;
  win=new BrowserWindow({...initialPosition(width,height),width,height,useContentSize:true,title:'DeckForge II Touch '+app.getVersion()+' Beta',icon,frame:false,focusable:false,skipTaskbar:true,resizable:false,maximizable:false,fullscreenable:false,show:false,backgroundColor:'#292929',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',event=>event.preventDefault());
  win.on('close',()=>{savePosition();connection?.stop();});
  win.on('minimize',event=>{event.preventDefault();hide();});
  win.on('closed',()=>{win=null;if(!quitting)quit();});
  win.webContents.on('render-process-gone',()=>quit());
  const valid=e=>win&&!win.isDestroyed()&&e.sender===win.webContents;
  ipcMain.on('touch:command',(e,v)=>{if(!valid(e))return;if(v?.type==='minimize'){hide();return;}if(v?.type==='close'){quit();return;}if(shown)connection?.send(v);});
  await win.loadFile(path.join(__dirname,'index.html'));ready=true;
  if(selfTest){
   const assert=require('node:assert/strict');
   assert.equal(await win.webContents.executeJavaScript("document.querySelectorAll('#touch-grid > button').length"),14);
   assert.equal(await win.webContents.executeJavaScript("Array.from(document.querySelectorAll('#touch-grid > button')).every(b=>b.disabled)"),true);
   assert.equal(await win.webContents.executeJavaScript("document.getElementById('page').textContent"),'– / –');
   assert.equal(win.isResizable(),false);
   console.log('TOUCH_PACKAGED_FRONTEND_OK: 14 keys, disconnected disabled, frameless window, isolated userData');
   quitting=true;app.exit(0);return;
  }
  tray=new Tray(trayIcon);tray.setToolTip('DeckForge II Touch '+app.getVersion()+' Beta');tray.on('click',show);
  tray.setContextMenu(Menu.buildFromTemplate([{label:'Touch 열기',click:show},{label:'Touch 최소화',click:hide},{type:'separator'},{label:'Touch 종료',click:quit}]));
  const discovery=path.join(app.getPath('appData'),'DeckForge-II-Icon-Lab','frontend-v1.json');
  connection=createConnection({WebSocket,discovery,onFrame:frame,onStatus:connected});show();
 }).catch(e=>{console.error(e);app.exit(1);});
 app.on('before-quit',()=>{quitting=true;connection?.stop();savePosition();if(tray&&!tray.isDestroyed())tray.destroy();});
 app.on('window-all-closed',()=>app.quit());
}
