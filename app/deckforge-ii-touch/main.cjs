'use strict';
const {app,BrowserWindow,Tray,Menu,ipcMain,screen,nativeImage}=require('electron');
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const WebSocket=require('ws'),{createConnection}=require('./connection.cjs');
app.setPath('userData',path.join(app.getPath('appData'),'DeckForge-II-Touch'));
app.setAppUserModelId('net.homedisk.deckforge.ii.touch');
const selfTest=process.argv.includes('--self-test');
if(selfTest)app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'deckforge-ii-touch-test-')));
let win=null,tray=null,connection=null,quitting=false,ready=false,shown=false,alwaysOnTop=false,lastFrame=null;
const positionFile=()=>path.join(app.getPath('userData'),'position.json');
const preferenceFile=()=>path.join(app.getPath('userData'),'window.json');
function readPreference(){try{alwaysOnTop=JSON.parse(fs.readFileSync(preferenceFile(),'utf8')).alwaysOnTop===true;}catch{alwaysOnTop=false;}}
function setAlwaysOnTop(value){
 if(quitting||!win||win.isDestroyed())return;
 alwaysOnTop=value===true;win.setAlwaysOnTop(alwaysOnTop);
 try{fs.mkdirSync(app.getPath('userData'),{recursive:true});fs.writeFileSync(preferenceFile(),JSON.stringify({alwaysOnTop}));}catch(e){console.error('Touch preference:',e.message);}
 updateTrayMenu();notify('touch:pin',alwaysOnTop);
}
function updateTrayMenu(){
 if(quitting||!tray||tray.isDestroyed())return;
 tray.setContextMenu(Menu.buildFromTemplate([{label:'Touch 열기',click:show},{label:'Touch 최소화',click:minimize},{type:'separator'},{label:'항상 위',type:'checkbox',checked:alwaysOnTop,click:item=>setAlwaysOnTop(item.checked)},{type:'separator'},{label:'Touch 종료',click:quit}]));
}
function stopConnection(){const current=connection;connection=null;current?.stop();}

