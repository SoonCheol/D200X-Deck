'use strict';
const {app,BrowserWindow,Tray,Menu,ipcMain,screen,nativeImage,dialog}=require('electron');
const fs=require('node:fs'),path=require('node:path'),{execFile}=require('node:child_process');
const WebSocket=require('ws'),{createConnection}=require('./connection.cjs'),updater=require('./update.cjs');
app.setPath('userData',path.join(app.getPath('appData'),'DeckForge-II-Touch'));
app.setAppUserModelId('net.homedisk.deckforge.ii.touch');
const selfTest=process.argv.includes('--self-test');
// Keep the existing Touch AppUserModelID registration; never share the host's Run entry.
const startupRegistryName=selfTest?'DeckForge II Touch self-test '+require('node:crypto').randomUUID():'net.homedisk.deckforge.ii.touch';
const startupOptions=()=>({path:process.execPath,args:[],name:startupRegistryName});
const startupSupported=()=>process.platform==='win32'&&(app.isPackaged||selfTest);
if(selfTest)app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'deckforge-ii-touch-test-')));
let win=null,tray=null,trayMenu=null,connection=null,quitting=false,ready=false,shown=false,alwaysOnTop=false,launchAtLogin=false,lastFrame=null;
let updateTimer=null,updateAbort=null,updateBusy=false,updateInstalling=false,updateReady=null,updateLabel='업데이트 확인',updateNotified=null;
function updateMenuItems(){return [
 {label:updateLabel,enabled:!updateBusy&&!updateInstalling,click:()=>void checkUpdate(true)},
 ...(updateReady?[{label:'Touch '+updateReady.asset.version+' 설치 및 재시작',enabled:!updateBusy&&!updateInstalling,click:()=>void installUpdate()}]:[])
];}
function setUpdateLabel(label){updateLabel=label;updateTrayMenu();}
function updateMessage(message){if(!quitting)void dialog.showMessageBox({type:'info',title:'DeckForge II Touch 업데이트',message}).catch(()=>{});}
async function checkUpdate(manual=false){
 if(quitting||updateBusy||updateInstalling||selfTest||!app.isPackaged)return;
 updateBusy=true;const ctl=new AbortController();updateAbort=ctl;setUpdateLabel('업데이트 확인 중…');
 try{
  const asset=updater.select(await updater.list(ctl.signal),app.getVersion());if(quitting)return;
  if(!asset){updateReady=null;setUpdateLabel('업데이트 확인');if(manual)updateMessage('현재 Touch 버전이 최신입니다.');return;}
  if(!updateReady||updateReady.asset.version!==asset.version||!await updater.verify(updateReady.file,asset)){
   updateReady=null;let last=-10;
   const file=await updater.download(asset,path.join(app.getPath('userData'),'updates'),{signal:ctl.signal,onProgress:p=>{if(!quitting&&(p===100||p-last>=10)){last=p;setUpdateLabel('업데이트 다운로드 '+p+'%');}}});
   if(quitting)return;updateReady={asset,file};
  }
  if(quitting)return;
  setUpdateLabel('업데이트 확인');
  if(manual)updateMessage('Touch '+asset.version+' 다운로드 및 검증 완료. 트레이 메뉴에서 설치 및 재시작을 선택하세요.');
  else if(updateNotified!==asset.version&&tray&&!tray.isDestroyed()){updateNotified=asset.version;try{tray.displayBalloon({title:'DeckForge II Touch 업데이트',content:asset.version+' 설치 준비 완료. 트레이 메뉴에서 설치 및 재시작을 선택하세요.'});}catch{}}
 }catch(error){if(!quitting){setUpdateLabel('업데이트 다시 확인');if(manual)updateMessage('업데이트 실패: '+String(error.message||error));}}
 finally{updateBusy=false;if(updateAbort===ctl)updateAbort=null;updateTrayMenu();}
}
async function installUpdate(){
 if(quitting||updateBusy||updateInstalling||!updateReady)return;
 const candidate=updateReady;updateInstalling=true;updateTrayMenu();
 try{
  const choice=await dialog.showMessageBox({type:'question',title:'DeckForge II Touch 업데이트',message:'Touch '+candidate.asset.version+'로 업데이트하시겠습니까?',detail:'Touch만 종료되고 설치 후 다시 실행됩니다. DeckForge II 본체는 계속 실행됩니다.',buttons:['설치 및 재시작','나중에'],defaultId:1,cancelId:1,noLink:true});
  if(choice.response!==0||quitting)return;
  await updater.launch(candidate.file,candidate.asset);quit();
 }catch(error){updateMessage('설치 실패: '+String(error.message||error));}
 finally{updateInstalling=false;updateTrayMenu();}
}
function startUpdates(){if(selfTest||!app.isPackaged)return;void checkUpdate();updateTimer=setInterval(()=>void checkUpdate(),6*60*60*1000);updateTimer.unref?.();}
const positionFile=()=>path.join(app.getPath('userData'),'position.json');
const preferenceFile=()=>path.join(app.getPath('userData'),'window.json');
function readPreference(){try{alwaysOnTop=JSON.parse(fs.readFileSync(preferenceFile(),'utf8')).alwaysOnTop===true;}catch{alwaysOnTop=false;}}
const startupFile=()=>path.join(app.getPath('userData'),'startup.json');
function readLoginEntry(){
 if(!startupSupported())return null;
 const options=startupOptions();
 // Read the real matching HKCU Run item, including Windows StartupApproved.
 const result=app.getLoginItemSettings({path:options.path,args:options.args});
 return (result.launchItems||[]).find(x=>x.scope==='user'&&x.name.toLowerCase()===options.name.toLowerCase())||null;
}
function readLaunchAtLogin(){
 try{launchAtLogin=readLoginEntry()?.enabled===true;}catch{launchAtLogin=false;}
}
function rememberStartup(){
 fs.mkdirSync(app.getPath('userData'),{recursive:true});
 fs.writeFileSync(startupFile(),JSON.stringify({initialized:true}));
}
function writeLaunchAtLogin(value){
 app.setLoginItemSettings({...startupOptions(),openAtLogin:value===true,enabled:true});
 const entry=readLoginEntry();
 if(value?entry?.enabled!==true:entry!==null)throw Error('Windows 시작 프로그램 등록 상태를 확인하지 못했습니다.');
 launchAtLogin=entry?.enabled===true;
 rememberStartup();
}
function initializeLaunchAtLogin(){
 if(!startupSupported())return;
 // Default ON once, including upgrade from an unregistered older Touch.
 // Keep existing Windows-disabled entries and never undo a later user opt-out.
 const entry=readLoginEntry();
 launchAtLogin=entry?.enabled===true;
 if(fs.existsSync(startupFile()))return;
 if(entry)rememberStartup();else writeLaunchAtLogin(true);
}
function setLaunchAtLogin(value){
 if(quitting||!startupSupported())return;
 try{writeLaunchAtLogin(value);}
 catch(error){
  readLaunchAtLogin();
  updateMessage('Windows 시작 프로그램 설정 실패: '+String(error.message||error));
 }
 updateTrayMenu();
}
function setAlwaysOnTop(value){
 if(quitting||!win||win.isDestroyed())return;
 alwaysOnTop=value===true;win.setAlwaysOnTop(alwaysOnTop);
 try{fs.mkdirSync(app.getPath('userData'),{recursive:true});fs.writeFileSync(preferenceFile(),JSON.stringify({alwaysOnTop}));}catch(e){console.error('Touch preference:',e.message);}
 updateTrayMenu();notify('touch:pin',alwaysOnTop);
}
function updateTrayMenu(){
 if(quitting||!tray||tray.isDestroyed())return;
 trayMenu=Menu.buildFromTemplate([{label:'Touch 열기',click:show},{label:'Touch 최소화',click:minimize},{type:'separator'},{label:'항상 위',type:'checkbox',checked:alwaysOnTop,click:item=>setAlwaysOnTop(item.checked)},{label:'Windows 시작 시 실행',type:'checkbox',checked:launchAtLogin,enabled:startupSupported(),click:item=>setLaunchAtLogin(item.checked)},{type:'separator'},...updateMenuItems(),{type:'separator'},{label:'Touch 종료',click:quit}]);
 tray.setContextMenu(trayMenu);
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
 const {edge,gap}=v.metrics,w=Math.ceil(5*edge+4*gap+20),h=Math.ceil(3*edge+2*gap+112),[a,b]=win.getContentSize();
 if(!win.isMinimized()&&!win.isMaximized()&&(a!==w||b!==h)){
  const {x,y}=win.getBounds(),area=screen.getDisplayMatching(win.getBounds()).workArea;
  win.setBounds({width:w,height:h,x:Math.round(Math.max(area.x,Math.min(area.x+area.width-w,x))),y:Math.round(Math.max(area.y,Math.min(area.y+area.height-h,y)))});
 }
 notify('touch:frame',v);
}
async function windowStyle(mode){
 const helper=app.isPackaged?path.join(process.resourcesPath,'touch-window-style.exe'):path.join(__dirname,'build','touch-window-style.exe');
 const hwnd=win.getNativeWindowHandle().readBigUInt64LE().toString(16);
 await new Promise((resolve,reject)=>{
  execFile(helper,[mode,hwnd,String(process.pid)],{windowsHide:true,encoding:'utf8',timeout:10000},(error,stdout,stderr)=>{
   if(error||!stdout?.includes('TOUCH_WINDOW_STYLE_OK'))reject(Error('Touch window style: '+(error?.message||stderr||stdout)));
   else resolve();
  });
 });
}
function publishMaximized(){if(win&&!win.isDestroyed())notify('touch:maximized',win.isMaximized());}
function toggleMaximize(){
 if(quitting||!win||win.isDestroyed()||win.isMinimized())return;
 if(win.isMaximized())win.unmaximize();else win.maximize();
 publishMaximized();
}
function resume(){
 if(quitting||!win||win.isDestroyed()||!ready)return;
 shown=true;connection?.start();
 if(lastFrame)frame(lastFrame);
 notify('touch:pin',alwaysOnTop);publishMaximized();
}
function show(){
 if(quitting||!win||win.isDestroyed()||!ready)return;
 if(win.isMinimized())win.restore();
 if(!win.isVisible())win.showInactive();
 // Raise the window even on first show, without stealing input focus.
 win.moveTop();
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
  const width=464,height=374;
  win=new BrowserWindow({...initialPosition(width,height),width,height,useContentSize:true,title:'DeckForge II Touch '+app.getVersion()+' Beta',icon,frame:false,focusable:true,alwaysOnTop,skipTaskbar:false,minimizable:true,resizable:true,maximizable:true,fullscreenable:false,show:false,backgroundColor:'#25252d',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  // Windows exposes the nonactivating window on the taskbar via APPWINDOW.
  await windowStyle('apply');
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',event=>event.preventDefault());
  win.on('close',()=>{savePosition();if(!quitting)stopConnection();});
  win.on('minimize',onMinimized);
  win.on('restore',resume);
  win.on('maximize',publishMaximized);
  win.on('unmaximize',()=>{publishMaximized();if(lastFrame)frame(lastFrame);});
  win.on('closed',()=>{win=null;if(!quitting)quit();});
  win.webContents.on('render-process-gone',()=>quit());
  const valid=e=>win&&!win.isDestroyed()&&e.sender===win.webContents;
  ipcMain.on('touch:command',(e,v)=>{if(!valid(e))return;if(v?.type==='minimize'){minimize();return;}if(v?.type==='close'){quit();return;}if(v?.type==='toggle-pin'){setAlwaysOnTop(!alwaysOnTop);return;}if(v?.type==='toggle-maximize'){toggleMaximize();return;}if(shown&&!win.isMinimized())connection?.send(v);});
  await win.loadFile(path.join(__dirname,'index.html'));ready=true;notify('touch:pin',alwaysOnTop);notify('touch:version',app.getVersion()+' Beta');publishMaximized();
  // Show before tray creation, startup registration or host discovery.
  show();
  if(!selfTest){try{initializeLaunchAtLogin();}catch(error){readLaunchAtLogin();console.error('Touch startup:',error.message);}}
  tray=new Tray(trayIcon);tray.setToolTip('DeckForge II Touch '+app.getVersion()+' Beta');tray.on('click',show);updateTrayMenu();
  if(selfTest){
   const assert=require('node:assert/strict');
   assert.equal(await win.webContents.executeJavaScript("document.querySelectorAll('#touch-grid > button').length"),14);
   assert.equal(await win.webContents.executeJavaScript("Array.from(document.querySelectorAll('#touch-grid > button')).every(b=>b.disabled)"),true);
   assert.equal(await win.webContents.executeJavaScript("document.getElementById('page').textContent"),'– / –');
   assert.equal(win.isResizable(),true);assert.equal(win.isMaximizable(),true);
   const chrome=await win.webContents.executeJavaScript(`(()=>{const head=document.querySelector('#titlebar'),foot=document.querySelector('#touch-controls'),grid=document.querySelector('#touch-grid'),key=grid.firstElementChild,r=e=>e.getBoundingClientRect();return {controlOrder:[...head.querySelectorAll('#window-controls button')].map(b=>b.id),pinInTitle:head.contains(document.querySelector('#pin')),navInFooter:foot.contains(document.querySelector('#prev'))&&foot.contains(document.querySelector('#next'))&&foot.contains(document.querySelector('#home')),navOrder:[...foot.children].map(b=>b.id),titleAbove:r(head).bottom<=r(grid).top,footerBelow:r(foot).top>=r(grid).bottom,footerFits:r(foot).bottom<=innerHeight,edge:r(key).width,color:getComputedStyle(key).backgroundColor,navCentered:Math.abs((r(document.querySelector('#home')).left+r(document.querySelector('#next')).right)/2-innerWidth/2)<2,drag:getComputedStyle(head).getPropertyValue('-webkit-app-region'),frameWidth:getComputedStyle(document.body,'::after').borderTopWidth,frameColor:getComputedStyle(document.body,'::after').borderTopColor,framePointer:getComputedStyle(document.body,'::after').pointerEvents};})()`);
   assert.deepEqual(chrome.controlOrder,['pin','minimize','maximize','close']);
   assert.equal(chrome.pinInTitle,true);assert.equal(chrome.navInFooter,true);assert.deepEqual(chrome.navOrder,['home','prev','page','next']);assert.equal(chrome.titleAbove,true);assert.equal(chrome.footerBelow,true);assert.equal(chrome.footerFits,true);assert.equal(chrome.edge,80);assert.equal(chrome.color,'rgb(72, 72, 81)');assert.equal(chrome.navCentered,true);assert.equal(chrome.drag,'drag');assert.equal(chrome.frameWidth,'3px');assert.equal(chrome.frameColor,'rgb(119, 101, 135)');assert.equal(chrome.framePointer,'none');
   console.log('TOUCH_CHROME_LAYOUT_OK: draggable title, original key size, light gray base, centered footer');
   assert.equal(win.isAlwaysOnTop(),false);
   const startupItem=trayMenu.items.find(item=>item.label==='Windows 시작 시 실행');
   assert(startupItem&&startupItem.type==='checkbox','Windows startup toggle missing from tray menu');
   assert(win.isVisible()&&!win.isMinimized()&&shown&&!connection,'Touch must be shown before host discovery');
   console.log('TOUCH_INITIAL_WINDOW_OK: visible before host connection');
   try{
    initializeLaunchAtLogin();assert.equal(readLoginEntry()?.enabled,true);
    app.setLoginItemSettings({...startupOptions(),openAtLogin:true,enabled:false});
    initializeLaunchAtLogin();assert.equal(launchAtLogin,false,'Respect Windows disabled startup');
    writeLaunchAtLogin(true);assert.equal(readLoginEntry()?.enabled,true);
    writeLaunchAtLogin(false);assert.equal(readLoginEntry(),null);
    initializeLaunchAtLogin();assert.equal(readLoginEntry(),null,'Do not undo opt-out');
   }finally{app.setLoginItemSettings({...startupOptions(),openAtLogin:false});}
   console.log('TOUCH_STARTUP_MENU_OK: default registration, Windows disable, explicit toggle and opt-out persistence');
   const until=async predicate=>{for(let i=0;i<60;i++){if(await predicate())return;await new Promise(r=>setTimeout(r,50));}throw Error('Touch window test timeout');};
   const pinState=()=>win.webContents.executeJavaScript("document.getElementById('pin').getAttribute('aria-pressed')");
   await until(async()=>await pinState()==='false');
   await win.webContents.executeJavaScript("document.getElementById('pin').click()");
   await until(()=>win.isAlwaysOnTop());
   await until(async()=>await pinState()==='true');
   assert.equal(JSON.parse(fs.readFileSync(preferenceFile(),'utf8')).alwaysOnTop,true);
   setAlwaysOnTop(false);await until(async()=>await pinState()==='false');assert.equal(win.isAlwaysOnTop(),false);
   show();await windowStyle('check');
   const normal=win.getContentSize();
   const homeCommands=[];connection={send(v){homeCommands.push(v);},start(){},stop(){}};
   const homeDisabled=()=>win.webContents.executeJavaScript("document.getElementById('home').disabled");
   assert.equal(await homeDisabled(),true);
   const homeFrame={token:'p-1',page:1,count:2,locked:false,keys:[],metrics:{edge:80,gap:11,radius:12,border:3}};
   frame({...homeFrame,canHome:true});await until(async()=>!await homeDisabled());
   await win.webContents.executeJavaScript("document.getElementById('home').click()");
   await until(()=>homeCommands.some(v=>v.type==='home'));
   assert.deepEqual(homeCommands.filter(v=>v.type==='home'),[{type:'home',token:'p-1'}]);
   frame({...homeFrame,canHome:true,locked:true});await until(homeDisabled);
   frame({...homeFrame,canHome:false,token:'p-2'});await until(homeDisabled);
   frame(homeFrame);await until(async()=>await homeDisabled()&&await win.webContents.executeJavaScript("document.getElementById('home').title.includes('0.3.192')"));connection=null;
   console.log('TOUCH_HOME_OK: root page navigation command, locked/legacy host disabled');
   const maxState=()=>win.webContents.executeJavaScript("document.getElementById('maximize').getAttribute('aria-pressed')");
   const toggle=()=>win.webContents.executeJavaScript("document.getElementById('maximize').click()");
   await until(async()=>await maxState()==='false');
   await toggle();await until(()=>win.isMaximized());await until(async()=>await maxState()==='true');
   await windowStyle('check');
   frame({token:'window-ci',page:1,count:1,locked:false,keys:[],metrics:{edge:80,gap:11,radius:12,border:3}});
   assert(win.isMaximized(),'host frame must not restore maximized window');
   const fit=await win.webContents.executeJavaScript(`(()=>{const r=e=>e.getBoundingClientRect(),g=r(document.querySelector('#touch-grid')),h=r(document.querySelector('#titlebar')),f=r(document.querySelector('#touch-controls'));return {fits:g.left>=0&&g.right<=innerWidth+1&&g.top>=h.bottom&&g.bottom<=f.top+1&&f.bottom<=innerHeight,edge:r(document.querySelector('.deck-key')).width,restore:getComputedStyle(document.querySelector('.restore-icon')).display!=='none'};})()`);
   assert(fit.fits&&fit.edge>=80&&fit.restore,JSON.stringify(fit));
   await toggle();await until(()=>!win.isMaximized());await until(async()=>await maxState()==='false');
   await until(()=>JSON.stringify(win.getContentSize())===JSON.stringify(normal));await windowStyle('check');
   console.log('TOUCH_MAXIMIZE_OK: native maximize/restore, frame preservation, fitted grid and synchronized icon');
   minimize();await until(()=>win.isMinimized());
   show();await until(()=>!win.isMinimized()&&win.isVisible());
   await windowStyle('check');
   console.log('TOUCH_TASKBAR_WINDOW_OK: APPWINDOW and NOACTIVATE, minimize/restore, synchronized pin');
   let stops=0;
   connection={stop(){stops++;connected(false);}};
   // Reproduce the reported order: shutdown destroys tray before window close.
   app.once('will-quit',()=>{assert.equal(stops,1);assert.equal(tray,null);connected(false);console.log('TOUCH_TRAY_SHUTDOWN_OK: actual quit, single stop, late status harmless');console.log('TOUCH_PACKAGED_FRONTEND_OK: 14 keys, disconnected disabled, frameless window, isolated userData, always-on-top');});
   quit();return;
  }
  const discovery=path.join(app.getPath('appData'),'DeckForge-II-Icon-Lab','frontend-v1.json');
  connection=createConnection({WebSocket,discovery,onFrame:frame,onStatus:connected});resume();startUpdates();
 }).catch(e=>{console.error(e);app.exit(1);});
 app.on('before-quit',()=>{quitting=true;shown=false;ready=false;clearInterval(updateTimer);updateAbort?.abort();stopConnection();savePosition();const current=tray;tray=null;if(current&&!current.isDestroyed())current.destroy();});
 app.on('window-all-closed',()=>app.quit());
}