function initialPosition(width,height){
 let p;try{p=JSON.parse(fs.readFileSync(positionFile(),'utf8'));}catch{}
 const valid=Number.isFinite(p?.x)&&Number.isFinite(p?.y);
 const area=screen.getDisplayNearestPoint(valid?{x:Math.round(p.x+width/2),y:Math.round(p.y+height/2)}:screen.getCursorScreenPoint()).workArea;
 return {x:Math.round(Math.max(area.x,Math.min(area.x+area.width-width,valid?p.x:area.x+(area.width-width)/2))),y:Math.round(Math.max(area.y,Math.min(area.y+area.height-height,valid?p.y:area.y+(area.height-height)/2)))};
}
function savePosition(){if(!win||win.isDestroyed()||selfTest)return;try{const {x,y}=win.getNormalBounds();fs.mkdirSync(app.getPath('userData'),{recursive:true});fs.writeFileSync(positionFile(),JSON.stringify({x,y}));}catch{}}
function notify(channel,value){if(!quitting&&ready&&win&&!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send(channel,value);}
function connected(value){
 if(quitting)return;
 if(tray&&!tray.isDestroyed())tray.setToolTip('DeckForge II Touch '+app.getVersion()+' Beta · '+(value?'연결됨':'본체 연결 대기'));
 notify('touch:status',value);
}
function frame(v){
 if(quitting||!win||win.isDestroyed())return;
 lastFrame=v;
 const {edge,gap}=v.metrics,w=Math.ceil(5*edge+4*gap+20),h=Math.ceil(3*edge+2*gap+74),[a,b]=win.getContentSize();
 if(!win.isMinimized()&&(a!==w||b!==h)){
  const {x,y}=win.getBounds(),area=screen.getDisplayMatching(win.getBounds()).workArea;
  win.setBounds({width:w,height:h,x:Math.round(Math.max(area.x,Math.min(area.x+area.width-w,x))),y:Math.round(Math.max(area.y,Math.min(area.y+area.height-h,y)))});
 }
 notify('touch:frame',v);
}
function windowStyle(mode){
 const helper=app.isPackaged?path.join(process.resourcesPath,'touch-window-style.exe'):path.join(__dirname,'build','touch-window-style.exe');
 const hwnd=win.getNativeWindowHandle().readBigUInt64LE().toString(16);
 const result=spawnSync(helper,[mode,hwnd,String(process.pid)],{windowsHide:true,encoding:'utf8',timeout:5000});
 if(result.error||result.status!==0||!result.stdout?.includes('TOUCH_WINDOW_STYLE_OK'))throw Error('Touch window style: '+(result.error?.message||result.stderr||result.status));
}
function resume(){
 if(quitting||!win||win.isDestroyed()||!ready)return;
 shown=true;connection?.start();
 if(lastFrame)frame(lastFrame);
 notify('touch:pin',alwaysOnTop);
}
function show(){
 if(quitting||!win||win.isDestroyed()||!ready)return;
 if(win.isMinimized())win.restore();
 if(!win.isVisible())win.showInactive();
 else win.moveTop();
 resume();
}
function minimize(){
 if(quitting||!win||win.isDestroyed()||win.isMinimized())return;
 savePosition();win.minimize();
}
function onMinimized(){
 if(quitting)return;
 shown=false;connection?.send({type:'cancel-all'});
}
function quit(){if(quitting)return;quitting=true;app.quit();}
if(!selfTest&&!app.requestSingleInstanceLock()){app.quit();}
else{
 app.on('second-instance',show);
 app.whenReady().then(async()=>{
  const icon=nativeImage.createFromPath(path.join(__dirname,'app.png')),trayIcon=nativeImage.createFromPath(path.join(__dirname,'tray.png'));
  if(icon.isEmpty()||trayIcon.isEmpty())throw Error('Touch icon missing');
  readPreference();
  const width=464,height=336;
  win=new BrowserWindow({...initialPosition(width,height),width,height,useContentSize:true,title:'DeckForge II Touch '+app.getVersion()+' Beta',icon,frame:false,focusable:true,alwaysOnTop,skipTaskbar:false,minimizable:true,resizable:false,maximizable:false,fullscreenable:false,show:false,backgroundColor:'#191922',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  // Windows exposes the nonactivating window on the taskbar via APPWINDOW.
  windowStyle('apply');
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',event=>event.preventDefault());
  win.on('close',()=>{savePosition();if(!quitting)stopConnection();});
  win.on('minimize',onMinimized);
  win.on('restore',resume);
  win.on('closed',()=>{win=null;if(!quitting)quit();});
  win.webContents.on('render-process-gone',()=>quit());
  const valid=e=>win&&!win.isDestroyed()&&e.sender===win.webContents;
  ipcMain.on('touch:command',(e,v)=>{if(!valid(e))return;if(v?.type==='minimize'){minimize();return;}if(v?.type==='close'){quit();return;}if(v?.type==='toggle-pin'){setAlwaysOnTop(!alwaysOnTop);return;}if(shown&&!win.isMinimized())connection?.send(v);});
  await win.loadFile(path.join(__dirname,'index.html'));ready=true;notify('touch:pin',alwaysOnTop);
  tray=new Tray(trayIcon);tray.setToolTip('DeckForge II Touch '+app.getVersion()+' Beta');tray.on('click',show);updateTrayMenu();
  if(selfTest){
   const assert=require('node:assert/strict');
   assert.equal(await win.webContents.executeJavaScript("document.querySelectorAll('#touch-grid > button').length"),14);
   assert.equal(await win.webContents.executeJavaScript("Array.from(document.querySelectorAll('#touch-grid > button')).every(b=>b.disabled)"),true);
   assert.equal(await win.webContents.executeJavaScript("document.getElementById('page').textContent"),'– / –');
   assert.equal(win.isResizable(),false);
   assert.equal(win.isAlwaysOnTop(),false);
   const until=async predicate=>{for(let i=0;i<60;i++){if(await predicate())return;await new Promise(r=>setTimeout(r,50));}throw Error('Touch window test timeout');};
   const pinState=()=>win.webContents.executeJavaScript("document.getElementById('pin').getAttribute('aria-pressed')");
   await until(async()=>await pinState()==='false');
   await win.webContents.executeJavaScript("document.getElementById('pin').click()");
   await until(()=>win.isAlwaysOnTop());
   await until(async()=>await pinState()==='true');
   assert.equal(JSON.parse(fs.readFileSync(preferenceFile(),'utf8')).alwaysOnTop,true);
   setAlwaysOnTop(false);await until(async()=>await pinState()==='false');assert.equal(win.isAlwaysOnTop(),false);
   show();windowStyle('check');
   minimize();await until(()=>win.isMinimized());
   show();await until(()=>!win.isMinimized()&&win.isVisible());
   windowStyle('check');
   console.log('TOUCH_TASKBAR_WINDOW_OK: APPWINDOW and NOACTIVATE, minimize/restore, synchronized pin');
   let stops=0;
   connection={stop(){stops++;connected(false);}};
   // Reproduce the reported order: shutdown destroys tray before window close.
   app.once('will-quit',()=>{assert.equal(stops,1);assert.equal(tray,null);connected(false);console.log('TOUCH_TRAY_SHUTDOWN_OK: actual quit, single stop, late status harmless');console.log('TOUCH_PACKAGED_FRONTEND_OK: 14 keys, disconnected disabled, frameless window, isolated userData, always-on-top');});
   quit();return;
  }
  const discovery=path.join(app.getPath('appData'),'DeckForge-II-Icon-Lab','frontend-v1.json');
  connection=createConnection({WebSocket,discovery,onFrame:frame,onStatus:connected});show();
 }).catch(e=>{console.error(e);app.exit(1);});
 app.on('before-quit',()=>{quitting=true;shown=false;ready=false;stopConnection();savePosition();const current=tray;tray=null;if(current&&!current.isDestroyed())current.destroy();});
 app.on('window-all-closed',()=>app.quit());
}
