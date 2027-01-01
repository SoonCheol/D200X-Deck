'use strict';
const {app,BrowserWindow,ipcMain,dialog,clipboard,ClipboardItem,screen,Menu,Tray,nativeImage,safeStorage,powerMonitor,utilityProcess,globalShortcut}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {WebSocketServer}=require('ws');
const {pathToFileURL}=require('node:url');
const {gif}=require('./fixture.cjs');
const {createDeviceHost,TestDeck,isConflictingApp}=require('./device-host.cjs');
const {validateDisplayPolicy}=require('./device-policy-ii.cjs');
const {createDeviceHostProxy,DEVICE_WORKER_SERVICE}=require('./device-host-proxy-ii.cjs');
const {createMarqueeEncoder}=require('./marquee-gif.cjs');
const marqueeEncoder=createMarqueeEncoder((event,value)=>log(event,value));
const {parseIconPack,parseIconFolder,readPacks,registerPack,removePack,exportIconImages,encodeStandardPack:encodeIconPack}=require('./icon-pack-ii.cjs');
app.setName('DeckForge II');
app.setAppUserModelId('net.homedisk.deckforge.ii');
const UpdateCheck=require('./update-check.cjs');
const SDKState=require('./sdk-state.cjs');
const {createColorDialog}=require('./color-dialog.cjs');
app.setPath('userData',path.join(app.getPath('appData'),'DeckForge-II-Icon-Lab'));
const selfTest=process.argv.includes('--self-test');
if(!selfTest&&!app.requestSingleInstanceLock())app.exit(0);
if(selfTest)app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'deckforge-ii-test-')));
const {createHA}=require('./ha-host.cjs');
const {createGitHub}=require('./github-host.cjs');
const {createFusion}=require('./fusion-host.cjs');
const {readDiscovery:readPopFusionDiscovery}=require('./editor/fusion-state-client.cjs');
const {safeId:validPopFusionId}=require('./editor/ai/fusion-commands.cjs');
let ha,github,fusion;
let win,server,sdk,peer,logFile,packFile,metrics,windowsAction,selfTestProgramPath,deviceHost,tray,quitting=false;
const QUIT_CLEANUP_TIMEOUT_MS=4000;
const WORKER_CRASH_MESSAGE='장치 통신 종료 · 수동으로 다시 연결하세요.';
const WORKER_RECONNECT_DELAYS_MS=[2000,5000,10000,30000];
let deviceDesiredConnected=false,deviceSuspending=false,workerAttachInFlight=false,workerReconnectTimer=null,workerReconnectAttempt=0;
function clearWorkerReconnect(reason){
 if(workerReconnectTimer){clearTimeout(workerReconnectTimer);workerReconnectTimer=null;if(reason)log('usb-worker-auto-reconnect-cancelled',{reason});}
}
function isWorkerCrashStatus(value){
 return !!value&&value.connected===false&&value.enabled===false&&value.message===WORKER_CRASH_MESSAGE;
}
function isConflictStatus(value){
 return typeof value?.message==='string'&&(value.message.includes('다른 편집기 실행')||value.message.includes('기존 DeckForge 및 Ulanzi Studio'));
}
function scheduleWorkerReconnect(reason,delayOverride){
 if(selfTest||quitting||deviceSuspending||!deviceDesiredConnected||workerAttachInFlight||workerReconnectTimer)return false;
 const status=deviceHost?.status?.()||{};
 if(status.connected||status.enabled)return false;
 if(workerReconnectAttempt>=WORKER_RECONNECT_DELAYS_MS.length){
  log('usb-worker-auto-reconnect-exhausted',{reason,attempts:workerReconnectAttempt});
  return false;
 }
 const delayMs=typeof delayOverride==='number'?delayOverride:WORKER_RECONNECT_DELAYS_MS[workerReconnectAttempt];
 const attempt=++workerReconnectAttempt;
 log('usb-worker-auto-reconnect-scheduled',{reason,attempt,delayMs});
 workerReconnectTimer=setTimeout(()=>{
  workerReconnectTimer=null;
  if(selfTest||quitting||deviceSuspending||!deviceDesiredConnected||workerAttachInFlight)return;
  const current=deviceHost?.status?.()||{};
  if(current.connected||current.enabled)return;
  workerAttachInFlight=true;
  log('usb-worker-auto-reconnect-attempt',{reason,attempt});
  void Promise.resolve(deviceHost.attach()).catch(e=>{
   const message=String(e?.message||e);
   log('usb-worker-auto-reconnect-error',{reason,attempt,message});
   if(isConflictStatus({message})){deviceDesiredConnected=false;clearWorkerReconnect('conflict');return;}
   scheduleWorkerReconnect('retry-after-error');
  }).finally(()=>{workerAttachInFlight=false;updateTray();});
 },delayMs);
 return true;
}
function stopBackgroundResources(){
 clearWorkerReconnect('quit');
 try{require('./sysstats-ii.cjs').stop(true);}catch{}
 try{frontendApi?.close();}catch{}
 frontendApi=null;
 try{nativeDropHost.stop();}catch{}
 try{marqueeEncoder.clear();}catch{}
 try{windowsAction?.close();}catch{}
 try{colorDialog.close();}catch{}
 try{if(tray&&!tray.isDestroyed())tray.destroy();}catch{}
 try{ha?.stop();}catch{}
 if(metrics){clearInterval(metrics);metrics=null;}
 try{stopSDK();}catch{}
}
function handleSuspend(){
 if(quitting)return;
 deviceSuspending=true;
 clearWorkerReconnect('suspend');
 popTest?.cancel('suspend');
 const status=deviceHost?.status?.()||{};
 log('windows-suspend',{connected:!!status.connected,displayPolicy:deviceHost?.displayPolicy?.()});
 if(!status.connected)return;
 try{
  const task=deviceHost.sleep();
  if(task&&typeof task.catch==='function')task.catch(e=>log('usb-suspend-sleep-error',{message:String(e?.message||e)}));
 }catch(e){log('usb-suspend-sleep-error',{message:String(e?.message||e)});}
}
function handleResume(){
 if(quitting)return;
 deviceSuspending=false;
 workerReconnectAttempt=0;
 clearWorkerReconnect('resume');
 const status=deviceHost?.status?.()||{};
 log('windows-resume',{connected:!!status.connected,enabled:!!status.enabled,desired:deviceDesiredConnected});
 if(status.connected){
  try{
   void Promise.resolve(deviceHost.wake()).catch(e=>log('usb-resume-wake-error',{message:String(e?.message||e)}));
  }catch(e){log('usb-resume-wake-error',{message:String(e?.message||e)});}
 }else if(deviceDesiredConnected&&!status.enabled){
  scheduleWorkerReconnect('resume',500);
 }
 ha.resume();
}
let externalRuntime=null,externalPage=null,externalQuitReady=false,quitCleanupStarted=false,selfTestPluginPackage=null;
let frontendApi=null,popTest=null;
const {NativeDropHost,physicalSlots,nativeDropPath}=require('./editor/native-drop-host-ii.cjs');
const nativeDropHost=new NativeDropHost(path.join(__dirname,'editor'),message=>{if(win&&!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('ii:native-drop-event',message);},(event,fields)=>{if(logFile)log('native-drop-'+event,fields);});
const {installPluginPackage,exportPluginPackage}=require('./plugin-package.cjs');
let startupOptions={autoConnect:true};
// Keep the existing production registry name, with a unique disposable entry in CI.
const startupRegistryName=selfTest?'DeckForge II self-test '+require('node:crypto').randomUUID():'DeckForge II';
let colorTestChoice='cancel';
const colorDialog=createColorDialog({getWindow:()=>win,getTestChoice:()=>selfTest?colorTestChoice:undefined,onError:e=>log('color-dialog-error',{message:String(e.message||e)})});
const loginOptions=()=>({path:process.execPath,args:['--startup'],name:startupRegistryName});
function readStartup(){try{const v=JSON.parse(fs.readFileSync(path.join(app.getPath('userData'),'startup.json'),'utf8'));startupOptions={autoConnect:v.autoConnect!==false};}catch{}}
function startupSupported(){return process.platform==='win32'&&(app.isPackaged||selfTest);}
function readLoginEntry(){
 if(!startupSupported())return null;
 const options=loginOptions();
 // Electron's legacy openAtLogin getter reads AppUserModelID, not the
 // custom name used by setLoginItemSettings. Inspect the actual matching
 // HKCU Run item and its Windows StartupApproved enabled state instead.
 const result=app.getLoginItemSettings({path:options.path,args:options.args});
 return (result.launchItems||[]).find(x=>x.scope==='user'&&x.name.toLowerCase()===options.name.toLowerCase())||null;
}
function startupInfo(){return {...startupOptions,supported:startupSupported(),openAtLogin:readLoginEntry()?.enabled===true};}
function saveStartup(v){
 if(typeof v?.autoConnect!=='boolean'||typeof v?.openAtLogin!=='boolean')throw Error('시작 설정 형식 오류');
 const supported=startupSupported(),prior=readLoginEntry();
 if(v.openAtLogin&&!supported)throw Error('Windows 패키지 실행본에서만 자동 시작을 등록할 수 있습니다.');
 const next={autoConnect:v.autoConnect},file=path.join(app.getPath('userData'),'startup.json'),tmp=file+'.tmp';
 let touched=false;
 try{
  if(supported){
   touched=true;
   app.setLoginItemSettings({...loginOptions(),openAtLogin:v.openAtLogin,enabled:true});
   const entry=readLoginEntry();
   if(v.openAtLogin?entry?.enabled!==true:entry!==null)throw Error('Windows 시작 프로그램 등록 상태를 확인하지 못했습니다. Windows 시작 앱 설정을 확인하세요.');
  }
  fs.writeFileSync(tmp,JSON.stringify(next));fs.renameSync(tmp,file);startupOptions=next;
 }catch(e){
  try{fs.rmSync(tmp,{force:true});if(touched)app.setLoginItemSettings({...loginOptions(),openAtLogin:!!prior,enabled:prior?.enabled===true});}catch{}
  throw e;
 }
 return startupInfo();
}
function showEditor(){if(win&&!win.isDestroyed()){if(win.isMinimized())win.restore();win.show();win.focus();}}
function connectDevice(){deviceDesiredConnected=true;workerReconnectAttempt=0;clearWorkerReconnect('auto-connect');workerAttachInFlight=true;return deviceHost.attach().catch(e=>{const message=String(e.message||e);if(isConflictStatus({message}))deviceDesiredConnected=false;log('auto-connect-error',{message});if(win&&!win.isDestroyed())win.webContents.send('ii:usb-error-message',message);}).finally(()=>{workerAttachInFlight=false;updateTray();});}
function trayDeviceAction(action){void Promise.resolve().then(action).catch(e=>log('usb-tray-error',{message:String(e.message||e)})).finally(()=>updateTray());}
function buildTrayMenu(s){
 return Menu.buildFromTemplate([{label:'편집기 열기',click:showEditor},{type:'separator'},
  {id:'device-connect',label:s.enabled?'D200X 연결 해제':'D200X 연결',click:()=>{if(deviceHost.status().enabled){deviceDesiredConnected=false;workerReconnectAttempt=0;clearWorkerReconnect('manual-detach');trayDeviceAction(()=>deviceHost.detach());}else void connectDevice();}},
  {type:'separator'},{label:'종료',click:()=>app.quit()}]);
}
function updateTray(s=deviceHost?.status()||{}){
 if(!tray||tray.isDestroyed())return;
 tray.setToolTip('DeckForge II · '+(s.connected?'D200X 연결됨':s.enabled?'연결 대기':'장치 중지'));
 // On Windows, do not retain a native menu snapshot. Build a fresh one
 // synchronously on right-click, even if a status notification was missed.
 if(process.platform!=='win32')tray.setContextMenu(buildTrayMenu(s));
}
function openTrayMenu(){
 if(!tray||tray.isDestroyed())return;
 const s=deviceHost?.status()||{};
 updateTray(s);
 tray.popUpContextMenu(buildTrayMenu(s));
}
function createTray(){
 const icon=nativeImage.createFromPath(path.join(__dirname,'editor','assets','deckforge-tray.png'));if(icon.isEmpty())throw Error('트레이 아이콘 파일 오류');
 tray=new Tray(icon);tray.on('click',showEditor);
 if(process.platform==='win32')tray.on('right-click',openTrayMenu);
 updateTray();
}
const sample=gif(),gifUri='data:image/gif;base64,'+sample.toString('base64');
const samplePack={id:'ii-test-animation',name:'DeckForge II GIF 시험',version:'1.0.0',source:'bundled',icons:[{name:'회전점 40프레임 80ms',filename:'rotation.gif',tags:['gif','animation','40'],image:gifUri}]};
const uuid='com.deckforge.ii.iconlab',actionid=uuid+'.key';
const pending=new Map(),pendingRuns=new Map(),pendingPresses=new Map();
const acceptedVisuals=new Map();
function log(kind,fields={}){fs.appendFileSync(logFile,JSON.stringify({at:new Date().toISOString(),kind,...fields})+'\n');}
function checked(event){if(!win||event.sender!==win.webContents)throw Error('시험 창 외 호출');}
function handler(name,fn){ipcMain.handle('ii:'+name,(event,...args)=>{checked(event);return fn(...args);});}
let sdkReady=false,sdkTask=null;
function rejectSDKRequests(error){
 acceptedVisuals.clear();
 for(const map of [pending,pendingRuns,pendingPresses]){
  for(const p of map.values()){clearTimeout(p.timer);p.fail(error);}
  map.clear();
 }
}
function stopSDK(){
 const oldServer=server,oldClient=sdk,oldPeer=peer;
 sdkReady=false;server=null;sdk=null;peer=null;
 rejectSDKRequests(Error('SDK connection closed'));
 // Keep the original SDK error listeners registered until the socket is gone.
 try{oldClient?.websocket?.terminate();}catch{}
 try{oldPeer?.terminate();}catch{}
 try{oldServer?.close();}catch{}
}
async function openSDK(address,abortBeforeOpen=false){
 if(quitting)throw Error('SDK startup cancelled');
 const {default:Api}=await import(pathToFileURL(path.join(__dirname,'vendor/ulanzi/libs/ulanziApi.js')).href);
 if(quitting)throw Error('SDK startup cancelled');
 const listener=new WebSocketServer({host:address,port:0}),client=new Api();
 server=listener;sdk=client;peer=null;sdkReady=false;
 const current=()=>server===listener&&sdk===client;
 let finish,settled=false;
 const ready=new Promise((ok,fail)=>{
  const timer=setTimeout(()=>finish(Error('SDK connection timeout')),6000);
  finish=error=>{if(settled)return;settled=true;clearTimeout(timer);if(error)fail(error);else ok();};
 });
 // Handle EventEmitter 'error' before connect. The SDK emits a string rather
 // than an Error object; without a listener Node throws ERR_UNHANDLED_ERROR.
 function lost(kind,value){
  const message=String(value?.message||value||'connection closed');
  log(kind,{address,message,quitting});
  if(!current())return;
  sdkReady=false;
  rejectSDKRequests(Error('SDK connection closed: '+message));
  finish(Error('SDK connection failed: '+message));
 }
 client.onError(value=>lost('sdk-client-error',value));
 client.onClose(()=>lost('sdk-client-close'));
 listener.on('error',error=>lost('sdk-server-error',error));
 listener.on('connection',socket=>{
  if(!current()||peer){socket.close();return;}
  peer=socket;
  socket.on('error',error=>lost('sdk-peer-error',error));
  socket.once('close',()=>{if(current()&&peer===socket){peer=null;lost('sdk-peer-close');}});
   socket.on('message',raw=>{
    try{
     const m=JSON.parse(raw.toString());
     if(m.cmd==='connected'&&m.uuid===uuid){if(current()){sdkReady=true;log('sdk-connected',{uuid,address});finish();}return;}
     if(m.cmd!=='state'||m.code!==undefined)return;
     SDKState.dispatchState(m,{lookup:context=>pending.get(context),
      apply:(p,s,context)=>{
       if(s.type!==p.type)throw Error('unexpected SDK visual type');
       pending.delete(context);clearTimeout(p.timer);
       acceptedVisuals.set(context,{data:p.data,text:p.text,state:s});
       log('sdk-state',{slot:s.key,type:s.type,ms:performance.now()-p.start,text:s.textData,bytes:(s.gifdata||s.data||'').length});p.ok(s);
      },
      onError:(error,context)=>{const p=pending.get(context);if(p){pending.delete(context);clearTimeout(p.timer);p.fail(error);}log('sdk-state-error',{message:String(error.message||error)});}
     });
     socket.send(JSON.stringify({...m,cmdType:'NOTIFY',code:0}));
    }catch(e){log('sdk-error',{message:String(e)});}
   });
 });
 const pressEvent=(pressed,message)=>{
  const id=message.context+':'+pressed,request=pendingPresses.get(id);
  if(!request)return;pendingPresses.delete(id);clearTimeout(request.timer);
  const decoded=client.decodeContext(message.context);
  log('sdk-key',{slot:decoded.key,pressed});
  request.ok({slot:Number(decoded.key),pressed});
 };
 client.onKeyDown(message=>pressEvent(true,message));
 client.onKeyUp(message=>pressEvent(false,message));
 client.onRun(message=>{
  const request=pendingRuns.get(message.context);if(!request)return;
  pendingRuns.delete(message.context);clearTimeout(request.timer);
  const decoded=client.decodeContext(message.context);
  log('sdk-run',{slot:decoded.key,actionid:decoded.actionid});
  request.ok({type:decoded.actionid.slice(uuid.length+1),settings:message.param||{}});
 });

 listener.once('listening',()=>{
  if(!current()||quitting){finish(Error('SDK startup cancelled'));return;}
  const argv=process.argv;
  try{
   process.argv=argv.slice(0,2);
   client.connect(uuid,listener.address().port,address);
   // CI deliberately closes the actual original SDK socket before OPEN.
   if(abortBeforeOpen)client.websocket.terminate();
  }catch(error){lost('sdk-connect-error',error);}
  finally{process.argv=argv;}
 });
 try{await ready;}
 catch(error){if(current())stopSDK();throw error;}
}
function startSDK(){
 if(sdkReady&&peer?.readyState===1)return Promise.resolve();
 if(quitting)return Promise.reject(Error('SDK startup cancelled'));
 if(sdkTask)return sdkTask;
 const task=(async()=>{
  let last;
  for(const address of ['127.0.1.3','127.0.0.1','127.0.0.1']){
   if(quitting)throw Error('SDK startup cancelled');
   stopSDK();
   try{await openSDK(address);return;}
   catch(error){last=error;log('sdk-connect-retry',{address,message:String(error.message||error)});}
  }
  throw last||Error('SDK connection failed');
 })();
 sdkTask=task;
 const clear=()=>{if(sdkTask===task)sdkTask=null;};
 task.then(clear,clear);
 return task;
}
async function output(p){
 if(!p||!Number.isInteger(p.slot)||p.slot<0||p.slot>=13||typeof p.data!=='string'||!/^data:image\/(?:png|gif|jpeg|webp);base64,/.test(p.data))throw Error('invalid visual');
 await startSDK();
 if(!sdkReady||!peer||peer.readyState!==1)throw Error('SDK 연결되지 않음');
 const key=String(p.slot),identity={uuid,key,actionid},ctx=sdk.encodeContext(identity),context=SDKState.contextKey(identity);
 const animated=p.data.startsWith('data:image/gif;'),type=animated?3:1,text=String(p.text||'');
 const active=pending.get(context);
 if(active){if(active.data===p.data&&active.text===text)return active.promise;try{await active.promise;}catch{}return output(p);}
 const prior=acceptedVisuals.get(context);
 if(prior?.data===p.data&&prior.text===text){log('sdk-visual-reused',{slot:key,type});return prior.state;}
 log('edit-output',{slot:p.slot,function:animated?'setGifDataIcon':'setBaseDataIcon',font:p.font,background:p.background,marquee:p.marquee,screenStyle:{italic:p.style?.italic,underline:p.style?.underline,outlineWidth:p.style?.outlineWidth,outlineColor:p.style?.outlineColor,backgroundEnabled:p.style?.backgroundEnabled,backgroundOpacity:p.style?.backgroundOpacity},text:p.text,bytes:p.data.length});
 let ok,fail;const promise=new Promise((resolve,reject)=>{ok=resolve;fail=reject;});
 const timer=setTimeout(()=>{pending.delete(context);log('sdk-timeout',{slot:p.slot});fail(Error('SDK response timeout'));},5000);
 pending.set(context,{ok,fail,timer,start:performance.now(),type,data:p.data,text,promise});
 try{if(animated)sdk.setGifDataIcon(ctx,p.data,text);else sdk.setBaseDataIcon(ctx,p.data,text);}
 catch(error){pending.delete(context);clearTimeout(timer);fail(error);}
 return promise;
}
async function runSDK(slot,type,settings){
 if(!Number.isInteger(slot)||!(slot>=0&&slot<=13||slot===14||slot===15)||typeof type!=='string'||!/^[a-z][a-z0-9-]*$/.test(type)||!settings||typeof settings!=='object')throw Error('invalid action');
 await startSDK();
 if(!sdkReady||!peer||peer.readyState!==1)throw Error('SDK 연결되지 않음');
 const key=String(slot),id=uuid+'.'+type,context=sdk.encodeContext({uuid,key,actionid:id});
 if(pendingRuns.has(context))throw Error('SDK action already pending');
 return new Promise((ok,fail)=>{
  const timer=setTimeout(()=>{pendingRuns.delete(context);fail(Error('SDK run timeout'));},5000);
  pendingRuns.set(context,{ok,fail,timer});
  peer.send(JSON.stringify({cmd:'run',cmdType:'REQUEST',uuid,key,actionid:id,param:settings}),error=>{if(error){pendingRuns.delete(context);clearTimeout(timer);fail(error);}});
 });
}
async function pressSDK(slot,pressed){
 if(!Number.isInteger(slot)||slot<0||slot>=13||typeof pressed!=='boolean')throw Error('invalid press');
 await startSDK();
 if(!sdkReady||!peer||peer.readyState!==1)throw Error('SDK 연결되지 않음');
 const key=String(slot),id=uuid+'.key',context=sdk.encodeContext({uuid,key,actionid:id}),requestId=context+':'+pressed;
 if(pendingPresses.has(requestId))throw Error('duplicate press request');
 return new Promise((ok,fail)=>{
  const timer=setTimeout(()=>{pendingPresses.delete(requestId);fail(Error('SDK key event timeout'));},5000);
  pendingPresses.set(requestId,{ok,fail,timer});
  peer.send(JSON.stringify({cmd:pressed?'keydown':'keyup',cmdType:'REQUEST',uuid,key,actionid:id,param:{}}),error=>{if(error){pendingPresses.delete(requestId);clearTimeout(timer);fail(error);}});
 });
}
let bundled=null,installedPacks=[],fusionArtwork=null;

const userImageId='ii-user-images';
const userImageDir=()=>path.join(app.getPath('userData'),'UserImages');
const userImagePattern=/^([a-f0-9]{64})-([^\\/:*?"<>|\x00-\x1f]{1,100})\.(png|jpg|jpeg|gif|webp)$/i;
const imageExt={'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp'};
function validUserImage(bytes,type){
 if(!Buffer.isBuffer(bytes)||!bytes.length)return false;
 if(type==='image/png')return bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
 if(type==='image/jpeg')return bytes.length>4&&bytes[0]===255&&bytes[1]===216;
 if(type==='image/gif')return /^GIF8[79]a$/.test(bytes.toString('ascii',0,6));
 if(type==='image/webp')return bytes.length>=12&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
 return false;
}
function userImageEntries(){
 const dir=userImageDir();fs.mkdirSync(dir,{recursive:true});
 if(fs.lstatSync(dir).isSymbolicLink())throw Error('사용자 이미지 폴더의 링크는 지원하지 않습니다.');
 return fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile()&&userImagePattern.test(e.name));
}
function saveUserImage(bytes,type,name){
 if(!validUserImage(bytes,type))throw Error('사용자 이미지 형식이 올바르지 않습니다.');
 const hash=require('node:crypto').createHash('sha256').update(bytes).digest('hex');
 const entries=userImageEntries();
 for(const e of entries)if(e.name.startsWith(hash+'-')){
  const old=fs.readFileSync(path.join(userImageDir(),e.name));
  if(old.equals(bytes))return e.name;
 }
 const stem=String(name||'클립보드').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/[. ]+$/,'').slice(0,80)||'이미지';
 const filename=hash+'-'+stem+'.'+imageExt[type];
 fs.writeFileSync(path.join(userImageDir(),filename),bytes,{flag:'wx'});
 return filename;
}
function userImagePack(){
 const icons=[];
 for(const e of userImageEntries()){
  try{
   const match=userImagePattern.exec(e.name),file=path.join(userImageDir(),e.name),bytes=fs.readFileSync(file),type=mime(e.name);
   if(!validUserImage(bytes,type)||require('node:crypto').createHash('sha256').update(bytes).digest('hex')!==match[1])continue;
   icons.push({filename:e.name,name:match[2],tags:['사용자 이미지'],image:'data:'+type+';base64,'+bytes.toString('base64'),added:fs.statSync(file).mtimeMs});
  }catch(error){log('user-image-read-error',{name:e.name,message:String(error)});}
 }
 icons.sort((a,b)=>a.added-b.added||a.filename.localeCompare(b.filename));
 return {id:userImageId,name:'사용자 이미지',version:'1.0.0',source:'user',packageProfile:'raster-images',icons};
}
function removeUserImage(filename){
 if(typeof filename!=='string'||!userImagePattern.test(filename)||!userImageEntries().some(e=>e.name===filename))return false;
 fs.unlinkSync(path.join(userImageDir(),filename));return true;
}

async function packs(){
 if(!bundled){
  bundled=selfTest?[samplePack]:[];
  for(const [file,id] of [['DeckForge_IoT_COLOR_ON_OFF.streamDeckIconPack','ii-iot-color'],['DeckForge_IoT_LINE_ON_OFF.streamDeckIconPack','ii-iot-line'],['DeckForge_Logo_Icons_White_Color.streamDeckIconPack','ii-logo']]){
   const p=path.join(__dirname,'editor/bundled',file);if(!fs.existsSync(p)){log('pack-error',{file,message:'필수 내장 아이콘팩 파일 누락'});continue;}
   try{const pack=await parseIconPack(fs.readFileSync(p),undefined);pack.source='bundled';pack.id=id;if(id.startsWith('ii-iot-'))pack.purpose='home-assistant';bundled.push(pack);}catch(e){log('pack-error',{file,message:String(e)});}
  }
 }
 const personal=userImagePack();return [...bundled,...installedPacks,...(personal.icons.length?[personal]:[])];
}
function mime(file){return ({'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp'})[path.extname(file).toLowerCase()];}
// Autodesk webdeploy locations. Do not pick an arbitrary old version.
function popFusionRoots(){return [...new Set([process.env.LOCALAPPDATA,process.env.ProgramFiles,process.env.ProgramW6432].filter(Boolean).map(root=>path.win32.join(root,'Autodesk','webdeploy','production')))];}
async function popAppPathValid(file){
 if(typeof file!=='string'||file.length>32767||!path.win32.isAbsolute(file)||!/^([a-z]:[\\/]|\\\\[^\\]+\\[^\\]+\\)/i.test(file)||!(/\.exe$/i.test(file))||/[\x00-\x1f]/.test(file)||file.split(/[\\/]/).some(part=>part==='.'||part==='..'))return false;
 try{return (await fs.promises.stat(file)).isFile();}catch{return false;}
}
async function verifiedPopFusionPath(file,roots=popFusionRoots()){
 if(typeof file!=='string'||path.win32.basename(file).toLowerCase()!=='fusion360.exe')return false;
 const normalized=path.win32.normalize(file).toLowerCase();
 if(!roots.some(root=>{const relative=path.win32.relative(root.toLowerCase(),normalized);return /^[^\\]+\\fusion360\.exe$/.test(relative)&&!relative.startsWith('..');}))return false;
 return popAppPathValid(file);
}
async function findPopFusionPath(roots=popFusionRoots()){
 const found=new Map();
 for(const root of roots){
  let entries;try{entries=await fs.promises.readdir(root,{withFileTypes:true});}catch{continue;}
  for(const entry of entries){
   if(!entry.isDirectory())continue;
   const file=path.win32.join(root,entry.name,'Fusion360.exe');
   if(await verifiedPopFusionPath(file,roots))found.set(file.toLowerCase(),file);
   if(found.size>1)return null;
  }
 }
 return found.size===1?[...found.values()][0]:null;
}
async function pick(filters,properties=['openFile']){const r=await dialog.showOpenDialog(win,{filters,properties});return r.canceled?null:r.filePaths[0];}
async function register(file,folder){if(!folder&&fs.statSync(file).size>60*1024*1024)throw Error('아이콘팩 크기는 60MB 이하여야 합니다.');const pack=folder?await parseIconFolder(file):await parseIconPack(fs.readFileSync(file),undefined,path.parse(file).name);await saveLibraryPack(pack);log('pack-import',{name:pack.name,count:pack.icons.length});return pack;}
async function saveLibraryPack(pack){if(pack.purpose==='fusion-original'&&!pack.icons.some(i=>/\.png$/i.test(i.filename)&&i.image.startsWith('data:image/png;base64,')))throw Error('Fusion 원본 PNG가 없습니다.');if(pack.purpose==='fusion-basic'){const ids=new Set();for(const i of pack.icons){if(!/^[A-Za-z0-9._-]{1,180}\.png$/.test(i.filename)||ids.has(i.filename)||!i.image.startsWith('data:image/png;base64,')||nativeImage.createFromDataURL(i.image).isEmpty())throw Error('Fusion 기본팩 PNG 또는 명령 ID 오류: '+i.filename);ids.add(i.filename);}if(!ids.size)throw Error('Fusion 기본팩이 비어 있습니다.');pack.id='fusion-basic-menu-local';}installedPacks=await registerPack(packFile,pack);if(['fusion-original','fusion-basic'].includes(pack.purpose)&&fusionArtwork)await fusionArtwork.useLibraryPack(pack);return pack;}
async function encodeStandardPack(pack){return encodeIconPack(pack,{cover:bytes=>{const cover=nativeImage.createFromBuffer(bytes);const fallback=nativeImage.createFromPath(path.join(__dirname,'editor','assets','deckforge-tray.png'));const img=cover.isEmpty()?fallback:cover;if(img.isEmpty())throw Error('아이콘팩 대표 이미지 생성 실패');return img.resize({width:56,height:56}).toPNG();}});}
async function buildFusionPack(){const entries=await fusion.cachedArtwork(),icons=[],ids=new Set();for(const item of entries.sort((a,b)=>Number(b.ext==='png')-Number(a.ext==='png'))){if(ids.has(item.id))continue;let image=nativeImage.createFromBuffer(item.data);if(image.isEmpty()&&item.ext==='svg'){try{const uri='data:image/svg+xml;base64,'+item.data.toString('base64');const png=await win.webContents.executeJavaScript('rasterizeIcon('+JSON.stringify(uri)+',144,144)');image=nativeImage.createFromDataURL(png);}catch{}}if(image.isEmpty())continue;ids.add(item.id);icons.push({filename:item.id+'.png',name:item.name,tags:[...new Set(item.tags)],image:'data:image/png;base64,'+image.resize({width:144,height:144}).toPNG().toString('base64')});}if(!icons.length)throw Error('수집된 원본 아이콘이 없습니다. 먼저 원본 아이콘을 수집하세요.');const source={id:'fusion-original-local',name:'Fusion 원본 아이콘',version:'1.0.0',author:'Autodesk Fusion (개인 수집)',purpose:'fusion-original',icons};const parsed=await parseIconPack(await encodeStandardPack(source));parsed.id=source.id;await saveLibraryPack(parsed);return {count:parsed.icons.length,skipped:entries.length-ids.size};}
app.whenReady().then(async()=>{
 require('./text-edit-menu.cjs').installTextEditMenus({app,Menu,BrowserWindow,files:[path.join(__dirname,'editor','index.html'),path.join(__dirname,'fusion-manager','index.html')],owner:()=>win});
 fs.mkdirSync(app.getPath('userData'),{recursive:true});logFile=path.join(app.getPath('userData'),'icon-lab.jsonl');packFile=path.join(app.getPath('userData'),'packs.json');installedPacks=await readPacks(packFile);
 readStartup();
 const displayFile=path.join(app.getPath('userData'),'device-display.json');
 let displayPolicy={idleSeconds:0,detachSeconds:0};
 try{displayPolicy=validateDisplayPolicy(JSON.parse(fs.readFileSync(displayFile,'utf8')));}catch{}
 log('start',{version:app.getVersion(),gifFixture:{frames:40,delayMs:80,bytes:sample.length},hardware:false});
 if(selfTest){
  await assert.rejects(openSDK('127.0.0.1',true),/SDK connection failed/);
  assert(!sdkReady&&!peer&&!sdk&&!server);
  const records=fs.readFileSync(logFile,'utf8').trim().split('\n').map(JSON.parse);
  assert(records.some(row=>row.kind==='sdk-client-error'),'Original SDK error event was not handled');
  await startSDK();
  assert(sdkReady&&peer?.readyState===1);
  console.log('SDK_STARTUP_RECOVERY_OK: original SDK connection failure handled, clean retry and registration');
 }else{
  // Keep the editor available even when all initial loopback attempts fail.
  // A later SDK operation retries via the shared startSDK() promise.
  try{await startSDK();}catch(error){log('sdk-startup-unavailable',{message:String(error.message||error)});}
 }
 handler('choose-color',(initial,custom)=>colorDialog.select(initial,custom));
 ipcMain.on('ii:fixture',event=>{checked(event);event.returnValue=gifUri;});
 ipcMain.on('ii:self-test',event=>{checked(event);event.returnValue=selfTest;});
 ha=createHA({file:path.join(app.getPath('userData'),'ha-connection.json'),secure:safeStorage,log,notify:value=>{if(win&&!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('ii:ha-state',value);}});
 handler('ha-import-legacy',async()=>{if(selfTest)throw Error('CI: legacy import disabled');const legacy=path.join(app.getPath('appData'),'DeckForge','home-assistant-connection-v1.json');let value;try{value=JSON.parse(fs.readFileSync(legacy,'utf8'));}catch{throw Error('기존 DeckForge HA 연결 파일을 찾지 못했습니다.');}if(!value.tokenEncrypted)throw Error('기존 인증정보 형식이 다릅니다.');return ha.save({url:value.url,token:safeStorage.decryptString(Buffer.from(value.tokenEncrypted,'base64'))});});
 github=createGitHub({file:path.join(app.getPath('userData'),'github-connection.json'),secure:safeStorage,openUrl:url=>selfTest?Promise.resolve():require('electron').shell.openExternal(url),...(selfTest?{fetcher:async(url,opts)=>{if(opts.headers.Authorization!=='Bearer ci-github-token')return {ok:false,status:401};const route=new URL(url).pathname;const data=route==='/user'?{login:'ci'}:route==='/user/repos'?[{full_name:'ci/demo'}]:route.endsWith('/branches')?[{name:'main'}]:route.endsWith('/actions/workflows')?{workflows:[{id:42,name:'Windows'}]}:{workflow_runs:[{id:123,run_number:77,status:'completed',conclusion:'success'}]};return {ok:true,json:async()=>data};}}:{})});
 const fusionDir=path.join(__dirname,'fusion-manager');
 const artwork=require('./fusion-artwork.cjs').createArtwork(app.getPath('userData'),{library:id=>installedPacks.find(p=>p.id===id&&['fusion-original','fusion-basic'].includes(p.purpose)),decode:data=>{const image=require('electron').nativeImage.createFromBuffer(data);return !image.isEmpty();},notify:()=>{for(const target of BrowserWindow.getAllWindows())if(!target.isDestroyed())target.webContents.send('ii:fusion-artwork-changed');}});
 fusionArtwork=artwork;handler('fusion-build-pack',buildFusionPack);
 handler('fusion-export-pack',async()=>{const info=await artwork.info();let pack=installedPacks.find(p=>p.id===info.libraryPack&&p.purpose==='fusion-original');if(!pack){await buildFusionPack();pack=installedPacks.find(p=>p.id==='fusion-original-local'&&p.purpose==='fusion-original');}if(!pack)throw Error('내보낼 원본 아이콘팩이 없습니다.');const metadata=await fusion.artworkMetadata();const tagged={...pack,icons:pack.icons.map(icon=>{const id=path.posix.basename(icon.filename).replace(/\.png$/i,''),m=metadata(id);return {...icon,name:m.name===id?icon.name:m.name,tags:[...new Set([...m.tags,...(icon.tags||[])])].slice(0,30)};})};const r=await dialog.showSaveDialog(win,{title:'Fusion 원본 아이콘팩 내보내기',defaultPath:path.join(app.getPath('downloads'),'Fusion-Original.streamDeckIconPack'),filters:[{name:'아이콘팩',extensions:['streamDeckIconPack']}]});if(r.canceled||!r.filePath)return null;const target=/\.streamDeckIconPack$/i.test(r.filePath)?r.filePath:r.filePath+'.streamDeckIconPack';await fs.promises.writeFile(target,await encodeStandardPack(tagged));return {count:tagged.icons.length,path:target};});
 handler('fusion-artwork-info',()=>artwork.info());handler('fusion-artwork-mode',mode=>artwork.setMode(mode));handler('fusion-artwork-import',async()=>{if(selfTest)throw Error('CI: dialog disabled');const file=await pick([{name:'Fusion 원본 아이콘팩',extensions:['zip']}]);return file?artwork.importPack(file):null;});
 const fusionDiscoveryFile=path.join(process.env.LOCALAPPDATA||path.join(app.getPath('home'),'AppData','Local'),'FusionStreamDeck','endpoint.json');
 fusion=createFusion({discoveryFile:fusionDiscoveryFile,catalogFile:path.join(fusionDir,'fusion-command-catalog-final.json'),englishFile:path.join(fusionDir,'fusion-command-english-names-v1.json'),dataDir:app.getPath('userData'),bundled:path.join(__dirname,'fusion-bundled'),appData:app.getPath('appData'),notify:value=>{if(win&&!win.isDestroyed())win.webContents.send('ii:fusion-collect-progress',value);},...(selfTest?{discover:async()=>({pid:1,port:12345}),fetcher:async(url,opts)=>{const route=new URL(url).pathname;const payload=route==='/health'?{ok:true,fusionVersion:'CI'}:route==='/command'?{ok:true,executed:JSON.parse(opts.body).commandId}:{ok:true,commands:[{id:'CICommand',name:'CI 명령',tooltip:'CI 설명'}]};return {ok:true,json:async()=>payload};}}:{})});
 await fusion.init();
 handler('fusion-info',()=>fusion.info());handler('fusion-check',()=>fusion.check());handler('fusion-enable',()=>selfTest?fusion.enable():fusion.initialConnection());handler('fusion-install',()=>{if(selfTest)throw Error('CI: installation disabled');return fusion.install();});handler('fusion-query',(q,offset,force)=>fusion.query(q,offset,force===true));handler('fusion-icon',id=>artwork.icon(id));handler('fusion-tooltip',id=>fusion.tooltip(id));handler('fusion-run',id=>fusion.run(id));handler('fusion-collect',async icons=>{const result=await fusion.collect(icons===true);if(icons===true&&!result.cancelled)try{result.pack=await buildFusionPack();}catch(e){result.packError=String(e.message||e);}return result;});handler('fusion-cancel',()=>fusion.cancel());
 let panelSession=null,panelOpening=null,panelOpeningPop=false,panelView=null;
 const managerModule=()=>require(path.join(fusionDir,'main.cjs'));
 const canResize=()=>!win.isMaximized()&&!win.isFullScreen()&&!win.isSnapped?.();
 const fit=(bounds,width,area)=>{width=Math.min(width,area.width);return {...bounds,width,x:Math.min(Math.max(bounds.x,area.x),area.x+area.width-width)};};
 const setPanelBounds=rect=>{if(!panelSession||!win||win.isDestroyed()||!rect||!['x','y','width','height'].every(k=>Number.isFinite(rect[k])))return false;const zoom=win.webContents.getZoomFactor(),size=win.getContentBounds(),x=Math.max(0,Math.round(rect.x*zoom)),y=Math.max(0,Math.round(rect.y*zoom)),width=Math.max(0,Math.min(size.width-x,Math.round(rect.width*zoom))),height=Math.max(0,Math.min(size.height-y,Math.round(rect.height*zoom)));return managerModule().setEmbeddedPanelBounds(win,{x,y,width,height},rect.visible===true&&width>0&&height>0);};
 const closePanel=async()=>{const session=panelSession;panelSession=null;if(!session||!win||win.isDestroyed())return false;managerModule().hideEmbeddedPanel(win);try{await win.webContents.executeJavaScript('window.DeckForgeFusionPanel?.(false)');}finally{if(session.resized&&canResize())win.setBounds(fit(win.getBounds(),session.width,screen.getDisplayMatching(win.getBounds()).workArea));}return true;};
 handler('fusion-panel-bounds',setPanelBounds);
 handler('fusion-manager-close',mode=>mode==='pop'&&panelSession?.pop!==true?false:closePanel());
 handler('fusion-manager',async mode=>{const pop=mode==='pop';if(panelOpening)return panelOpeningPop===pop?panelOpening:false;if(panelSession)return panelSession.pop===pop;panelOpeningPop=pop;panelOpening=(async()=>{const editor=win,bounds=editor.getBounds(),zoom=editor.webContents.getZoomFactor(),area=screen.getDisplayMatching(bounds).workArea;const sidebar=await editor.webContents.executeJavaScript("document.querySelector('.library').getBoundingClientRect().width");if(!Number.isFinite(sidebar))throw Error('오른쪽 패널을 찾을 수 없습니다.');if(pop&&!await editor.webContents.executeJavaScript('window.IIPopFusionPanelActive?.()===true'))return false;const session={width:bounds.width,resized:false,pop};panelSession=session;try{panelView=await managerModule().openEmbeddedManager(async(op,arg)=>{if(op==='open-deckforge'){win.show();win.focus();return true;}if(op==='insert-command'){if(panelSession!==session||editor.isDestroyed())return false;return editor.webContents.executeJavaScript((session.pop?'window.IIPopFusionInsert?.(':'window.IIFusion.insert(')+JSON.stringify({id:arg.id,name:arg.name})+')');}if(op==='read-icon')return artwork.icon(arg);if(op==='collect-icon'){const result=await fusion.icon(arg,true);return {...result,id:arg,data:await artwork.icon(arg)};}if(op==='read-tooltip')return fusion.tooltip(arg);if(op==='collect-tooltips')return fusion.collectMetadata();if(op==='language-changed')return fusion.reloadLanguage();if(op==='dock')return {available:false,attached:false};return true;},editor);if(panelSession!==session||editor.isDestroyed())return false;if(pop&&!await editor.webContents.executeJavaScript('window.IIPopFusionPanelActive?.()===true')){if(panelSession===session)await closePanel();return false;}if(panelSession!==session)return false;if(canResize()){const next=fit(bounds,bounds.width+Math.max(0,699-sidebar)*zoom,area);if(next.width!==bounds.width){editor.setBounds(next);session.resized=true;}}const rect=await editor.webContents.executeJavaScript('window.DeckForgeFusionPanel?.(true)');if(panelSession!==session)return false;setPanelBounds(rect);return true;}catch(e){if(panelSession===session)await closePanel();throw e;}})().finally(()=>{panelOpening=null;panelOpeningPop=false;});return panelOpening;});
 handler('github-info',()=>github.info());handler('github-check',()=>github.check());handler('github-save',v=>github.save(v));handler('github-catalog',v=>github.catalog(v));handler('github-poll',v=>github.poll(v));handler('github-open',v=>github.open(v));
 handler('ha-info',()=>ha.info());handler('ha-refresh',async()=>{await ha.refresh();return ha.info();});handler('ha-save',value=>ha.save(value));handler('ha-entities',()=>ha.entities());handler('ha-services',()=>ha.services());handler('ha-run',(type,settings)=>ha.run(type,settings));
 if(!selfTest){ha.start();powerMonitor.on('suspend',handleSuspend);powerMonitor.on('resume',handleResume);}
 handler('settings-about',()=>({version:app.getVersion(),dataPath:app.getPath('userData'),packaged:app.isPackaged}));
 let updatePending=null;
 const testUpdateVersion=()=>app.getVersion().replace(/\d+$/,n=>String(Number(n)+1));
 const updateDir=()=>path.join(app.getPath('downloads'),'DeckForge II');
 handler('update-status',()=>selfTest?{state:'available',currentVersion:app.getVersion(),latestVersion:testUpdateVersion()}:UpdateCheck.checkUpdateStatus(app.getVersion()));
 handler('update-folder',async()=>{if(selfTest)return true;fs.mkdirSync(updateDir(),{recursive:true});const error=await require('electron').shell.openPath(updateDir());if(error)throw Error(error);return true;});
 handler('update-install',()=>{if(selfTest)throw Error('CI 설치 실행 금지');if(updatePending)return updatePending;updatePending=(async()=>{
  const info=await UpdateCheck.checkUpdateStatus(app.getVersion());if(info.state!=='available')return info.state==='current'?'current':'unavailable';
  const file=await UpdateCheck.downloadPublishedInstaller(info.latestVersion,updateDir(),{onProgress:percent=>{if(win&&!win.isDestroyed())win.webContents.send('ii:update-progress',percent);},onCleanupError:e=>log('update-cleanup-error',{message:String(e.message||e)})});
   const updateLog=(stage,fields={})=>{try{log('update-install',{stage,version:info.latestVersion,...fields});}catch{}};
   try{
    const result=await UpdateCheck.startVerifiedInstaller(file,{
     confirm:async()=>{if(!win||win.isDestroyed())return false;const answer=await dialog.showMessageBox(win,{type:'question',title:'DeckForge II 업데이트',message:info.latestVersion+' 다운로드 완료',detail:'지금 설치하시겠습니까? 설치가 완료되면 DeckForge II가 다시 실행됩니다.',buttons:['나중에','설치'],defaultId:1,cancelId:0,noLink:true});updateLog('confirm',{response:answer.response});return answer.response===1;},
     prepare:async()=>{const safe=!!(win&&!win.isDestroyed()&&await win.webContents.executeJavaScript('window.iiUpdateSafe?.()===true'));updateLog('prepare',{safe});return safe;},
     openInstaller:async p=>{updateLog('launch-request');const result=await UpdateCheck.launchInstaller(p);updateLog('launch-spawned');return result;},
     quit:()=>{updateLog('quit-request');app.quit();}
    });
    if(result==='blocked'&&win&&!win.isDestroyed())await dialog.showMessageBox(win,{type:'warning',title:'DeckForge II 업데이트',message:'설치가 보류되었습니다.',detail:'변경 사항을 저장하고 액션 실행과 속성창을 종료한 뒤 다시 설치하세요.',buttons:['확인'],noLink:true});
    return result;
   }catch(error){
    const message=String(error.message||error);updateLog('failed',{message});
    if(win&&!win.isDestroyed())await dialog.showMessageBox(win,{type:'error',title:'DeckForge II 업데이트',message:'설치 프로그램을 실행하지 못했습니다.',detail:message+'\n다운로드 폴더에서 직접 설치할 수 있습니다.',buttons:['확인'],noLink:true});
    throw error;
   }
 })().finally(()=>{updatePending=null;});return updatePending;});
 handler('settings-open-location',async kind=>{if(selfTest)return true;const shell=require('electron').shell;if(kind==='data'){const error=await shell.openPath(app.getPath('userData'));if(error)throw Error(error);return true;}if(kind==='builds'){await shell.openExternal('https://github.com/SoonCheol/D200X-Deck/actions/workflows/deckforge-ii-icon-lab.yml?query=branch%3Adeckforge-ii');return true;}throw Error('지원하지 않는 위치');});
 handler('output',output);
 handler('run',runSDK);
  handler('pop-knob-warning',()=>{showEditor();return true;});
 handler('press',pressSDK);
 // Lazy construction: existing profiles without external actions retain the original path.
 const external=()=>{
  if(externalRuntime)return externalRuntime;
  const {createExternalRuntime}=require('./external/external-runtime.cjs');
  const {shell,Notification}=require('electron');
  const userData=app.getPath('userData'),{ElgatoFleet}=require('./elgato/fleet.cjs'),{createElgatoRegistry}=require('./elgato/registry.cjs'),{createMixedRouting}=require('./elgato/mixed-routing.cjs'),{createBundledNodeResolver,bundledNodeRoot}=require('./elgato/node-runtime.cjs');
  const registrationInfo={application:{font:'Arial',language:'en',platform:'windows',platformVersion:require('node:os').release(),version:'7.1.0'},colors:{buttonMouseOverBackgroundColor:'#444444',buttonPressedBackgroundColor:'#555555',buttonPressedBorderColor:'#999999',buttonPressedTextColor:'#ffffff',highlightColor:'#ffffff'},devicePixelRatio:1,devices:[{id:'deckforge-ii-virtual',name:'DeckForge II',size:{columns:5,rows:3},type:0}]};
  const elgatoHost=new ElgatoFleet({WebSocketServer,registrationInfo,settingsFile:path.join(userData,'elgato-plugin-settings.json'),resolveNode:createBundledNodeResolver(bundledNodeRoot(__dirname))});
  const elgatoManagement={createMixedRouting,openInspector:require('./elgato/inspector-window.cjs').openElgatoInspector,engine:{host:elgatoHost,registry:createElgatoRegistry({userData,host:elgatoHost}),visuals:elgatoHost.visuals}};
  externalRuntime=createExternalRuntime({userData,elgatoManagement,WebSocketServer,BrowserWindow,dialog,parent:()=>win,parseState:SDKState.parseState,encoder:require('gifenc'),hotkeys:require('./hotkeys-ii.cjs'),language:'ko',log,showWindows:!selfTest,
   sendHotkey:keys=>selfTest?(log('external-test-hotkey',{keys}),true):windowsAction('send-hotkey',{keys}),
   openExternal:url=>selfTest?(log('external-test-url',{url}),true):shell.openExternal(url),
   openLocal:async(file,url)=>{if(selfTest)return true;if(new URL(url).search)await shell.openExternal(url);else{const error=await shell.openPath(file);if(error)throw Error(error);}return true;},
   toast:({plugin,message})=>{if(selfTest)return true;if(!Notification.isSupported())throw Error('Windows 알림 미지원');new Notification({title:plugin,body:message}).show();return true;},
   publish:value=>{if(win&&!win.isDestroyed())win.webContents.send('ii:external-event',value);}
  });
  if(deviceHost)externalRuntime.status(deviceHost.status());
  return externalRuntime;
 };
 handler('external-list',options=>external().list(options));
 handler('external-backups',()=>external().backups());
 handler('external-backup',uuid=>external().backup(uuid));
 handler('external-restore',id=>external().restore(id));
 handler('external-export-backup',async id=>{
  const b=external().backups().backups.find(row=>row.id===id);if(!b)throw Error('백업을 찾을 수 없습니다.');
  const name=b.uuid+(b.format==='elgato'?'.sdPlugin.zip':'.ulanziPlugin.zip');
  const r=selfTest?{filePath:path.join(app.getPath('userData'),'portable-'+id+'.zip')}:await dialog.showSaveDialog(win,{title:'원본 플러그인 ZIP 백업 내보내기',defaultPath:path.join(app.getPath('downloads'),name),filters:[{name:'ZIP 백업',extensions:['zip']}]});
  if(r.canceled||!r.filePath)return null;
  const target=/\.zip$/i.test(r.filePath)?r.filePath:r.filePath+'.zip';
  return external().exportBackup(id,folder=>exportPluginPackage(folder,target,app.getPath('temp')));
 });
 handler('external-import',async()=>{
  const folder=selfTest?process.env.DF_II_EXTERNAL_TEST_PLUGIN:await pick([],['openDirectory']);
  return folder?external().install(folder):null;
 });
 handler('external-install-package',async()=>{
  const file=selfTest?selfTestPluginPackage:await pick([{name:'원본 플러그인 (Ulanzi / Stream Deck)',extensions:['zip','streamDeckPlugin']}]);
  return file?installPluginPackage(file,app.getPath('temp'),folder=>external().install(folder)):null;
 });
 handler('external-trust',async(uuid,trusted)=>{
  if(typeof trusted!=='boolean')throw Error('신뢰 설정 형식 오류');
  if(trusted&&!selfTest){
   const plugin=external().list().plugins.find(p=>p.uuid===uuid);if(!plugin)throw Error('플러그인 없음');
   const answer=await dialog.showMessageBox(win,{type:'warning',title:'플러그인 실행 승인',message:plugin.name,detail:'이 플러그인은 사용자 권한으로 파일, 네트워크 및 시스템 기능에 접근할 수 있습니다. 신뢰하는 원본만 승인하세요.',buttons:['취소','승인'],defaultId:0,cancelId:0,noLink:true});
   if(answer.response!==1)return false;
  }
  return external().trust(uuid,trusted);
 });
 handler('external-remove',async uuid=>{
  if(!selfTest){const answer=await dialog.showMessageBox(win,{type:'question',title:'플러그인 삭제',message:'플러그인을 종료하고 복구용 폴더로 이동합니다.',buttons:['취소','삭제'],defaultId:0,cancelId:0,noLink:true});if(answer.response!==1)return null;}
  return external().remove(uuid);
 });
 handler('external-reconcile',async(token,entries,options)=>{
  if(typeof token!=='string'||!token||!Array.isArray(entries))throw Error('외부 액션 페이지 형식 오류');
  if(externalPage!==token)popTest?.cancel('external-page');
  externalPage=token;return external().reconcile(token,entries,options);
 });
 handler('external-read-settings',entries=>external().readSettings(entries));
 handler('external-inspector',(slot,id)=>external().inspector(slot,id));
 handler('external-preview',(slot,id,gesture)=>external().preview(slot,id,gesture));
 handler('frontend-external-key',(token,slot,id,phase)=>external().frontendKey(token,slot,id,phase));
 const {statusFields}=require('./sleep-trace-ii.cjs');
 const traceUSBStatus=(event,value)=>{try{log('usb-sleep-trace',{event,...statusFields(value)});}catch{}};
 const sendUSB=(event,value)=>{
  if(event==='status')popTest?.status(value);
  if(event==='error-message')popTest?.cancel('device-error');
  if(event==='key'&&popTest?.input(value))return;
  if(event==='status')traceUSBStatus('status-publish',value);
  if(event==='status'){
   updateTray(value);externalRuntime?.status(value);
   if(value?.connected){workerReconnectAttempt=0;clearWorkerReconnect('connected');}
   else if(isConflictStatus(value)){deviceDesiredConnected=false;clearWorkerReconnect('conflict');}
   else if(isWorkerCrashStatus(value)){scheduleWorkerReconnect('worker-exit');}
  }
  if(event==='synced')externalRuntime?.displayed(value?.pageToken);
  if(event==='key'&&externalPage!==null&&externalRuntime){
   try{if(externalRuntime.input(value,externalPage))return;}catch(e){log('external-input-error',{message:String(e.message||e)});return;}
  }
  if(win&&!win.isDestroyed())win.webContents.send('ii:usb-'+event,value);
 };
 const lockRecoveryFile=path.join(app.getPath('userData'),'lock-probe-recovery.flag');
 const lockRecovery={pending:()=>fs.existsSync(lockRecoveryFile),set:value=>{if(value)fs.writeFileSync(lockRecoveryFile,'LOCKSCREEN diagnostic recovery');else fs.rmSync(lockRecoveryFile,{force:true});}};
 const deviceOptions={send:sendUSB,log,displayPolicy};
 deviceHost=selfTest||process.env.DECKFORGE_II_HID_INPROCESS==='1'
  ?createDeviceHost({...deviceOptions,lockRecovery})
  :createDeviceHostProxy({...deviceOptions,lockRecoveryFile,fork:utilityProcess.fork.bind(utilityProcess)});
 handler('device-lock-probe-start',(delay,mode)=>{if(selfTest)throw Error('CI USB disabled');return deviceHost.lockProbeStart(delay,mode);});
 handler('device-lock-probe-unlock',()=>{if(selfTest)throw Error('CI USB disabled');return deviceHost.lockProbeUnlock();});
 handler('device-connect',async()=>{if(selfTest)throw Error('CI USB disabled');deviceDesiredConnected=true;workerReconnectAttempt=0;clearWorkerReconnect('manual-connect');workerAttachInFlight=true;try{return await deviceHost.attach();}catch(e){if(isConflictStatus({message:String(e?.message||e)}))deviceDesiredConnected=false;throw e;}finally{workerAttachInFlight=false;updateTray();}});
 handler('device-disconnect',async()=>{deviceDesiredConnected=false;workerReconnectAttempt=0;clearWorkerReconnect('manual-detach');try{return await deviceHost.detach();}finally{updateTray();}});
 handler('device-status',()=>{const value=deviceHost.status();traceUSBStatus('status-query',value);updateTray(value);return value;});
 handler('startup-info',startupInfo);handler('startup-save',saveStartup);
 handler('device-ready',()=>sendUSB('status',deviceHost.status()));
 let unsavedRevealTask=null;
 handler('reveal-unsaved-editor',()=>{
  if(unsavedRevealTask)return unsavedRevealTask;
  if(!win||win.isDestroyed())return false;
  if(selfTest){log('unsaved-editor-test-request');return false;}
  const editor=win,priorTop=editor.isAlwaysOnTop();
  unsavedRevealTask=(async()=>{
   let focused=false;
   try{
    editor.setAlwaysOnTop(true);showEditor();
    // Let Windows process the actual z-order request before restoring
    // the normal topmost state. Only this explicit warning invocation.
    for(let i=0;i<10;i++){
     await new Promise(resolve=>setTimeout(resolve,40));
     if(editor.isDestroyed())return false;
     focused=editor.isFocused();
     if(focused&&i>=2)break;
     if(i===3&&!focused)editor.focus();
    }
   }finally{if(!editor.isDestroyed())editor.setAlwaysOnTop(priorTop);}
   if(editor.isDestroyed())return false;
   focused=editor.isFocused();
   if(!focused)editor.flashFrame(true);
   log('unsaved-editor-reveal',{focused});
   return focused;
  })().finally(()=>{unsavedRevealTask=null;});
  return unsavedRevealTask;
 });
 handler('device-sync',async(images,mode,live,token)=>{
  popTest?.page(token);
  if(externalPage===null)return deviceHost.sync(images,mode,live,token);
  if(token!==externalPage)return false;
  const composed=await externalRuntime.compose(token,images);
  if(composed.stale||token!==externalPage)return false;
  return deviceHost.sync(composed.images,mode,live,token);
 });
 handler('marquee-start',(...args)=>marqueeEncoder.start(...args));handler('marquee-append',(...args)=>marqueeEncoder.append(...args));handler('marquee-finish',id=>marqueeEncoder.finish(id));handler('marquee-abort',id=>marqueeEncoder.abort(id));
 handler('marquee-diagnostic',record=>{
   const {id,slot,cycle,format,data,ms}=record||{};
   if(!/^0[1-9]$/.test(id)||!Number.isInteger(slot)||slot<1||slot>13||!Number.isInteger(cycle)||cycle<0||cycle>3||!['png','gif'].includes(format)||typeof data!=='string'||data.length>24*1024*1024||!Number.isFinite(ms))throw Error('Invalid marquee diagnostic');
   const bytes=Buffer.from(data,'base64');
   const valid=format==='gif'?bytes.length>=14&&/^GIF8[79]a$/.test(bytes.subarray(0,6).toString())&&bytes.readUInt16LE(6)===196&&bytes.readUInt16LE(8)===196&&bytes.at(-1)===0x3b:bytes.length>=24&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&bytes.readUInt32BE(16)===196&&bytes.readUInt32BE(20)===196;
   if(!valid)throw Error('Invalid marquee diagnostic image');
   const dir=path.join(app.getPath('userData'),'diagnostics','github-marquee');fs.mkdirSync(dir,{recursive:true});
   const name='test-'+id+'-slot-'+slot+'-phase-'+cycle+'.'+format;fs.writeFileSync(path.join(dir,name),bytes);
   log('marquee-test-image',{id,slot,cycle,format,bytes:bytes.length,ms,sha256:require('node:crypto').createHash('sha256').update(bytes).digest('hex'),file:name});
   return true;
  });
  handler('device-sleep',()=>{popTest?.cancel('sleep');return deviceHost.sleep();});
 handler('device-display-info',()=>deviceHost.displayPolicy());
 let displaySave=Promise.resolve();
 handler('device-display-save',value=>{
  const next=validateDisplayPolicy(value);
  const save=displaySave.then(async()=>{
   const prior=deviceHost.displayPolicy(),tmp=displayFile+'.tmp';
   try{fs.writeFileSync(tmp,JSON.stringify(next));await deviceHost.setDisplayPolicy(next);fs.renameSync(tmp,displayFile);return next;}
   catch(e){try{fs.rmSync(tmp,{force:true});await deviceHost.setDisplayPolicy(prior);}catch{}throw e;}
  });
  displaySave=save.catch(()=>{});
  return save;
 });
 handler('device-brightness',value=>deviceHost.brightness(value));
 handler('device-adjust',(direction,count)=>deviceHost.adjust(direction,count));
 handler('pop-fusion-path',()=>findPopFusionPath());
 handler('pop-app-path-valid',file=>popAppPathValid(file));
 handler('choose-path',async kind=>{
  if(selfTest&&kind==='app'&&selfTestProgramPath)return selfTestProgramPath;
  const filters=kind==='pop-app'?[{name:'프로그램 EXE',extensions:['exe']}]:kind==='app'?[{name:'프로그램',extensions:['exe','lnk']}]:kind==='audio'?[{name:'오디오',extensions:['wav','mp3','flac','ogg','m4a','aac']}]:[];
  return pick(filters,kind==='folder'?['openDirectory']:['openFile']);
 });
 handler('native-drop-start',(id,rects,meta)=>{
  const types=Array.isArray(meta?.types)?meta.types.filter(t=>typeof t==='string').slice(0,32).map(t=>t.slice(0,128)):[];
  const virtualSource=meta?.virtualSource===true&&!types.includes('Files');
  const details={id,types,virtualSource,effectAllowed:typeof meta?.effectAllowed==='string'?meta.effectAllowed.slice(0,32):''};
  if(selfTest||process.platform!=='win32'||!win.isVisible()||win.isMinimized()){log('native-drop-start',{...details,accepted:false,reason:'window-unavailable'});return false;}
  const bounds=win.getContentBounds(),zoom=win.webContents.getZoomFactor();
  const physical=physicalSlots(rects,bounds,zoom,point=>screen.dipToScreenPoint(point));
  log('native-drop-slots',{...details,bounds,zoom,physical});
  if(!physical.length){log('native-drop-start',{...details,accepted:false,reason:'invalid-slots'});return false;}
  nativeDropHost.warm();const accepted=nativeDropHost.start(id,win.getNativeWindowHandle().readBigUInt64LE(0).toString(),physical,virtualSource);
  log('native-drop-start',{...details,accepted,ready:nativeDropHost.ready,active:nativeDropHost.active});return accepted;
 });
 ipcMain.on('ii:native-drop-cancel',(event,id)=>{if(win&&event.sender===win.webContents&&typeof id==='string')nativeDropHost.cancel(id);});
 handler('native-drop-warning',async()=>{if(selfTest||!win.isVisible())return false;const result=await dialog.showMessageBox(win,{type:'warning',title:'DeckForge II',message:'드래그 등록 불가',detail:'이 대상을 드래그로 등록할 수 없습니다. 프로그램을 직접 선택하여 등록하시겠습니까?',buttons:['취소','프로그램 열기'],cancelId:0,defaultId:1,noLink:true});return result.response===1;});
 handler('inspect-dropped-target',(filePath,allowAppId)=>windowsAction('inspect-dropped-target',{filePath,allowAppId:allowAppId===true}));
 handler('action',(name,args)=>{
  deviceHost?.traceProbeAction(name);
  if(!windowsAction)throw Error('기본 액션 초기화 중');
  return windowsAction(name,args);
 });
 handler('file',async()=>{const file=await pick([{name:'이미지',extensions:['png','jpg','jpeg','gif','webp']}]);if(!file)return null;const type=mime(file);if(!type)throw Error('지원하지 않는 이미지');const bytes=fs.readFileSync(file);saveUserImage(bytes,type,path.parse(file).name);log('file',{name:path.basename(file),type,bytes:bytes.length});return {name:path.basename(file),dataUrl:'data:'+type+';base64,'+bytes.toString('base64')};});
 handler('clipboard',async()=>{
  // Electron 44+ ClipboardItem API. Explicit button click, image formats only.
  const items=await clipboard.read();
  for(const mime of ['image/png','image/jpeg','image/webp','image/gif']){
   const item=items.find(entry=>entry.types.includes(mime));
   if(!item)continue;
   const blob=await item.getType(mime);
   const bytes=Buffer.from(await blob.arrayBuffer());
   if(!bytes.length)continue;
   saveUserImage(bytes,mime,'클립보드');
   log('clipboard-image',{mime,bytes:bytes.length});
   return 'data:'+mime+';base64,'+bytes.toString('base64');
  }
  log('clipboard-no-image');return null;
 });
 handler('packs',packs);
 handler('remove-user-image',filename=>removeUserImage(filename));
 handler('import-pack',async()=>{const f=await pick([{name:'아이콘팩',extensions:['zip','streamDeckIconPack','sdIconPack']}]);return f?register(f,false):null;});
 handler('import-folder',async()=>{const f=await pick([],['openDirectory']);return f?register(f,true):null;});
 handler('remove-pack',async id=>{const removed=await removePack(packFile,id);installedPacks=await readPacks(packFile);if(removed)await artwork.removeLibraryPack(id);return removed;});
 handler('export-pack',async(id,mode)=>{const pack=(await packs()).find(p=>p.id===id);if(!pack)throw Error('팩 없음');const r=await dialog.showSaveDialog(win,{defaultPath:pack.name+(mode==='pack'?'.streamDeckIconPack':mode==='zip'?'.zip':'')});if(r.canceled)return null;if(mode==='pack'){await fs.promises.writeFile(r.filePath,await encodeStandardPack(pack));return {count:pack.icons.length,path:r.filePath};}return exportIconImages(pack,r.filePath,mode);});
 handler('log',record=>{if(record&&typeof record==='object')log('renderer',record);});
 handler('export-log',async()=>{const r=await dialog.showSaveDialog(win,{defaultPath:'DeckForge-II-icon-lab.jsonl'});if(!r.canceled)fs.copyFileSync(logFile,r.filePath);return !r.canceled;});
 // Keep the compact startup window centered in the cursor monitor's work area.
 Menu.setApplicationMenu(null);
 const editorWindowState=()=>({alwaysOnTop:win.isAlwaysOnTop(),maximized:win.isMaximized()});
 const publishEditorWindowState=()=>{if(win&&!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('ii:editor-window-state',editorWindowState());};
 handler('editor-window-command',command=>{
  if(!['state','pin','minimize','maximize','close'].includes(command))throw Error('Invalid window command');
  if(!win||win.isDestroyed())return null;
  if(command==='pin')win.setAlwaysOnTop(!win.isAlwaysOnTop());
  if(command==='minimize')win.minimize();
  if(command==='maximize'){if(win.isMaximized())win.unmaximize();else win.maximize();}
  if(command==='close'){win.close();return null;}
  return editorWindowState();
 });
 const workArea=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
 const margin=18,usableWidth=Math.max(1,workArea.width-margin*2),usableHeight=Math.max(1,workArea.height-margin*2);
 const preferredHeight=900;
 const width=Math.min(980,usableWidth),height=Math.min(preferredHeight,usableHeight);
 const bounds={x:workArea.x+Math.max(0,Math.floor((workArea.width-width)/2)),y:workArea.y+Math.max(0,Math.floor((workArea.height-height)/2)),width,height};
 const windowTitle='DeckForge II '+app.getVersion()+' Beta';
 const appIcon=nativeImage.createFromPath(path.join(__dirname,'editor','assets','deckforge-app.png'));if(appIcon.isEmpty())throw Error('DeckForge application icon missing');
 win=new BrowserWindow({...bounds,icon:appIcon,title:windowTitle,frame:false,resizable:true,maximizable:true,minimizable:true,minWidth:Math.min(960,width),minHeight:Math.min(640,height),backgroundColor:'#292929',show:!selfTest,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 for(const event of ['maximize','unmaximize','restore','always-on-top-changed','show'])win.on(event,publishEditorWindowState);
 log('window-layout',{bounds:win.getBounds(),workArea,baseWidth:980,preferredHeight});
 // Verify the real startup geometry before enlarging the hidden test window
 // for the existing full-height interaction suite.
 if(selfTest){
  const {createBundledNodeResolver:resolveBundledNode,bundledNodeRoot:physicalNodeRoot}=require('./elgato/node-runtime.cjs');
  assert.equal(physicalNodeRoot(path.join(__dirname,'app.asar')),path.join(__dirname,'app.asar.unpacked','elgato-node'));
  const bundledNode=resolveBundledNode(physicalNodeRoot(__dirname));
  assert.equal(bundledNode(20).nodeMajor,20);assert.equal(bundledNode(24).nodeMajor,24);assert.throws(()=>bundledNode(22),/Unsupported declared/);
  assert.equal(typeof require('./elgato/fleet.cjs').ElgatoFleet,'function');
  assert.equal(typeof require('./elgato/mixed-routing.cjs').createMixedRouting,'function');
  console.log('ELGATO_BUNDLED_NODE_OK: exact official x64 Node 20 and 24, staged production modules');
  const actual=win.getBounds();assert.equal(actual.height,height,'Compact startup height');
  assert.equal(actual.width,width,'Compact startup width');
  assert(actual.x>=workArea.x&&actual.y>=workArea.y&&actual.x+actual.width<=workArea.x+workArea.width&&actual.y+actual.height<=workArea.y+workArea.height,'Startup fits work area');
  console.log('COMPACT_STARTUP_OK: '+JSON.stringify({actual,workArea}));
  win.setSize(980,preferredHeight);
 }
 windowsAction=require('./editor/lab-windows-actions.cjs')(win,log);
 if(selfTest){assert.equal(await windowsAction.probe(),true);console.log('II_NATIVE_INPUT_PACKAGED_OK: compiled helper launched and responded without OS input');}
 win.on('show',()=>nativeDropHost.warm());
 win.on('hide',()=>nativeDropHost.stop());
 for(const event of ['minimize','move','resize'])win.on(event,()=>nativeDropHost.cancel());
 win.on('closed',()=>nativeDropHost.stop());
 // Windows does not emit app.before-quit for system shutdown/restart/logoff.
 // Act only on the committed end-session event: a query can be cancelled.
 // Dispatch immediately. In isolated mode the worker writes the saved
 // sleep timer before releasing HID, without holding up Windows shutdown.
 if(process.platform==='win32')win.on('session-end',()=>{
  quitting=true;popTest?.cancel('session-end');
  try{if(deviceHost?.close)void deviceHost.close();else deviceHost?.detach();log('windows-session-end',{displayPolicy:deviceHost?.displayPolicy(),hasExternal:!!externalRuntime});}
  catch(e){log('windows-session-end-error',{message:String(e.message||e)});}
  if(!selfTest){
   try{if(externalRuntime)void Promise.resolve(externalRuntime.close()).catch(e=>log('external-close-error',{message:String(e?.message||e)}));}
   catch(e){log('external-close-error',{message:String(e?.message||e)});}
   stopBackgroundResources();
  }
 });
 win.webContents.on('render-process-gone',()=>{nativeDropHost.stop();popTest?.cancel('editor-gone');});
 if(!selfTest&&win.isVisible())nativeDropHost.warm();
 win.on('page-title-updated',event=>{event.preventDefault();win.setTitle(windowTitle);});
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.webContents.on('will-navigate',event=>event.preventDefault());
 win.webContents.on('console-message',(event,level,message,line,sourceId)=>{
  // Electron event details are the current API; tolerate the legacy numeric signature.
  const details=typeof level==='object'&&level!==null?level:typeof level==='number'?{level,message,lineNumber:line,sourceId}:event;
  if(details?.level==='error'||details?.level===3){
   const record={message:details.message,line:details.lineNumber,source:details.sourceId};
   log('console-error',record);if(selfTest)console.error('II_RENDERER_ERROR:',JSON.stringify(record));
  }
 });
 await win.loadFile(path.join(__dirname,'editor/index.html'));
 popTest=require('./pop-test/host.cjs').createPopTest({BrowserWindow,screen,ipcMain,escapeShortcut:globalShortcut,version:app.getVersion(),log,getStatus:()=>deviceHost.status(),guard:async()=>{if(quitting||!win||win.isDestroyed()||win.webContents.isDestroyed())return null;return win.webContents.executeJavaScript("(()=>{const token=window.D200XPageEntryToken?.();return token&&!window.D200XPageEntryPending?.()&&!window.D200XUnsavedWarning?.()&&window.iiUpdateSafe?.()?token:null;})()");}});
 win.on('focus',()=>popTest?.raise());win.on('always-on-top-changed',()=>popTest?.raise());
 ipcMain.handle('ii:pop-test-open',async(event,slot,knob,token)=>{
  checked(event);
  if(event.senderFrame!==win.webContents.mainFrame||quitting||!Number.isInteger(slot)||!(slot>=0&&slot<13||[14,15,19,20,21].includes(slot))||![1,2,3].includes(knob)||typeof token!=='string'||!token||token.length>256)return false;
  const s=deviceHost.status();if(!s.connected||s.paused||s.inputSuspended)return false;
  // A repeat of the owner LCD key closes before capturing or replacing the selection snapshot.
  if(popTest.closeFromTrigger(slot,16+knob,token))return 'closed';
  if(popTest.window)return false;
  // Freeze both the window below the cursor and the original foreground before POP opens.
  // No foreground fallback: a missing or own-process target must never receive key input.
  let foreground=null,originalForeground=null,appPath=null;
  try{originalForeground=await windowsAction.capturePopForeground();foreground=await windowsAction.capturePopTarget();}catch(error){log('pop-target-unavailable',{message:String(error.message||error)});}
  if(typeof foreground!=='string'||foreground.split(':')[1]===String(process.pid))foreground=null;
  if(foreground)try{appPath=await windowsAction.readPopTargetApp(foreground);}catch(error){log('pop-app-context-unavailable');}
  const activateTarget=async valid=>{
   if(!foreground||!originalForeground||!valid()||quitting)return false;
   if(await windowsAction.capturePopForeground()!==originalForeground||!valid())return false;
   if(foreground!==originalForeground&&await windowsAction.activatePopTarget(foreground,originalForeground,()=>{if(!valid()||quitting)throw Error('POP 대상 변경');})!==true)return false;
   return valid()&&!quitting&&await windowsAction.capturePopForeground()===foreground&&valid();
  };
  if(quitting||!win||win.isDestroyed()||win.webContents.isDestroyed())return false;
  const verifiedFusion=await verifiedPopFusionPath(appPath);
  if(quitting||!win||win.isDestroyed()||win.webContents.isDestroyed())return false;
  const current=await win.webContents.executeJavaScript('window.IIPopDisplaySnapshot?.('+slot+','+JSON.stringify(appPath)+','+JSON.stringify(verifiedFusion)+')');
  if(current?.token!==token||current.knob!==knob)return false;
  if(!Number.isSafeInteger(current.revision)||current.revision<1)return false;
  // Never persist the full path to the diagnostic log.
  log('pop-app-context',{slot,recognized:!!appPath,app:appPath?path.win32.basename(appPath):null,matched:current.matched===true});
  return popTest.open(16+knob,token,current.slots,async(selected,valid)=>{
   const s=deviceHost.status();
   if(quitting||!win||win.isDestroyed()||win.webContents.isDestroyed()||!s.connected||s.paused||s.inputSuspended)return false;
   // App-specific actions activate only the frozen target. Abort if foreground changed or Windows denies activation.
   let activated=false;
   if(current.matched===true||current.guardedSlots?.[selected]===true){try{if(!await activateTarget(valid))return false;activated=true;}catch{return false;}}
   const result=await win.webContents.executeJavaScript('window.IIPopExecuteSelection?.('+JSON.stringify(slot)+','+JSON.stringify(token)+','+JSON.stringify(knob)+','+JSON.stringify(current.revision)+','+JSON.stringify(selected)+')');
   if(result?.kind==='pop-fusion'){
    const report=ok=>{if(!quitting&&win&&!win.isDestroyed()&&!win.webContents.isDestroyed())void win.webContents.executeJavaScript('window.IIPopFusionResult?.('+JSON.stringify(current.revision)+','+ok+')').catch(()=>{});};
    try{
     if(!validPopFusionId(result.commandId)||!foreground||!valid()||quitting)throw Error('POP Fusion 대상 또는 명령 확인 필요');
     if(!activated&&!await activateTarget(valid))throw Error('POP 대상 활성화 실패');
     const readEndpoint=()=>selfTest?Promise.resolve({pid:1,port:12345}):readPopFusionDiscovery(fusionDiscoveryFile);
     const endpoint=await readEndpoint();
     if(!endpoint||String(endpoint.pid)!==foreground.split(':')[1])throw Error('활성 Fusion 창이 아닙니다.');
     const catalogue=await fusion.query(result.commandId);
     if(!catalogue.items.some(x=>x.id===result.commandId&&x.registered===true))throw Error('Fusion 명령 등록 확인 실패');
     const after=await readEndpoint();
     if(!after||after.pid!==endpoint.pid||after.port!==endpoint.port||await windowsAction.capturePopForeground()!==foreground||!valid()||quitting)throw Error('POP Fusion 대상이 변경되었습니다.');
     if(await fusion.run(result.commandId)!==true)throw Error('Fusion 명령 실행 실패');
     log('pop-fusion-result',{slot,selection:selected,ok:true});report(true);return true;
    }catch(error){log('pop-fusion-result',{slot,selection:selected,ok:false});report(false);return false;}
   }
   if(result?.kind!=='pop-hotkey'&&result?.kind!=='pop-text')return result;
   const isText=result.kind==='pop-text',eventName=isText?'pop-text-result':'pop-hotkey-result',callback=isText?'IIPopTextResult':'IIPopHotkeyResult';
   const report=ok=>{if(!quitting&&win&&!win.isDestroyed()&&!win.webContents.isDestroyed())void win.webContents.executeJavaScript('window.'+callback+'?.('+JSON.stringify(current.revision)+','+ok+')').catch(()=>{});};
   const before=()=>{if(!valid()||quitting)throw Error('POP 선택이 취소되었습니다.');};
   try{
    if(!valid()||quitting||!foreground)throw Error('POP 호출 대상 창이 없습니다.');
    if(!activated&&!await activateTarget(valid))throw Error('POP 대상 활성화 실패');
    const sent=isText?await windowsAction.sendPopText(result.text,result.enter,result.mode,foreground,before):await windowsAction.sendPopHotkey(result.keys,foreground,before);
    if(sent!==true)throw Error('POP 입력 실행 실패');
    log(eventName,{slot,selection:selected,ok:true});report(true);return true;
   }catch(error){log(eventName,{slot,selection:selected,ok:false,message:String(error.message||error)});report(false);return false;}
  },slot);
 });
 ipcMain.on('ii:pop-test-invalidate',event=>{if(win&&!win.isDestroyed()&&event.sender===win.webContents&&event.senderFrame===win.webContents.mainFrame)popTest?.cancel('editor-scope-or-dirty');});
 frontendApi=require('./frontend-api/server.cjs').createFrontendApi({WebSocketServer,ipcMain,editor:()=>win,userData:app.getPath('userData'),log});
 const frontendStart=frontendApi.start().catch(e=>{frontendApi?.close();frontendApi=null;log('frontend-api-start-error',{message:String(e.message||e)});return null;});
 win.webContents.on('render-process-gone',()=>frontendApi?.close());
 if(!selfTest){try{createTray();}catch(e){log('tray-error',{message:String(e.message||e)});}win.on('close',e=>{if(!quitting&&tray&&!tray.isDestroyed()){e.preventDefault();win.hide();}});if(startupOptions.autoConnect)void connectDevice();}
 metrics=setInterval(()=>log('process-metrics',{processes:app.getAppMetrics().map(x=>({type:x.type,cpu:x.cpu,memory:x.memory}))}),5000);
 if(selfTest){
  const run=async code=>{try{return await win.webContents.executeJavaScript(code);}catch(error){console.error('II_RENDERER_TEST_FAILED:',String(code).slice(0,500));throw error;}};
  const until=async code=>{for(let i=0;i<100;i++){if(await run(code))return;await new Promise(r=>setTimeout(r,100));}throw Error('timeout: '+code);};
  await until("document.querySelectorAll('#key-grid .ii-visual[data-sdk-type]').length===4");
  await until("document.title.startsWith('DeckForge II ')");
  assert.equal(win.getTitle(),windowTitle);
  assert.equal(await run('document.title'),windowTitle);
  assert.equal(await run('window.deckBridge.appVersion()'),app.getVersion());
  await until("document.getElementById('ii-window-version').textContent.endsWith(' Beta')");
  const chrome=await run(`(()=>{const bar=document.getElementById('ii-window-titlebar'),app=document.getElementById('app'),controls=[...bar.querySelectorAll('button')],r=bar.getBoundingClientRect(),a=app.getBoundingClientRect();return {ids:controls.map(b=>b.id),drag:getComputedStyle(bar).getPropertyValue('-webkit-app-region'),noDrag:controls.every(b=>getComputedStyle(b).getPropertyValue('-webkit-app-region')==='no-drag'),fits:a.top>=r.bottom&&a.bottom<=innerHeight+1,frame:getComputedStyle(document.body,'::after').borderTopWidth,pointer:getComputedStyle(document.body,'::after').pointerEvents};})()`);
  assert.deepEqual(chrome.ids,['ii-window-pin','ii-window-min','ii-window-max','ii-window-close']);assert.equal(chrome.drag,'drag');assert(chrome.noDrag&&chrome.fits);assert.equal(chrome.frame,'3px');assert.equal(chrome.pointer,'none');
  await run("document.getElementById('ii-window-pin').click()");await until("document.getElementById('ii-window-pin').getAttribute('aria-pressed')==='true'");assert(win.isAlwaysOnTop());
  await run("document.getElementById('ii-window-pin').click()");await until("document.getElementById('ii-window-pin').getAttribute('aria-pressed')==='false'");assert(!win.isAlwaysOnTop());
  assert(win.isMaximizable()&&win.isMinimizable()&&win.isResizable());
  console.log('II_EDITOR_TITLEBAR_OK: native drag region, four controls, pin state, overlay border and content fit');
  {
   const pop=await run(`(()=>{const a=DeckCore.createAction('pop-menu');a.settings.popKnob=2;a.pressActions={double:DeckCore.createAction('hotkey')};const saved=DeckCore.cleanAction(JSON.parse(JSON.stringify(a)));const bad=DeckCore.cleanAction({...a,settings:{popKnob:4}});return {type:saved.type,knob:saved.settings.popKnob,bad:bad.settings.popKnob,secondary:!!saved.pressActions,registered:window.iconLabSupports('pop-menu'),multi:MULTI_ALLOWED.includes('pop-menu'),secondaryAllowed:DeckCore.PRESS_ACTION_TYPES.includes('pop-menu'),plan:DeckCore.planAction(saved,0,1).kind,invalidSlot:window.IIPopTriggerSnapshot(13)===null};})()`);
   assert.deepEqual(pop,{type:'pop-menu',knob:2,bad:0,secondary:false,registered:true,multi:false,secondaryAllowed:false,plan:'pop-menu',invalidSlot:true});
   assert.equal(await run("window.deckBridge.popTestOpen(13,1,'ci-page')"),false);
   assert.equal(await run("window.deckBridge.popTestOpen(0,4,'ci-page')"),false);
   console.log('II_LCD_POP_REGISTRATION_OK: action ID, saved knob, no nesting, invalid slot and knob rejected');
   const popWarning=await run(`(()=>{const old=state,session=inspectorSession,tab=activePressTab;try{state=clone(state);state.selected=0;activePressTab='single';inspectorSession=null;currentPage()[0]=DeckCore.createAction('pop-menu');window.iconLabRunAction(0,'single');const d=document.querySelector('#ii-pop-knob-warning[open]');const result=!!d&&d.textContent.includes('노브');d?.close();return result;}finally{state=old;inspectorSession=session;activePressTab=tab;}})()`);
   assert.equal(popWarning,true);
   const sidePop=await run(`(()=>{const s=DeckCore.migrateState(clone(state)),binding=DeckCore.controlBinding(s,14);binding.down=DeckCore.makeSideAction({navigation:'pop-menu'});binding.down.settings.popKnob=2;return DeckCore.sideActionConfig(binding,14).navigation==='pop-menu';})()`);assert.equal(sidePop,true);
   const sideEditor=await run(`(()=>{const old=state,session=inspectorSession,tab=activePressTab,gesture=controlGesture;try{state=clone(state);state.selected=14;controlGesture='down';inspectorSession=null;DeckCore.controlBinding(state,14).down=DeckCore.makeSideAction({navigation:'pop-menu'});render();const b=document.querySelector('[data-side-pop-settings=down]');b?.click();const d=document.querySelector('dialog.ii-pop-inline[open]');const enabled=id=>{const e=document.querySelector('[data-action-id='+id+']');return !!e&&!e.disabled&&e.draggable;};const disabled=id=>{const e=document.querySelector('[data-action-id='+id+']');return !!e&&e.disabled&&!e.draggable;};const result={opened:!!d,timer:enabled('timer'),screenshot:enabled('screenshot'),nested:disabled('pop-menu'),multi:disabled('multi')};d?.close();window.IIPopInlineValidate();return result;}finally{document.querySelector('dialog.ii-pop-inline[open]')?.close();window.IIPopInlineValidate();state=old;inspectorSession=session;activePressTab=tab;controlGesture=gesture;render();}})()`);
   assert.deepEqual(sideEditor,{opened:true,timer:true,screenshot:true,nested:true,multi:true});


   const slots=await run(`(()=>{const a=DeckCore.createAction('pop-menu'),key=DeckCore.createAction('hotkey');key.title='복사';key.settings.keys='Ctrl+C';key.pressActions={double:DeckCore.createAction('text')};a.settings.popSlots=[key,DeckCore.createAction('pop-menu'),DeckCore.createAction('multi'),null,null,null,null,DeckCore.createAction('file-open'),key];const saved=DeckCore.cleanAction(JSON.parse(JSON.stringify(a)));const host=document.createElement('div');window.iconLabSpecialFields(host,saved);const list=host.querySelectorAll('[data-pop-slot]');const transfer=new DataTransfer();transfer.setData('application/x-d200x-action','text');list[3].dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));saved.settings.popSlots[3].title='메모';return {len:saved.settings.popSlots.length,types:saved.settings.popSlots.map(x=>x?.type||null),key:saved.settings.popSlots[0].settings.keys,secondary:!!saved.settings.popSlots[0].pressActions,title:saved.settings.popSlots[3].title,buttons:list.length,old:DeckCore.cleanAction({type:'pop-menu',settings:{popKnob:1}}).settings.popSlots.every(x=>x===null)};})()`);
   assert.deepEqual(slots,{len:8,types:['hotkey',null,null,'text',null,null,null,'file-open'],key:'Ctrl+C',secondary:false,title:'메모',buttons:8,old:true});
   const moved=await run(`(()=>{const draft=DeckCore.createAction('pop-menu'),host=document.createElement('div');window.iconLabSpecialFields(host,draft);const drop=(n,id)=>{const data=new DataTransfer();data.setData('application/x-d200x-action',id);host.querySelector('[data-pop-slot="'+n+'"]').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));};drop(0,'hotkey');drop(2,'pop-menu');const data=new DataTransfer();host.querySelector('[data-pop-slot="0"]').dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:data}));host.querySelector('[data-pop-slot="7"]').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));return {moved:draft.settings.popSlots[7]?.type,source:draft.settings.popSlots[0],rejected:draft.settings.popSlots[2],selector:host.querySelector('#ii-pop-slot-type').tagName};})()`);
   assert.deepEqual(moved,{moved:'hotkey',source:null,rejected:null,selector:'SPAN'});
   const gridReorder=await run(`(()=>{
    const originalState=state,saved=clone(state),oldInspector=inspectorSession,oldEditing=inspectorEditing,oldTab=activePressTab,oldGesture=controlGesture,oldKnob=knobTab;
    const stored=typeof window.deckBridge?.readProfile==='function'?window.deckBridge.readProfile():null;
    const raw=localStorage.getItem(STORAGE_KEY),backup=localStorage.getItem(STORAGE_KEY+'-pre-profiles-backup'),pending=backupPending;
    const mime='application/x-deckforge-grid-slot',selector=index=>'#key-grid .deck-key[data-index="'+index+'"]';
    const drag=(from,to)=>{
     const source=document.querySelector(selector(from)),target=document.querySelector(selector(to));
     if(!source||!target||!source.draggable)throw Error('Grid reorder source is not draggable: '+from);
     const data=new DataTransfer();source.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:data}));
     const started=Array.from(data.types).includes(mime),over=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:data});
     target.dispatchEvent(over);const accepted=over.defaultPrevented;
     target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));
     source.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:data}));
     return {started,accepted};
    };
    try{
     inspectorSession=null;inspectorEditing=false;activePressTab='single';
     state=DeckCore.migrateState(saved);state.page=0;state.folderPath=[];state.selected=0;
     while(state.pages[0].length<14)state.pages[0].push(null);
     state.pages[0][0]=DeckCore.createAction('hotkey');state.pages[0][0].settings.keys='Ctrl+C';
     state.pages[0][1]=DeckCore.createAction('text');state.pages[0][2]=null;
     state.pages[0][3]=DeckCore.createAction('website');state.pages[0][4]=null;
     state.pages[0][5]=DeckCore.createAction('website');state.pages[0][6]=null;state.pages[0][13]=null;
     state.pinned=Array.from({length:14},()=>null);state.pinned[4]=DeckCore.createAction('terminal');
     render();
     const swap=drag(0,1),swapped=swap.started&&swap.accepted&&state.pages[0][0]?.type==='text'&&state.pages[0][1]?.type==='hotkey'&&state.selected===1;
     const diskNow=typeof window.deckBridge?.readProfile==='function'?window.deckBridge.readProfile():{ok:true,state:JSON.parse(localStorage.getItem(STORAGE_KEY)||'null')},disk=diskNow?.ok&&diskNow.state?DeckCore.migrateState(diskNow.state):null;
     const persistedSwap=!!disk&&disk.pages[0][0]?.type==='text'&&disk.pages[0][1]?.type==='hotkey';
     const emptyDrag=drag(3,2),emptyMove=emptyDrag.started&&emptyDrag.accepted&&state.pages[0][2]?.type==='website'&&state.pages[0][3]===null;
     const pinDrag=drag(4,5),visible=DeckCore.visibleActions(state);
     const pinnedMove=pinDrag.started&&pinDrag.accepted&&visible[4]?.type==='website'&&visible[5]?.type==='terminal'&&
       state.pinned[4]===null&&state.pinned[5]?.type==='terminal'&&state.pages[0][4]?.type==='website'&&state.pages[0][5]===null;
     const wideSource=state.pages[0][0],wideTarget=state.pages[0][13],wideDrag=drag(0,13);
     const wideProtected=wideDrag.started&&!wideDrag.accepted&&state.pages[0][0]===wideSource&&state.pages[0][13]===wideTarget;
     const copySource=state.pages[0][0],copyData=new DataTransfer(),copyTarget=document.querySelector(selector(6));
     copyData.setData('application/x-d200x-action','hotkey');
     copyTarget.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:copyData}));
     copyTarget.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:copyData}));
     const externalCopy=state.pages[0][0]===copySource&&state.pages[0][6]?.type==='hotkey';
     const beforeDirty=JSON.stringify(state),source=document.querySelector(selector(0)),dirtyData=new DataTransfer();
     inspectorSession={dirty:true,snapshot:beforeDirty};
     const dirtyStart=new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dirtyData});source.dispatchEvent(dirtyStart);
     const dirtyBlocked=dirtyStart.defaultPrevented&&!Array.from(dirtyData.types).includes(mime)&&JSON.stringify(state)===beforeDirty;
     return {swapped,persistedSwap,emptyMove,pinnedMove,wideProtected,externalCopy,dirtyBlocked};
    }finally{
     state=originalState;inspectorSession=oldInspector;inspectorEditing=oldEditing;activePressTab=oldTab;controlGesture=oldGesture;knobTab=oldKnob;
     if(stored?.ok&&stored.state)window.deckBridge.writeProfile(stored.state);
     else{if(raw===null)localStorage.removeItem(STORAGE_KEY);else localStorage.setItem(STORAGE_KEY,raw);if(backup===null)localStorage.removeItem(STORAGE_KEY+'-pre-profiles-backup');else localStorage.setItem(STORAGE_KEY+'-pre-profiles-backup',backup);}
     backupPending=pending;pageVisitTracker.observe(state);render();
    }
   })()`);
   assert.deepEqual(gridReorder,{swapped:true,persistedSwap:true,emptyMove:true,pinnedMove:true,wideProtected:true,externalCopy:true,dirtyBlocked:true});
   console.log('II_GRID_BUTTON_REORDER_OK: POP slot swap semantics, empty target, pinned slot mapping, reserved wide slot, external action copy, dirty inspector guard and persistence');
   const visual=await run(`(()=>{const a=DeckCore.createAction('pop-menu'),key=DeckCore.createAction('hotkey');key.settings.stateTitles={first:{enabled:true,title:'복사',style:{size:16}},second:{enabled:false,title:'',style:{}}};key.settings.iconScales={first:90};key.settings.iconPositions={first:{x:3,y:5}};const c=document.createElement('canvas');key.settings.keyPressIcons={up:{kind:'file',value:c.toDataURL('image/png')}};a.settings.popSlots[0]=key;const b=DeckCore.cleanAction(JSON.parse(JSON.stringify(a))).settings.popSlots[0];return {title:b.settings.stateTitles.first.title,scale:b.settings.iconScales.first,pos:b.settings.iconPositions.first,icon:b.settings.keyPressIcons.up.kind};})()`);
   assert.deepEqual(visual,{title:'복사',scale:90,pos:{x:3,y:5},icon:'file'});
   const inline=await run(`(()=>{const saved=clone(state),session=inspectorSession,tab=activePressTab;try{state.selected=0;activePressTab='single';const root=DeckCore.createAction('pop-menu');root.settings.popKnob=1;root.settings.popSlots[0]=DeckCore.createAction('hotkey');currentPage()[0]=root;inspectorSession=null;render();const bounds=()=>{const rs=['#key-grid','#physical-controls','.page-controls'].map(q=>document.querySelector(q).getBoundingClientRect());return [Math.min(...rs.map(r=>r.left)),Math.min(...rs.map(r=>r.top)),Math.max(...rs.map(r=>r.right)),Math.max(...rs.map(r=>r.bottom))]};const before=bounds(),canvas=document.querySelector('#app>.work>.canvas'),c=canvas.getBoundingClientRect(),expected=[c.left+canvas.clientLeft+24,before[1],c.left+canvas.clientLeft+canvas.clientWidth-24,before[3]],lower=document.querySelector('#inspector').getBoundingClientRect();document.querySelector('#ii-action-settings').click();const d=document.querySelector('dialog.ii-pop-inline[open]');if(!d)throw Error('inline POP missing');const r=d.getBoundingClientRect(),after=document.querySelector('#inspector').getBoundingClientRect(),extra=Number.parseFloat(canvas.style.getPropertyValue('--ii-pop-extra'))||0;expected[3]+=extra;const slot=d.querySelector('[data-pop-slot="0"]');slot.click();const stable=slot===d.querySelector('[data-pop-slot="0"]');slot.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true}));const sub=document.querySelector('dialog.ordered-multi-dialog:modal');const doubleOpen=!!sub;sub?.close();sub?.remove();document.querySelector('#inspector #ii-action-settings').click();const sub2=document.querySelector('dialog.ordered-multi-dialog:modal');const lowerOpen=!!sub2;sub2?.close();sub2?.remove();const wheel=d.querySelector('.ii-pop-slots').getBoundingClientRect(),s0=slot.getBoundingClientRect(),s2=d.querySelector('[data-pop-slot="2"]').getBoundingClientRect();const ring=Math.abs(wheel.width-wheel.height)<=1&&Math.abs((s0.left+s0.width/2)-(wheel.left+wheel.width/2))<=2&&s2.left>s0.left&&s2.top>s0.top;const input=document.querySelector('#inspector .state-title-input');if(!input)throw Error('common title card missing');if(input.disabled)document.querySelector('#inspector .state-title-visible').click();input.value='복사';input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#inspector .state-title-style').click();const size=document.querySelector('#title-size');size.value='22';size.dispatchEvent(new Event('change',{bubbles:true}));const scale=document.querySelector('#inspector .ii-icon-scale');scale.value='110';scale.dispatchEvent(new Event('input',{bubbles:true}));const x=document.querySelector('#inspector .ii-icon-position-x');x.value='15';x.dispatchEvent(new Event('input',{bubbles:true}));const draft=window.IIPopInspectorItem(),art=document.createElement('canvas').toDataURL('image/png');applyStateIconData(draft,'press:up',art,inspectorSession);const isolated=!root.settings.popSlots[0].settings.stateTitles&&!root.settings.popSlots[0].settings.keyPressIcons;const target=window.IIPopInspectorItem();const result={stable,doubleOpen,lowerOpen,ring,geometry:[r.left,r.top,r.right,r.bottom].every((v,i)=>Math.abs(v-expected[i])<=1),chrome:!!d.querySelector('.ii-action-title #ii-pop-knob')&&[...d.querySelectorAll(':scope>.ii-pop-footer>button')].map(b=>b.textContent).join(',')==='취소,적용,확인',large:Math.abs(wheel.width-Math.min(Number.parseFloat(getComputedStyle(d).getPropertyValue('--ii-pop-wheel-size')),d.querySelector('.ii-pop-wheel-area').clientWidth,d.querySelector('.ii-pop-wheel-area').clientHeight))<=2,lower:Math.abs(lower.top+extra-after.top)<=2&&Math.abs(lower.width-after.width)<=1,nonmodal:!d.matches(':modal'),title:target.settings.stateTitles.first.title,style:target.settings.stateTitles.first.style.size,scale:target.settings.iconScales?.first,position:target.settings.iconPositions?.first?.x,hiddenDelete:[...document.querySelectorAll('#inspector .press-tabs-controls')].every(el=>getComputedStyle(el).display==='none'),icon:target.settings.keyPressIcons.up.kind,isolated,noDuplicate:!d.querySelector('#ii-pop-slot-title'),noRun:document.querySelector('#inspector .action-preview-test').disabled};window.IIPopInlineValidate();d.close();window.IIPopInlineValidate();return {...result,restored:!window.IIPopInspectorActive()&&!root.settings.popSlots[0].settings.stateTitles};}finally{document.querySelector('dialog.ii-pop-inline[open]')?.close();window.IIPopInlineValidate();state=saved;inspectorSession=session;activePressTab=tab;render();}})()`);
   assert.deepEqual(inline,{stable:true,doubleOpen:true,lowerOpen:true,ring:true,geometry:true,chrome:true,large:true,lower:true,nonmodal:true,title:'복사',style:22,scale:110,position:15,hiddenDelete:true,icon:'file',isolated:true,noDuplicate:true,noRun:true,restored:true});
   const popNative=await run(`(async()=>{const saved=clone(state),session=inspectorSession,tab=activePressTab,appPath=${JSON.stringify(process.execPath)};try{
    state.selected=0;activePressTab='single';const root=DeckCore.createAction('pop-menu');root.settings.popKnob=1;currentPage()[0]=root;inspectorSession=null;render();
    document.querySelector('#ii-action-settings').click();const d=document.querySelector('dialog.ii-pop-inline[open]'),slot=d.querySelector('[data-pop-slot="3"]'),data=new DataTransfer();
    const hover=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:data});slot.dispatchEvent(hover);
    const handled=await window.IIPopTestNativeDrop(3,appPath),item=window.IIPopInspectorItem();
    const result={hover:hover.defaultPrevented,handled,kind:item?.type,path:typeof item?.settings.app==='string'&&item.settings.app.toLowerCase()===appPath.toLowerCase(),title:!!item?.title,isolated:root.settings.popSlots[3]===null};
    d.close();window.IIPopInlineValidate();return {...result,cancelled:root.settings.popSlots[3]===null&&!window.IIPopInspectorActive()};
   }finally{document.querySelector('dialog.ii-pop-inline[open]')?.close();window.IIPopInlineValidate();state=saved;inspectorSession=session;activePressTab=tab;render();}})()`);
   assert.deepEqual(popNative,{hover:true,handled:true,kind:'open-app',path:true,title:true,isolated:true,cancelled:true});
   console.log('II_POP_NATIVE_DROP_OK: virtual hover, native result, actual EXE inspection, POP draft and cancel');
   const popFrame=await run(`(async()=>{const item=DeckCore.createAction('hotkey');item.settings.stateTitles={first:{enabled:true,title:'POP CI',style:{size:22,color:'#ffff00',align:'middle'}},second:{enabled:false,title:'',style:{}}};item.settings.iconScales={first:120};item.settings.iconPositions={first:{x:12,y:8}};const host=document.createElement('div'),menu=DeckCore.createAction('pop-menu');menu.settings.popSlots[0]=item;document.body.append(host);try{window.iconLabSpecialFields(host,menu);const saved=menu.settings.popSlots[0],visual=resolveStateTitle(saved,false,stateDisplayArtwork(saved,-1,true));const expected='data:image/png;base64,'+await window.prepareDeckKeyImage({...visual,keyPressAlternate:true},0,false).render();const image=host.querySelector('[data-pop-slot="0"] .ii-pop-slot-preview img');for(let i=0;i<100&&image&&!image.getAttribute('src');i++)await new Promise(resolve=>setTimeout(resolve,25));return {png:expected.startsWith('data:image/png;base64,'),same:image?.src===expected};}finally{host.remove();}})()`);
   assert.deepEqual(popFrame,{png:true,same:true});
   const popCommit=await run(`(async()=>{const saved=clone(state),session=inspectorSession,tab=activePressTab,gesture=controlGesture,readStored=()=>typeof window.deckBridge?.readProfile==='function'?window.deckBridge.readProfile():{ok:true,state:JSON.parse(localStorage.getItem(STORAGE_KEY)||'null')},stored=readStored(),raw=localStorage.getItem(STORAGE_KEY),backup=localStorage.getItem(STORAGE_KEY+'-pre-profiles-backup'),pending=backupPending;try{delete state.sharedPopMenu;state.selected=0;activePressTab='single';const root=DeckCore.createAction('pop-menu');root.settings.popKnob=1;root.settings.popSlots[0]=DeckCore.createAction('hotkey');root.settings.popSlots[1]=DeckCore.createAction('text');currentPage()[0]=root;const physical=DeckCore.controlBinding(state,14);physical.down=DeckCore.makeSideAction({navigation:'pop-menu'});physical.sideHold=DeckCore.makeSideAction({navigation:'pop-menu'});inspectorSession=null;render();document.querySelector('#ii-action-settings').click();const d=document.querySelector('dialog.ii-pop-inline[open]'),knob=d.querySelector('#ii-pop-knob'),press=label=>[...d.querySelectorAll(':scope>.ii-pop-footer>button')].find(b=>b.textContent===label).click(),setKnob=n=>{knob.value=String(n);knob.dispatchEvent(new Event('change',{bubbles:true}));},remove=n=>{d.querySelector('[data-pop-slot="'+n+'"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:100,clientY:100}));const menu=document.querySelector('.ii-pop-slot-menu');if(!menu)throw Error('POP slot context menu missing');menu.querySelector('button').click();};setKnob(2);remove(0);const draftOnly=DeckCore.sharedPopAction(state,root).settings.popSlots[0]?.type==='hotkey';press('적용');const applied=d.open&&window.IIPopInspectorActive()&&DeckCore.sharedPopAction(state,root).settings.popKnob===2&&DeckCore.sharedPopAction(state,root).settings.popSlots[0]===null&&!inspectorSession?.dirty;const disk=readStored(),diskState=disk.ok&&disk.state?DeckCore.migrateState(disk.state):null,onDisk=diskState?DeckCore.sharedPopAction(diskState,DeckCore.visibleActions(diskState)[0]):null;const persisted=disk.ok&&onDisk?.settings.popKnob===2&&onDisk.settings.popSlots[0]===null&&!disk.state.pages[0][0].settings.popSlots;const shared=[physical.down,physical.sideHold].every(a=>DeckCore.sharedPopAction(state,a).settings.popKnob===2&&DeckCore.sharedPopAction(state,a).settings.popSlots[0]===null&&!a.settings.popSlots);setKnob(3);remove(1);const independent=DeckCore.sharedPopAction(state,root).settings.popKnob===2&&DeckCore.sharedPopAction(state,root).settings.popSlots[1]?.type==='text';press('취소');window.IIPopInlineValidate();const cancelled=!d.open&&!window.IIPopInspectorActive()&&!document.querySelector('#inspector.ii-pop-slot-inspector')&&DeckCore.sharedPopAction(state,root).settings.popKnob===2&&DeckCore.sharedPopAction(state,root).settings.popSlots[1]?.type==='text';document.querySelector('#ii-action-settings').click();const again=document.querySelector('dialog.ii-pop-inline[open]');if(!again)throw Error('POP reopen after cancel failed: '+JSON.stringify({draftOnly,applied,persisted,independent,cancelled,active:window.IIPopInspectorActive(),dirty:inspectorSession?.dirty}));const k=again.querySelector('#ii-pop-knob');k.value='3';k.dispatchEvent(new Event('change',{bubbles:true}));[...again.querySelectorAll(':scope>.ii-pop-footer>button')].find(b=>b.textContent==='적용').click();k.value='1';k.dispatchEvent(new Event('change',{bubbles:true}));[...again.querySelectorAll(':scope>.ii-pop-footer>button')].find(b=>b.textContent==='확인').click();const confirmed=!again.open&&DeckCore.sharedPopAction(state,root).settings.popKnob===1&&!inspectorSession?.dirty;state.selected=14;controlGesture='hold';inspectorSession=null;render();document.querySelector('[data-side-pop-settings=hold]')?.click();const sideDialog=document.querySelector('dialog.ii-pop-inline[open]');if(!sideDialog)throw Error('side hold shared editor missing');const sideKnob=sideDialog.querySelector('#ii-pop-knob'),sideOpened=sideKnob.value==='1';sideKnob.value='3';sideKnob.dispatchEvent(new Event('change',{bubbles:true}));[...sideDialog.querySelectorAll(':scope>.ii-pop-footer>button')].find(b=>b.textContent==='확인').click();const sideSaved=DeckCore.sharedPopAction(state,root).settings.popKnob===3&&DeckCore.sharedPopAction(state,physical.down).settings.popKnob===3&&!sideDialog.open;return {draftOnly,applied,persisted,independent,cancelled,confirmed,shared,sideOpened,sideSaved};}finally{document.querySelector('dialog.ii-pop-inline[open]')?.close();window.IIPopInlineValidate();state=saved;inspectorSession=session;activePressTab=tab;controlGesture=gesture;if(typeof window.deckBridge?.writeProfile==='function'){if(stored?.ok&&stored.state)window.deckBridge.writeProfile(stored.state);}else{for(const [key,value] of [[STORAGE_KEY,raw],[STORAGE_KEY+'-pre-profiles-backup',backup]]){if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}backupPending=pending;}render();}})()`);
   assert.deepEqual(popCommit,{draftOnly:true,applied:true,persisted:true,independent:true,cancelled:true,confirmed:true,shared:true,sideOpened:true,sideSaved:true});
   console.log('II_POP_APPLY_CANCEL_OK: context-menu delete, applied profile storage, detached draft, cancel since last apply, repeated apply and confirm');
   const menus=await run(`(()=>{const a=DeckCore.createAction('pop-menu'),common=DeckCore.createAction('text'),specific=DeckCore.createAction('hotkey'),path='C:/CI/한글.exe';a.settings.popSlots[0]=common;a.settings.popMode='foreground';a.settings.popApps=[{path,slots:[specific,DeckCore.createAction('pop-menu')]},{path:'c:/ci/한글.EXE',slots:[common]},{path:'relative.exe',slots:[common]}];const saved=DeckCore.cleanAction(JSON.parse(JSON.stringify(a))),matched=DeckCore.selectPopMenu(saved,'c:/ci/한글.EXE'),fallback=DeckCore.selectPopMenu(saved,'D:/CI/한글.exe');const registered=saved.settings.popApps.length;const fixed=DeckCore.selectPopMenu({...saved,settings:{...saved.settings,popMode:'fixed'}},path);return {registered,matched:matched.matched,type:matched.items[0].type,invalid:matched.items[1],fallback:fallback.items[0].type,fixed:fixed.items[0].type,old:DeckCore.cleanAction({type:'pop-menu',settings:{popKnob:1}}).settings.popMode};})()`);
   assert.deepEqual(menus,{registered:1,matched:true,type:'hotkey',invalid:null,fallback:'text',fixed:'text',old:'fixed'});
   const paged=await run(`(()=>{const a=DeckCore.createAction('pop-menu'),b=DeckCore.createAction('text'),c=DeckCore.createAction('hotkey');a.settings.popSlots[0]=b;a.settings.popPages=[[c]];a.settings.popMode='foreground';a.settings.popApps=[{path:'C:/CI/App.exe',slots:[c],pages:[[b]]}];const copy=DeckCore.cleanAction(JSON.parse(JSON.stringify(a))),common=DeckCore.selectPopMenu(copy,null),app=DeckCore.selectPopMenu(copy,'c:/ci/app.exe');return {common:common.items.map(x=>x?.type||null).filter(Boolean),app:app.items.map(x=>x?.type||null).filter(Boolean),size:common.items.length,old:DeckCore.cleanAction({type:'pop-menu',settings:{popKnob:1}}).settings.popPages.length};})()`);
   assert.deepEqual(paged,{common:['text','hotkey'],app:['hotkey','text'],size:16,old:0});
   const fusionDefault=await run(`(()=>{const a=DeckCore.createAction('pop-menu'),b=DeckCore.createAction('text'),c=DeckCore.createAction('hotkey');a.settings.popApps=[{path:'C:/Autodesk/old/Fusion360.exe',slots:[b],pages:[[c]]}];const saved=DeckCore.cleanAction(a),old=DeckCore.selectPopMenu(saved,'C:/Autodesk/old/Fusion360.exe'),updated=DeckCore.selectPopMenu(saved,'C:/Autodesk/new/Fusion360.exe',true),unknown=DeckCore.selectPopMenu(saved,'C:/Other/Fusion360.exe');return {defaultMode:a.settings.popMode,legacy:saved.settings.popApps.length,old:old.items[0]?.type,updated:updated.items[8]?.type,unknown:unknown.matched,empty:DeckCore.cleanAction(DeckCore.createAction('pop-menu')).settings.popFusion.slots.length};})()`);
   assert.deepEqual(fusionDefault,{defaultMode:'foreground',legacy:0,old:'text',updated:'hotkey',unknown:false,empty:8});
   console.log('II_POP_FUSION_DEFAULT_OK: precreated menu, legacy content preserved, trusted updated path, unknown EXE rejected');
   console.log('II_POP_SLOT_EDITOR_OK: eight slots per page, independent common/app pages, legacy migration, drag assignment and movement, original wheel size within available space, shared inspector draft, common bitmap and cancellation');
  }
  {
   // Test the actual menu-building function, including disconnect/reconnect
   // without relying on a previously published menu object.
   const ready={connected:true,enabled:true,paused:false,inputSuspended:false};
   const down={connected:false,enabled:false,paused:false,inputSuspended:false};
   const cases=[[ready,'D200X 연결 해제'],[down,'D200X 연결'],[{...down,enabled:true},'D200X 연결 해제'],[ready,'D200X 연결 해제'],[{...ready,paused:true},'D200X 연결 해제'],[{...ready,inputSuspended:true},'D200X 연결 해제'],[ready,'D200X 연결 해제']];
   for(const [s,label] of cases){
    const menu=buildTrayMenu(s);
    assert.equal(menu.getMenuItemById('pop-knob-test'),null);
    assert.equal(menu.getMenuItemById('device-pause'),null);
    assert.equal(menu.getMenuItemById('device-connect').label,label);
    assert.deepEqual(menu.items.filter(item=>item.type!=='separator').map(item=>item.label),['편집기 열기',label,'종료']);
   }
   console.log('II_TRAY_RECONNECT_MENU_OK: simplified menu uses current device snapshot');
  }
  // A separate window/controller verifies the staged POP assets and real IPC.
  // The real USB host is never opened by this fixture.
  {
   const records=[],status={connected:true,paused:false,inputSuspended:false};
   const shortcuts=new Map(),escapeShortcut={isRegistered:key=>shortcuts.has(key),register:(key,fn)=>{if(shortcuts.has(key))return false;shortcuts.set(key,fn);return true;},unregister:key=>shortcuts.delete(key)};
   const probe=require('./pop-test/host.cjs').createPopTest({BrowserWindow,screen,ipcMain,escapeShortcut,version:app.getVersion(),log:(kind,value)=>records.push({kind,...value}),getStatus:()=>status,guard:async()=>'ci-pop-page',channel:'ii:pop-test-ci'});
   try{
    assert.equal(await probe.open(17,'stale-page'),false);
    assert.equal(await probe.open(17,'ci-pop-page'),true);
    const w=probe.window;assert(w.isVisible()&&!w.isFocusable()&&w.isMovable()&&w.isAlwaysOnTop());assert(shortcuts.has('Escape'));
    const read=()=>w.webContents.executeJavaScript("Number(document.querySelector('.slot.selected').dataset.slot)");
    assert.equal(await read(),0);
    const wheelDisabled=await w.webContents.executeJavaScript(`(()=>{const selected=()=>Number(document.querySelector('.slot.selected').dataset.slot),before=selected();const after=[];for(const target of [document.querySelector('[data-slot="0"]'),document.querySelector('.paged-hub'),document.querySelector('.wheel')])for(const deltaY of [120,-120]){target.dispatchEvent(new WheelEvent('wheel',{deltaY,bubbles:true,cancelable:true}));after.push(selected());}return after.every(i=>i===before);})()`);
    assert.equal(wheelDisabled,true);
    console.log('II_POP_MOUSE_WHEEL_DISABLED_OK: mouse wheel does not select; rotary input tested below');
    assert(!probe.input({index:18,state:3,kind:2}));assert(probe.input({index:17,state:3,kind:2}));
    for(let i=0;i<50&&await read()!==1;i++)await new Promise(r=>setTimeout(r,20));
    assert.equal(await read(),1);
    assert(probe.input({index:17,state:2,kind:2}));
    for(let i=0;i<50&&await read()!==0;i++)await new Promise(r=>setTimeout(r,20));
    assert.equal(await read(),0);
    assert(probe.input({index:17,state:1,kind:2}));assert(probe.input({index:17,state:0,kind:2}));
    for(let i=0;i<100&&probe.window;i++)await new Promise(r=>setTimeout(r,20));
    assert(!probe.window);assert(records.some(r=>r.kind==='pop-test-select'&&r.index===0));assert(!probe.input({index:17,state:3,kind:2}));
    assert.equal(await probe.open(18,'ci-pop-page',[{title:'복사',glyph:'⌨',image:null},...Array(7).fill(null)]),true);
    const displayed=()=>probe.window.webContents.executeJavaScript("document.querySelector('[data-slot=\"0\"]').lastElementChild.textContent==='복사'&&document.querySelector('[data-slot=\"1\"]').lastElementChild.textContent==='미등록'");
    for(let i=0;i<50&&!await displayed();i++)await new Promise(r=>setTimeout(r,20));assert(await displayed());probe.page('changed');assert(!probe.window);assert(!probe.input({index:18,state:3,kind:2}));
    assert.equal(await probe.open(19),true);probe.status({connected:false});assert(!probe.window);assert(!probe.input({index:19,state:3,kind:2}));
    const chosen=[],slots=[{title:'등록',glyph:'◎',image:null},...Array(7).fill(null)];
    status.connected=true;
    assert.equal(await probe.open(17,'ci-pop-page',slots,i=>chosen.push(i)),true);
    const select=()=>{assert(probe.input({index:17,state:1,kind:2}));assert(probe.input({index:17,state:0,kind:2}));};
    select();for(let i=0;i<100&&!chosen.length;i++)await new Promise(r=>setTimeout(r,20));
    assert.deepEqual(chosen,[0]);assert(!probe.window);
    assert.equal(await probe.open(17,'ci-pop-page',slots,i=>chosen.push(i)),true);
    assert(probe.input({index:17,state:3,kind:2}));
    for(let i=0;i<50&&await probe.window.webContents.executeJavaScript("Number(document.querySelector('.slot.selected').dataset.slot)")!==1;i++)await new Promise(r=>setTimeout(r,20));
    select();for(let i=0;i<100&&probe.window;i++)await new Promise(r=>setTimeout(r,20));assert(!probe.window);assert.deepEqual(chosen,[0]);
    assert.equal(await probe.open(17,'ci-pop-page',slots,i=>chosen.push(i)),true);probe.page('changed');assert(!probe.window);assert.deepEqual(chosen,[0]);
    assert(!shortcuts.has('Escape'));
    assert.equal(await probe.open(17,'ci-pop-page',slots,i=>chosen.push(i)),true);
    assert(shortcuts.has('Escape'));shortcuts.get('Escape')();
    assert(!probe.window&&!shortcuts.has('Escape'));assert.deepEqual(chosen,[0]);
    assert(!probe.input({index:17,state:3,kind:2}));
    const pageChosen=[],twoPages=[...slots,{title:'2번 페이지',glyph:'2',image:null},...Array(7).fill(null)];
    assert.equal(await probe.open(17,'ci-pop-page',twoPages,i=>pageChosen.push(i)),true);
    const readPage=()=>probe.window.webContents.executeJavaScript("document.getElementById('page-number').textContent");
    for(let i=0;i<50&&await readPage()!=='1/2';i++)await new Promise(r=>setTimeout(r,20));assert.equal(await readPage(),'1/2');
    await probe.window.webContents.executeJavaScript("document.getElementById('page-next').click()");
    assert.equal(await readPage(),'2/2');
    assert.equal(await probe.window.webContents.executeJavaScript("document.querySelector('[data-slot=\"0\"]').lastElementChild.textContent"),'2번 페이지');
    select();for(let i=0;i<100&&!pageChosen.length;i++)await new Promise(r=>setTimeout(r,20));assert.deepEqual(pageChosen,[8]);assert(!probe.window);
    console.log('II_POP_PAGES_OK: second page display and exact selection index');
    console.log('II_POP_ESCAPE_OK: non-focusable window, Escape registration and release, no execution');
    console.log('II_POP_KNOB_TEST_OK: staged window, rotary selection, one-shot confirm, empty slot, other input, page/disconnect cleanup');
   }finally{probe.dispose();}
  }
  const fonts=await run(`(async()=>{const family='DeckForge Pretendard',sample='한글 ABC 123 온도',weights=[];for(const w of [400,500,600,700]){const faces=await document.fonts.load(w+' 13px "'+family+'"',sample);weights.push(faces.some(f=>f.family.includes(family)&&f.status==='loaded'));}const symbols=[...document.fonts].filter(f=>f.family.includes('DeckForge Noto Symbols'));await Promise.all(symbols.map(f=>f.load()));const host=document.createElement('div');host.style.cssText='position:fixed;width:196px;height:196px;left:0;top:0;z-index:-1';document.body.append(host);try{const style={...DeckCore.TITLE,family:'default',visible:true};await window.iconLabPaint(host,{type:'ha-sensor',sensorDisplay:true,title:'온도',titleStyle:style,haRows:[{name:'실내 온도',value:'23 °C'}]},0,false);const name=host.querySelector('.ii-ha-readings span'),value=host.querySelector('.ii-ha-readings strong'),title=host.querySelector('.ii-label');const match=(e,w)=>!!e&&getComputedStyle(e).fontFamily.includes(family)&&getComputedStyle(e).fontWeight===String(w);const sensor=match(name,500)&&match(value,700)&&match(title,400);await window.iconLabPaint(host,{type:'github-multi',sensorDisplay:true,title:'CI',titleStyle:style,ghDisplay:{status:'빌드 성공',number:'#123',color:'#39D98A'}},0,false);return {weights,root:getComputedStyle(document.documentElement).fontFamily.includes(family),symbols:symbols.length===2&&symbols.every(f=>f.status==='loaded'),sensor,github:[...host.querySelectorAll('.ii-ha-readings strong')].length===2&&[...host.querySelectorAll('.ii-ha-readings strong')].every(e=>match(e,700))};}finally{host.remove();}})()`);
  assert.deepEqual(fonts,{weights:[true,true,true,true],root:true,symbols:true,sensor:true,github:true});
  console.log('II_EMBEDDED_FONT_RENDER_OK: real font faces, weights 400/500/600/700, HA, GitHub and default title');
  // Exercise the actual bridge and Files hover, without simulating physical OLE delivery.
  assert(fs.existsSync(nativeDropPath(path.join(__dirname,'editor'))),'Packaged native drop helper missing');
  const dropFixture=path.join(app.getPath('userData'),'II drop fixture.txt');
  fs.writeFileSync(dropFixture,'native drop fixture');
  const inspected=await run('window.deckBridge.inspectDroppedTarget('+JSON.stringify(dropFixture)+',false)');
  assert.equal(inspected.kind,'document');assert.equal(inspected.path,dropFixture);
  const dropBridge=await run("['droppedFilePath','nativeDropStart','nativeDropCancel','nativeDropWarning','onNativeDrop','inspectDroppedTarget'].every(k=>typeof window.deckBridge[k]==='function')");
  assert.equal(dropBridge,true);
  const dropHover=await run("(()=>{const d=new DataTransfer();d.items.add(new File(['x'],'test.txt'));const b=document.querySelector('#key-grid [data-index=\"4\"]');const e=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:d});b.dispatchEvent(e);const accepted=e.defaultPrevented;if(nativeGridDrag)clearNativeGridDrag(nativeGridDrag,true);return accepted;})()");
  assert.equal(dropHover,true);fs.rmSync(dropFixture,{force:true});
  const virtualHover=await run(`(()=>{const b=document.querySelector('#key-grid [data-index="4"]');const results=[];for(const type of ['', 'text/plain','application/x-deckforge-fusion-command','application/x-d200x-action']){const d=new DataTransfer();if(type)d.setData(type,'probe');const e=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:d});b.dispatchEvent(e);results.push({type,external:externalGridDrop(e),accepted:e.defaultPrevented});if(nativeGridDrag)clearNativeGridDrag(nativeGridDrag,true);}return results;})()`);
  assert.deepEqual(virtualHover.map(v=>v.external),[true,true,false,false]);assert.equal(virtualHover[0].accepted,true);assert.equal(virtualHover[1].accepted,true);
  console.log('II_VIRTUAL_DROP_HOVER_OK: empty and text-only external types accepted; internal action and Fusion excluded');
  console.log('II_NATIVE_DROP_BRIDGE_OK: packaged helper, ordinary file inspection, Files dragover, preload methods; physical OLE untested');
  // Exercise the exact empty-inspector render path and restore existing state.
  const brand=await run(`(()=>{const prev=state.selected;try{state.selected=null;renderInspector();const el=document.querySelector('#inspector.empty .ii-empty-brand');return {text:el?.textContent,src:el?.querySelector('img')?.getAttribute('src'),count:document.querySelectorAll('#inspector .ii-empty-brand').length,opacity:el?Number(getComputedStyle(el).opacity):null,width:el?.querySelector('img')?.getBoundingClientRect().width,height:el?.querySelector('img')?.getBoundingClientRect().height};}finally{state.selected=prev;renderInspector();}})()`);
  assert.deepEqual(brand,{text:'DeckForge II',src:'./assets/deckforge-app.png',count:1,opacity:.48,width:26,height:26});
  assert.equal(await run("!!document.querySelector('#inspector .ii-empty-brand')"),false);
  assert(!appIcon.isEmpty());
  console.log('DECKFORGE_BRAND_OK: original app icon, empty inspector only, no instruction, normal properties restored');
  const tabTest=await run(`(()=>{
   const buttons=[...document.querySelectorAll('.library-tabs button')],ids=()=>[...document.querySelectorAll('#library-list [data-action-id]')].map(e=>e.dataset.actionId);
   const names=buttons.map(b=>b.textContent),keyIds=ids();
   choose(16);const autoKnob=buttons[1].getAttribute('aria-pressed')==='true',knobIds=ids(),choices=actionSearchChoices().map(x=>x.id);
   buttons[0].click();const manual=buttons[0].getAttribute('aria-pressed')==='true';
   choose(0);const autoKey=buttons[0].getAttribute('aria-pressed')==='true';
   buttons[1].click();const manualKnob=buttons[1].getAttribute('aria-pressed')==='true';buttons[0].click();
   return {names,autoKnob,autoKey,manual,manualKnob,keyIds,knobIds,choices};
  })()`);
  assert.deepEqual(tabTest.names,['버튼','노브']);assert(tabTest.autoKnob&&tabTest.autoKey&&tabTest.manual&&tabTest.manualKnob);
  assert(tabTest.keyIds.includes('website')&&tabTest.keyIds.includes('system-volume'));
  assert(tabTest.knobIds.includes('system-volume')&&tabTest.knobIds.includes('system-scroll')&&tabTest.knobIds.includes('hotkey')&&!tabTest.knobIds.includes('website'));
  assert.deepEqual([...tabTest.choices].sort(),[...tabTest.knobIds].sort());
  console.log('II_ACTION_CONTROLLER_TABS_OK: button/knob catalogue, auto selection, manual switching and search choices');
  // Hit-test the actual rendered geometry, not a synthetic click addressed to the button.
  const categoryHitTest=async(selector)=>run(`(()=>{
   const header=[...document.querySelectorAll(${JSON.stringify(selector)})].find(h=>{const t=h.querySelector('.ii-group-title'),next=t.nextElementSibling;return next&&next.getBoundingClientRect().left-t.getBoundingClientRect().right>8;});
   if(!header)return {error:'No measurable empty title-right gap'};
   const title=header.querySelector('.ii-group-title'),scroll=document.getElementById('library-list'),oldScroll=scroll.scrollTop;
   header.scrollIntoView({block:'nearest'});const h=header.getBoundingClientRect(),t=title.getBoundingClientRect(),y=t.top+t.height/2;
   const range=document.createRange();range.selectNodeContents(title.lastElementChild);const text=range.getBoundingClientRect();
   const next=title.nextElementSibling.getBoundingClientRect();
   const left=document.elementFromPoint(t.left+1,y),end=document.elementFromPoint(text.right-1,y),blank=document.elementFromPoint((t.right+next.left)/2,y);
   const before=title.getAttribute('aria-expanded');
   left?.click();const leftToggles=title.getAttribute('aria-expanded')!==before;
   end?.click();const endToggles=title.getAttribute('aria-expanded')===before;
   blank?.click();const blankDoesNotToggle=title.getAttribute('aria-expanded')===before;
   scroll.scrollTop=oldScroll;
   return {leftToggles,endToggles,blankDoesNotToggle,leftAligned:Math.abs(h.left-t.left)<1,textEnd:Math.abs(t.right-text.right)<2,blankOutside:!title.contains(blank)};
  })()`);
  const categoryToggle=await categoryHitTest('#library-list .ii-category-header');
  assert.deepEqual(categoryToggle,{leftToggles:true,endToggles:true,blankDoesNotToggle:true,leftAligned:true,textEnd:true,blankOutside:true});console.log('CATEGORY_TITLE_CLICK_OK: left padding through text end only; empty right area excluded');
  const dbl=await run("(()=>{const api=window.IIEditorDoubleClick,old=api.get();api.save('properties');document.querySelector('#key-grid .deck-key[data-index=\"0\"]').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));const opened=!!document.querySelector('dialog.ii-action-dialog[open]');document.querySelector('dialog.ii-action-dialog[open] header button')?.click();api.save('none');document.querySelector('#key-grid .deck-key[data-index=\"0\"]').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));const disabled=!document.querySelector('dialog.ii-action-dialog[open]');api.save(old);return {opened,disabled};})()");
  assert.deepEqual(dbl,{opened:true,disabled:true});console.log('EDITOR_DOUBLE_CLICK_OK: properties and disabled modes');
  assert.equal(await run("!!document.querySelector('.ii-head')"),false);
  const builtins=await packs();
  for(const id of ['ii-test-animation','ii-iot-color','ii-iot-line','ii-logo'])assert(builtins.some(x=>x.id===id&&x.icons?.length>0),'Missing bundled icon pack: '+id);
  assert(!fs.readFileSync(logFile,'utf8').split('\n').filter(Boolean).map(JSON.parse).some(x=>x.kind==='pack-error'),'Bundled icon pack load error');
  console.log('BUNDLED_PACKS_OK: fixture and three bundled icon packs, no false missing-manifest error');

  assert.equal(await run("!!document.querySelector('.ii-note,#ii-device-message,#ii-device-connect,#ii-press-test,#ii-log,#ii-press-settings,#ii-settings')"),false);
  assert.equal(await run("document.querySelectorAll('#key-grid .deck-key').length"),14);
  assert.equal(await run("document.querySelectorAll('#key-grid .ii-visual[data-sdk-type=\"3\"]').length"),2);
  assert.equal(await run("document.querySelectorAll('#inspector .sdk-state-icon').length"),2);
  assert.equal(await run("document.querySelectorAll('#physical-controls .physical-control').length"),5);
  assert.equal(win.getBounds().width,980,'DeckForge I window width');
  const geometry=await run("(()=>{const inspector=document.getElementById('inspector').getBoundingClientRect();const cards=Array.from(document.querySelectorAll('#inspector .sdk-state-icon'),x=>x.getBoundingClientRect());const test=document.querySelector('#inspector .action-preview-test').getBoundingClientRect();return {viewport:innerHeight,inspectorBottom:inspector.bottom,cardBottom:Math.max(...cards.map(x=>x.bottom)),cardTop:Math.min(...cards.map(x=>x.top)),inspectorTop:inspector.top,testBottom:test.bottom,testHeight:test.height,bottomGap:inspector.bottom-Math.max(test.bottom,...cards.map(x=>x.bottom))};})()");
  assert(geometry.testHeight>0&&geometry.cardTop>=geometry.inspectorTop&&geometry.bottomGap>=20,JSON.stringify(geometry));
  const inspectorScroll=await run("(()=>{const e=document.getElementById('inspector');return {client:e.clientHeight,scroll:e.scrollHeight};})()");
  assert(inspectorScroll.scroll<=inspectorScroll.client+1,'Default icon inspector must fit: '+JSON.stringify(inspectorScroll));
  console.log('COMPACT_LAYOUT_OK: '+JSON.stringify({...geometry,inspectorScroll}));
  // Fixed title reserve: test the real DOM preview and Canvas, not just the constants.
  const titleReserveAudit=await run(`(async()=>{
    const host=document.createElement('div');host.style.cssText='position:fixed;left:0;top:0;width:196px;height:196px;z-index:-1';document.body.append(host);
    const art=document.createElement('canvas');art.width=art.height=196;const ac=art.getContext('2d');ac.fillStyle='#00ff00';ac.fillRect(0,0,196,196);
    const item={type:'website',title:'A',icon:{kind:'file',value:art.toDataURL('image/png')},titleStyle:{...DeckCore.TITLE,align:'bottom',size:14}};
    const screen=async v=>{await window.iconLabPaint(host,v,0,false);const img=host.querySelector('.ii-image'),label=host.querySelector('.ii-label'),r=img.getBoundingClientRect(),b=host.getBoundingClientRect();return {height:r.height,top:r.top-b.top,bottom:parseFloat(getComputedStyle(label).bottom),labelTop:parseFloat(getComputedStyle(label).top)};};
    const device=async v=>{const png=await window.renderDeckKeyImage(v,0,false),im=new Image();im.src='data:image/png;base64,'+png;await im.decode();const c=document.createElement('canvas');c.width=196;c.height=196;const ctx=c.getContext('2d');ctx.drawImage(im,0,0);const sample=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data);return {top:sample(30,10),edge:sample(30,145),below:sample(30,146),end:sample(30,195),titleBefore:sample(98,3),titleAfter:sample(98,8)};};
    try{
      const standard=await screen(item),large=await screen({...item,titleStyle:{...item.titleStyle,size:24}}),hidden=await screen({...item,titleStyle:{...item.titleStyle,visible:false}}),empty=await screen({...item,title:''}),middle=await screen({...item,titleStyle:{...item.titleStyle,align:'middle'}}),top=await screen({...item,titleStyle:{...item.titleStyle,align:'top'}});
      const bitmap=await device(item),largeBitmap=await device({...item,titleStyle:{...item.titleStyle,size:24}}),fullBitmap=await device({...item,title:''}),topBitmap=await device({...item,titleStyle:{...item.titleStyle,align:'top',backgroundEnabled:true,backgroundColor:'#ff0000',backgroundOpacity:100}});
      const excluded=['fusion-command','sd-plugin','indicator','wide-display','folder-back'].map(type=>window.iiTitleReserve({...item,type},0));
      return {standard,large,hidden,empty,middle,top,bitmap,largeBitmap,fullBitmap,topBitmap,excluded,wide:window.iiTitleReserve(item,13),marquee:window.iiTitleReserve({...item,titleStyle:{...item.titleStyle,marquee:true}},0)};
    }finally{host.remove();}
  })()`);
  const near=(a,b)=>Math.abs(a-b)<0.5;
  assert(near(titleReserveAudit.standard.height,146)&&near(titleReserveAudit.standard.top,0)&&near(titleReserveAudit.standard.bottom,5),JSON.stringify(titleReserveAudit));
  assert(near(titleReserveAudit.large.height,146)&&near(titleReserveAudit.large.bottom,5)&&near(titleReserveAudit.hidden.height,196)&&near(titleReserveAudit.empty.height,196)&&near(titleReserveAudit.middle.height,146)&&near(titleReserveAudit.middle.top,25)&&near(titleReserveAudit.top.height,146)&&near(titleReserveAudit.top.top,50),JSON.stringify(titleReserveAudit));
  assert.deepEqual(titleReserveAudit.bitmap.top,[0,255,0,255]);assert.deepEqual(titleReserveAudit.bitmap.edge,[0,255,0,255]);assert.deepEqual(titleReserveAudit.bitmap.below,[8,9,12,255]);assert.deepEqual(titleReserveAudit.largeBitmap.top,[0,255,0,255]);assert.deepEqual(titleReserveAudit.fullBitmap.end,[0,255,0,255]);
  assert(near(titleReserveAudit.top.labelTop,13.8)&&near(titleReserveAudit.middle.labelTop,98),JSON.stringify(titleReserveAudit));
  assert.deepEqual(titleReserveAudit.topBitmap.titleBefore,[8,9,12,255]);assert.deepEqual(titleReserveAudit.topBitmap.titleAfter,[255,0,0,255]);
  assert.deepEqual(titleReserveAudit.excluded,[0,0,0,0,0]);assert.equal(titleReserveAudit.wide,0);assert.equal(titleReserveAudit.marquee,50);
  console.log('II_FIXED_TITLE_RESERVE_OK: 146px art, 45+5px bottom title reserve, DOM/Canvas, large/hidden/empty/title alignment, protected layouts');
  const deckGeometry=await run(`(()=>{const canvas=document.querySelector('.canvas'),grid=document.querySelector('#key-grid'),key=grid.querySelector('.deck-key:not(.wide)'),r=key.getBoundingClientRect(),c=canvas.getBoundingClientRect(),g=grid.getBoundingClientRect(),s=getComputedStyle(grid);return {viewport:innerHeight,width:r.width,height:r.height,top:g.top-c.top,gap:parseFloat(s.columnGap)};})()`);
  const expectedEdge=Math.max(56,Math.min(80,deckGeometry.viewport*.11)),expectedGap=Math.max(7,Math.min(11,deckGeometry.viewport*.012));assert(Math.abs(deckGeometry.width-expectedEdge)<=1&&Math.abs(deckGeometry.height-expectedEdge)<=1&&Math.abs(deckGeometry.gap-expectedGap)<=1&&deckGeometry.top>=10&&deckGeometry.top<=18,'DeckForge II keypad geometry: '+JSON.stringify(deckGeometry));
  console.log('DECKFORGE_KEYPAD_SIZE_OK: '+JSON.stringify(deckGeometry));
  const wideBefore=await run("JSON.stringify(state.wideDisplay)");
  await run("state.wideDisplay.current='knobs';renderGrid([13]);true;");
  await until("document.querySelector('#key-grid .wide .ii-wide-preview')?.src.startsWith('data:image/png;base64,')===true");
  assert.equal(await run("!!document.querySelector('#key-grid .wide .deck-key-press-number')"),false);
  const wideKnobs=await run("window.D200XKnobInfo()");
  assert.equal(wideKnobs.length,3);
  await run("state.wideDisplay=JSON.parse("+JSON.stringify(wideBefore)+");renderGrid([13]);true;");
  console.log('WIDE_PREVIEW_OK: existing bitmap compositor, three knob descriptors, no ordinary key badge');
  const indicatorPreview=await run(`(async()=>{const host=document.createElement('div');host.style.cssText='position:absolute;width:80px;height:80px';document.body.append(host);try{const item=newAction('indicator'),visual=displayItem(item,0);await window.iconLabPaint(host,{...visual,indicatorNumber:'1'},0,false);const one=host.querySelector('.ii-image').src;await window.iconLabPaint(host,{...visual,indicatorNumber:'2'},0,false);return {changed:one!==host.querySelector('.ii-image').src,number:host.querySelector('.ii-visual').dataset.indicatorNumber};}finally{host.remove();}})()`);
  assert.deepEqual(indicatorPreview,{changed:true,number:'2'});console.log('INDICATOR_PREVIEW_OK: shared compositor and changing page number');
  const indicatorUI=await run("(()=>{const saved=clone(state);try{inspectorSession=null;currentPage()[0]=newAction('indicator');state.selected=0;render();const rows=[...document.querySelectorAll('#inspector .press-tab-tile')];const visible=rows.length===3&&rows.every(r=>r.getBoundingClientRect().height===46&&r.querySelector('input').disabled&&r.querySelector('input').checked)&&document.querySelectorAll('#inspector .ii-save-tile').length===1&&!document.querySelector('#inspector .indicator-fixed-bindings');showMenu(0,5,5);const pin=[...document.querySelectorAll('#key-menu button')].find(b=>b.textContent==='고정');pin?.click();const pinned=state.pinned[0]?.type==='indicator';showMenu(0,5,5);const deleteAll=[...document.querySelectorAll('#key-menu button')].some(b=>b.textContent==='모든 페이지의 고정 버튼 삭제');const unpin=[...document.querySelectorAll('#key-menu button')].find(b=>b.textContent==='고정 해제');unpin?.click();showMenu(0,5,5);const hiddenAfter=[...document.querySelectorAll('#key-menu button')].every(b=>b.textContent!=='모든 페이지의 고정 버튼 삭제');return {visible,pinned,deleteAll,hiddenAfter,unpinned:!state.pinned[0]&&currentPage()[0]?.type==='indicator'&&state.indicatorCommon.autoAdd===false};}finally{state=saved;inspectorSession=null;persist();render();}})()");
  assert.deepEqual(indicatorUI,{visible:true,pinned:true,deleteAll:true,hiddenAfter:true,unpinned:true});console.log('INDICATOR_PIN_GESTURES_OK: visible fixed gesture rows and context pin/unpin');
  assert(await run("document.querySelector('#profile-trigger').getBoundingClientRect().height>0&&document.querySelector('.page-controls').getBoundingClientRect().height>0&&document.querySelector('#key-grid .wide').getBoundingClientRect().width>0"));
  await run("document.querySelector('#inspector .state-title-input').value='SDK TEST';document.querySelector('#inspector .state-title-input').dispatchEvent(new Event('input',{bubbles:true}));");
  await until("document.querySelector('#key-grid .deck-key .ii-text')?.textContent==='SDK TEST'");
  await run("document.querySelector('#inspector .sdk-state-buttons button').click()");
  await until("Array.from(document.querySelectorAll('#icon-library .icon-group-title')).some(x=>x.textContent.includes('GIF 시험'))");
  assert.equal(await run("Array.from(document.querySelectorAll('#icon-library .icon-group-heading button')).filter(x=>['아이콘팩','ZIP','폴더'].includes(x.textContent.trim())).length"),0);
  assert.equal(await run("document.querySelectorAll('#icon-library .ii-icon-group-name').length>0"),true);
  const libraryGeometry=await run(`(()=>{const p=document.querySelector('#icon-library .icon-library-dialog'),r=p.getBoundingClientRect(),cards=[...document.querySelectorAll('#inspector .sdk-state-preview')].map(e=>e.getBoundingClientRect()),overlap=cards.some(c=>r.left<c.right&&r.right>c.left&&r.top<c.bottom&&r.bottom>c.top);return {count:cards.length,overlap,above:cards.every(c=>r.bottom<=c.top),cardGap:Math.round(Math.min(...[...document.querySelectorAll('#inspector .sdk-state-icon')].map(e=>e.getBoundingClientRect().top))-r.bottom),nonmodal:p.getAttribute('aria-modal')==='false',resize:getComputedStyle(p).resize,passThrough:getComputedStyle(document.getElementById('icon-library')).pointerEvents};})()`);
  assert.deepEqual(libraryGeometry,{count:2,overlap:false,above:true,cardGap:8,nonmodal:true,resize:'both',passThrough:'none'});
  console.log('ICON_LIBRARY_FLOATING_OK: bottom anchored 8px above both cards, nonmodal, movable heading and resizable panel');
  const footerAudit=await run(`(()=>{const footer=document.querySelector('#icon-library .icon-library-footer'),button=footer.querySelector('#ii-close-icon-library-footer'),before=JSON.stringify(state);const labels=[...footer.querySelectorAll('button')].map(e=>e.textContent);button.click();return {labels,hidden:document.getElementById('icon-library').hidden,unchanged:before===JSON.stringify(state),legacy:!!footer.querySelector('#icon-pack-check-updates,.icon-zoom')};})()`);
  assert.deepEqual(footerAudit,{labels:['닫기'],hidden:true,unchanged:true,legacy:false});
  await run("document.querySelector('#inspector .sdk-state-buttons button').click();true;");
  await until("!document.getElementById('icon-library').hidden");
  console.log('ICON_LIBRARY_FOOTER_OK: only close, retains selection, no legacy update or zoom');
  const cycle=await run("window.iiMarqueeGeometry(180,32,310)");assert(cycle.gap>80&&cycle.gap<180&&cycle.distance===310+cycle.gap);assert.equal(await run("window.iiMarqueeGeometry(180,32,100)"),null);
  console.log('II_LIBRARY_AND_MARQUEE_OK: export controls removed, shared gap shorter than viewport');
  assert(await run("Array.from(document.querySelectorAll('#icon-library .icon-group-title')).every(x=>!x.querySelector('.icon-group-count')&&x.parentElement.querySelectorAll('.icon-group-count').length===1&&x.title.includes(' · '))"));
  const packHeader=await run(`(()=>{const h=document.querySelector('#icon-library .icon-group-heading'),t=h.querySelector('.icon-group-title'),n=t.querySelector('.ii-icon-group-name'),a=t.querySelector('.icon-group-arrow'),c=h.querySelector('.icon-group-count'),r=h.getBoundingClientRect(),tr=t.getBoundingClientRect(),nr=n.getBoundingClientRect(),ar=a.getBoundingClientRect(),cr=c.getBoundingClientRect(),hit=(x,y)=>document.elementFromPoint(x,y)?.closest('.icon-group-title')===t;return {front:hit(tr.left+2,tr.top+tr.height/2),name:hit(nr.right-2,nr.top+nr.height/2),count:hit(cr.left+2,cr.top+cr.height/2),trailing:tr.right-nr.right,grip:h.querySelector('.ii-pack-grip')?.draggable===true};})()`);
  assert(packHeader.front&&packHeader.name&&!packHeader.count&&packHeader.trailing<=2&&packHeader.grip,JSON.stringify(packHeader));
  const packOrder=await run(`(()=>{const hs=[...document.querySelectorAll('#icon-library .icon-group-heading')];if(hs.length<2)return null;const old=localStorage.getItem('deckforge-ii-icon-pack-order-v1'),ids=()=>[...document.querySelectorAll('#icon-library .icon-group-heading')].map(x=>x.dataset.packId),before=ids(),grip=hs[1].querySelector('.ii-pack-grip'),dt=new DataTransfer();grip.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));const r=hs[0].getBoundingClientRect();hs[0].dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt,clientY:r.top+1}));const after=ids(),stored=JSON.parse(localStorage.getItem('deckforge-ii-icon-pack-order-v1'));renderIconLibrary();const restored=ids();if(old===null)localStorage.removeItem('deckforge-ii-icon-pack-order-v1');else localStorage.setItem('deckforge-ii-icon-pack-order-v1',old);renderIconLibrary();return {before,after,stored,restored};})()`);
  assert(packOrder&&packOrder.before[1]===packOrder.after[0]&&packOrder.stored[0]===packOrder.after[0]&&JSON.stringify(packOrder.after)===JSON.stringify(packOrder.restored),JSON.stringify(packOrder));
  console.log('ICON_PACK_ORDER_OK: independent count and drag handle, hit area and persisted order');
  await run("Array.from(document.querySelectorAll('#icon-library .icon-group-title')).find(x=>x.textContent.includes('GIF 시험')).click();true;");
  assert(await run("JSON.parse(localStorage.getItem('deckforge-ii-icon-pack-expanded-v1')).includes('ii-test-animation')"));
  await run("closeIconLibrary();expandedIconPacks.clear();document.querySelector('#inspector .sdk-state-buttons button').click();true;");
  await until("document.querySelector('#icon-library .icon-grid:not([hidden]) .icon-swatch')!==null");
  await run("Array.from(document.querySelectorAll('#icon-library .icon-group-title')).find(x=>x.textContent.includes('GIF 시험')).click();true;");
  assert(await run("!JSON.parse(localStorage.getItem('deckforge-ii-icon-pack-expanded-v1')).includes('ii-test-animation')"));
  await run("closeIconLibrary();document.querySelector('#inspector .sdk-state-buttons button').click();true;");
  await until("Array.from(document.querySelectorAll('#icon-library .icon-group-title')).some(x=>x.textContent.includes('GIF 시험'))");
  assert.equal(await run("document.querySelectorAll('#icon-library .icon-grid:not([hidden])').length"),0);
  console.log('ICON_PACK_EXPANSION_OK: compact header, persisted open and closed state across reopen');
  await run("Array.from(document.querySelectorAll('#icon-library .icon-group-title')).find(x=>x.textContent.includes('GIF 시험')).click();document.querySelector('#icon-library .icon-grid:not([hidden]) .icon-swatch').click()");
  await until("document.querySelector('#key-grid .deck-key .ii-visual')?.dataset.sdkType==='3'");
  assert.equal(await run("document.getElementById('icon-library').hidden"),false);
  await run("document.querySelector('#icon-library .icon-grid:not([hidden]) .icon-swatch').click();true;");
  await until("!document.getElementById('icon-library').hidden&&document.querySelector('#key-grid .deck-key .ii-visual')?.dataset.sdkType==='3'");
  await run("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));true;");
  assert.equal(await run("document.getElementById('icon-library').hidden"),true);
  console.log('ICON_LIBRARY_CONTINUOUS_OK: repeated selection keeps library open; Escape closes');
  // Exercise the original UI controls, not direct mutation of the renderer model.
  const first="#key-grid .deck-key:first-child";
  const computed=(selector,prop,expected)=>until("getComputedStyle(document.querySelector("+JSON.stringify(selector)+"))["+JSON.stringify(prop)+"]==="+JSON.stringify(expected));
  const text=first+" .ii-text", label=first+" .ii-label", image=first+" .ii-image";
  const originalGif=await run("document.querySelector("+JSON.stringify(image)+").src");
  const chooseTestColor=async(selector,choice,expected)=>{
   colorTestChoice=choice;
   await run("document.querySelector("+JSON.stringify(selector)+").click()");
   await until("document.querySelector("+JSON.stringify(selector)+").dataset.colorOpen!=='true'");
   assert.equal(await run("document.querySelector("+JSON.stringify(selector)+").value"),expected);
  };
  assert.equal(await run("document.querySelectorAll('#inspector input[type=color],#inspector .title-palette-open,#inspector #title-palette').length"),0);
  const keySelectors=['#inspector .sdk-state-icon:first-child .key-background-trigger','#inspector .sdk-state-icon:nth-child(2) .key-background-trigger'];
  const layout=await run(`Array.from(document.querySelectorAll('#inspector .sdk-state-icon')).map(card=>{const preview=card.querySelector('.sdk-state-preview'),row=card.querySelector('.key-background-control'),buttons=card.querySelector('.sdk-state-buttons'),p=preview.getBoundingClientRect(),r=row.getBoundingClientRect(),b=buttons.getBoundingClientRect(),c=card.getBoundingClientRect();return {outside:!preview.contains(row),below:r.top>=p.bottom,aligned:Math.abs(p.top-b.top)<=1,square:Math.abs(p.width-p.height)<=1,within:r.bottom<=c.bottom+1&&r.right<=c.right+1,buttons:buttons.children.length};})`);
  assert.equal(layout.length,2);assert(layout.every(x=>x.outside&&x.below&&x.aligned&&x.square&&x.within&&x.buttons===5),JSON.stringify(layout));
  console.log('KEY_BACKGROUND_LAYOUT_OK: controls below both square previews, five existing buttons aligned');
  const iconScaleAudit=await run(`(async()=>{
   const page=currentPage(),i=state.selected,original=page[i],session=inspectorSession,tab=activePressTab;
   const host=document.createElement('div');host.style.cssText='position:fixed;left:0;top:0;width:196px;height:196px;z-index:-1';document.body.append(host);
   const art=document.createElement('canvas');art.width=art.height=196;art.getContext('2d').fillStyle='#00ff00';art.getContext('2d').fillRect(0,0,196,196);
   try{
    const item=DeckCore.createAction('ha-toggle');item.icon={kind:'file',value:art.toDataURL('image/png')};item.title='A';page[i]=item;inspectorSession=null;activePressTab='single';renderInspector();
    const sliders=[...document.querySelectorAll('#inspector .ii-icon-scale')],buttons=[...document.querySelectorAll('#inspector .ii-icon-scale-value')];
    const originalValues=sliders.map(x=>x.value),ranges=sliders.map(x=>[x.min,x.max,x.step]),sameRow=sliders.every(x=>x.parentElement.contains(x.parentElement.querySelector('.key-background-toggle')));
    for(const [n,v] of [[0,50],[1,150]]){sliders[n].value=String(v);sliders[n].dispatchEvent(new Event('input',{bubbles:true}));}
    const stored=clone(item.settings.iconScales),saved=DeckCore.cleanAction(JSON.parse(JSON.stringify(item))).settings.iconScales;
    const states=[false,true].map(on=>window.iconLabHAVisual(item,on).iconScale);
    const screen=[];const pixels=[];for(const v of [50,80,100,120,150]){
     const sample={type:'website',title:'A',titleStyle:{...DeckCore.TITLE,align:'bottom'},icon:item.icon,iconScale:v};
     await window.iconLabPaint(host,sample,0,false);const img=host.querySelector('.ii-image'),label=host.querySelector('.ii-label');screen.push({height:img.getBoundingClientRect().height,bottom:parseFloat(getComputedStyle(label).bottom)});
     const png=await window.renderDeckKeyImage(sample,0,false),image=new Image();image.src='data:image/png;base64,'+png;await image.decode();const c=document.createElement('canvas');c.width=c.height=196;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);pixels.push([ctx.getImageData(30,10,1,1).data[1],ctx.getImageData(98,73,1,1).data[1],ctx.getImageData(30,146,1,1).data[1]]);
    }
    buttons[0].click();return {originalValues,ranges,sameRow,stored,saved,states,screen,pixels,reset:item.settings.iconScales.first,other:item.settings.iconScales.second,scroll:document.getElementById('inspector').scrollHeight-document.getElementById('inspector').clientHeight};
   }finally{host.remove();page[i]=original;inspectorSession=session;activePressTab=tab;renderInspector();}
  })()`);
  assert.deepEqual(iconScaleAudit.originalValues,['100','100']);assert.deepEqual(iconScaleAudit.ranges,[['50','150','1'],['50','150','1']]);assert(iconScaleAudit.sameRow);
  assert.deepEqual(iconScaleAudit.stored,{first:50,second:150});assert.deepEqual(iconScaleAudit.saved,iconScaleAudit.stored);assert.deepEqual(iconScaleAudit.states,[50,150]);
  assert(iconScaleAudit.screen.every((v,i)=>Math.abs(v.height-146*[.5,.8,1,1.2,1.5][i])<1&&Math.abs(v.bottom-5)<1),JSON.stringify(iconScaleAudit));
  assert.deepEqual(iconScaleAudit.pixels,[[9,255,9],[9,255,9],[255,255,9],[255,255,9],[255,255,9]]);assert.equal(iconScaleAudit.reset,100);assert.equal(iconScaleAudit.other,150);assert(iconScaleAudit.scroll<=1,JSON.stringify(iconScaleAudit));
  console.log('ICON_SCALE_II_OK: independent states, normalized settings, 50/80/100/120/150 DOM and Canvas, reset, existing row');
  const iconPositionAudit=await run(`(async()=>{
   const page=currentPage(),i=state.selected,original=page[i],session=inspectorSession,tab=activePressTab;
   const host=document.createElement('div');host.style.cssText='position:fixed;left:0;top:0;width:196px;height:196px;z-index:-1';document.body.append(host);
   const art=document.createElement('canvas');art.width=art.height=196;art.getContext('2d').fillStyle='#00ff00';art.getContext('2d').fillRect(0,0,196,196);
   try{
    const item=DeckCore.createAction('ha-toggle');item.icon={kind:'file',value:art.toDataURL('image/png')};item.title='A';page[i]=item;inspectorSession=null;activePressTab='single';renderInspector();
    const cards=[...document.querySelectorAll('#inspector .sdk-state-icon')],controls=cards.map(c=>[c.querySelector('.ii-icon-position-x'),c.querySelector('.ii-icon-position-y')]);
    const geometry=cards.map(c=>{const p=c.querySelector('.sdk-state-preview').getBoundingClientRect(),x=c.querySelector('.ii-icon-position-x').getBoundingClientRect(),y=c.querySelector('.ii-icon-position-y').getBoundingClientRect(),b=c.querySelector('.sdk-state-buttons').getBoundingClientRect(),r=c.querySelector('.key-background-control').getBoundingClientRect();return {square:Math.abs(p.width-p.height)<1,aligned:Math.abs(p.top-b.top)<1&&Math.abs(x.bottom-b.bottom)<1.5,axes:x.top>=p.bottom&&y.left>=p.right,footer:r.top>=x.bottom,width:b.width};});
    const initial=controls.map(pair=>pair.map(e=>e.value));const ranges=controls.flat().map(e=>[e.min,e.max,e.step]);
    for(const [n,axis,v] of [[0,0,20],[0,1,15],[1,0,-15],[1,1,-35]]){const e=controls[n][axis];e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));}
    const stored=clone(item.settings.iconPositions),saved=DeckCore.cleanAction(JSON.parse(JSON.stringify(item))).settings.iconPositions,states=[false,true].map(on=>window.iconLabHAVisual(item,on).iconPosition);
    const sample={type:'website',title:'A',titleStyle:{...DeckCore.TITLE,align:'bottom'},icon:item.icon,iconPosition:{x:20,y:40}};
    await window.iconLabPaint(host,sample,0,false);const img=host.querySelector('.ii-image'),label=host.querySelector('.ii-label'),rect=img.getBoundingClientRect(),box=host.getBoundingClientRect();
    const png=await window.renderDeckKeyImage(sample,0,false),im=new Image();im.src='data:image/png;base64,'+png;await im.decode();const c=document.createElement('canvas');c.width=c.height=196;const ctx=c.getContext('2d');ctx.drawImage(im,0,0);
    const pixels=[[60,10],[60,60],[60,170]].map(([x,y])=>ctx.getImageData(x,y,1,1).data[1]);
    controls[0][0].dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));const reset=clone(item.settings.iconPositions);
    return {initial,ranges,geometry,stored,saved,states,screen:[rect.left-box.left,rect.top-box.top,parseFloat(getComputedStyle(label).bottom)],pixels,reset,scroll:document.getElementById('inspector').scrollHeight-document.getElementById('inspector').clientHeight};
   }finally{host.remove();page[i]=original;inspectorSession=session;activePressTab=tab;renderInspector();}
  })()`);
  assert.deepEqual(iconPositionAudit.initial,[['0','-25'],['0','-25']]);assert(iconPositionAudit.ranges.every(r=>JSON.stringify(r)==='["-98","98","1"]'));
  assert(iconPositionAudit.geometry.every(g=>g.square&&g.aligned&&g.axes&&g.footer&&Math.abs(g.width-76)<=1),JSON.stringify(iconPositionAudit.geometry));
  assert.deepEqual(iconPositionAudit.stored,{first:{x:20,y:40},second:{x:-15,y:-10}});assert.deepEqual(iconPositionAudit.saved,iconPositionAudit.stored);assert.deepEqual(iconPositionAudit.states,[{x:20,y:40},{x:-15,y:-10}]);
  assert(iconPositionAudit.screen.every((n,i)=>Math.abs(n-[20,40,5][i])<1),JSON.stringify(iconPositionAudit.screen));assert.deepEqual(iconPositionAudit.pixels,[9,255,255]);
  assert.deepEqual(iconPositionAudit.reset,{first:{x:0,y:40},second:{x:-15,y:-10}});assert(iconPositionAudit.scroll<=1,JSON.stringify(iconPositionAudit));
  console.log('ICON_POSITION_II_OK: independent XY settings, square frame, aligned five buttons, title-band movement, reset, DOM and Canvas');
  const iconSnapAudit=await run(`(()=>{
    const page=currentPage(),i=state.selected,original=page[i],session=inspectorSession,tab=activePressTab;
    try{
      const item=DeckCore.createAction('ha-toggle');page[i]=item;inspectorSession=null;activePressTab='single';renderInspector();
      const cards=[...document.querySelectorAll('#inspector .sdk-state-icon')],first=cards[0],second=cards[1];
      const scale=first.querySelector('.ii-icon-scale'),x=first.querySelector('.ii-icon-position-x'),y=first.querySelector('.ii-icon-position-y');
      const other=second.querySelector('.ii-icon-position-x');
      const edit=(input,value,pointer=true)=>{
        if(pointer)input.dispatchEvent(new PointerEvent('pointerdown',{pointerId:7,button:0,bubbles:true}));
        input.value=String(value);input.dispatchEvent(new Event('input',{bubbles:true}));
        if(pointer)window.dispatchEvent(new PointerEvent('pointerup',{pointerId:7,bubbles:true}));
        return Number(input.value);
      };
      const results=[edit(scale,98),edit(scale,102),edit(scale,97),edit(scale,99,false),edit(x,-4),edit(x,5),edit(x,1,false),edit(y,-22),edit(y,4),edit(y,22),edit(y,-5),edit(y,-1,false),edit(other,3)];
      return {results,scales:clone(item.settings.iconScales),positions:clone(item.settings.iconPositions)};
    }finally{page[i]=original;inspectorSession=session;activePressTab=tab;renderInspector();}
  })()`);
  assert.deepEqual(iconSnapAudit.results,[100,100,97,99,0,5,1,-25,0,25,-5,-1,0]);assert.deepEqual(iconSnapAudit.scales,{first:99});assert.deepEqual(iconSnapAudit.positions,{first:{x:1,y:24}});
  console.log('ICON_CENTER_SNAP_II_OK: scale 100% ±2, X 0 and Y -25/0/25 ±4, pointer only, 1-unit keyboard and state isolation');
  for(const [index,selector] of keySelectors.entries()){
   const color=index===0?'#112233':'#445566';
   await chooseTestColor(selector,color,color);
   const checkbox=selector.replace('.key-background-trigger','.key-background-toggle');
   assert.equal(await run("document.querySelector("+JSON.stringify(checkbox)+").checked"),true);
   assert.equal(await run("document.querySelector("+JSON.stringify(checkbox)+").type"),'checkbox');
   assert(await run("!!document.querySelector("+JSON.stringify(selector)+").querySelector('svg')"),'original palette SVG missing');
   await chooseTestColor(selector,'cancel',color);
   await run("document.querySelector("+JSON.stringify(checkbox)+").click()");
   assert.equal(await run("document.querySelector("+JSON.stringify(checkbox)+").checked"),false);
   assert.equal(await run("document.querySelector("+JSON.stringify(selector)+").value"),color,'disabled background must retain chosen color');
  }
  await run("document.querySelector('#inspector .state-title-style').click()");
  await until("!document.querySelector('#title-style-popover').hidden");
  await chooseTestColor('#title-color','#abcdef','#abcdef');
  await chooseTestColor('#title-color','cancel','#abcdef');
  for(const n of ['DeckForgeColor.exe','deckforgecolor.EXE','DeckForge II.exe','Electron.exe'])assert(!isConflictingApp(n),n);
  for(const n of ['DeckForge.exe','UlanziDeck.exe','D200X Animation Test.exe'])assert(isConflictingApp(n),n);
  assert.equal(await run("document.querySelectorAll('#title-style-popover [data-style]:disabled,#title-style-popover #outline-width:disabled,#title-style-popover #title-background-enabled:disabled').length"),0);
  await run("document.querySelector('#title-style-popover [data-style=italic]').click();document.querySelector('#title-style-popover [data-style=underline]').click()");
  await computed(text,'fontStyle','italic');
  await computed(text,'textDecorationLine','underline');
  const set=async(id,value,event='input')=>run("(()=>{const el=document.getElementById("+JSON.stringify(id)+");el.value="+JSON.stringify(value)+";el.dispatchEvent(new Event("+JSON.stringify(event)+",{bubbles:true}));})()");
  await set('outline-width','thick','change');
  await set('outline-color','#ff0000');
  await computed(text,'webkitTextStrokeColor','rgb(255, 0, 0)');
  const stroke=await run("parseFloat(getComputedStyle(document.querySelector("+JSON.stringify(text)+")).webkitTextStrokeWidth)");
  assert(stroke>0);
  await set('outline-width','thin','change');
  await until("parseFloat(getComputedStyle(document.querySelector("+JSON.stringify(text)+")).webkitTextStrokeWidth)<"+stroke);
  await chooseTestColor('#outline-color','#00cc66','#00cc66');
  await computed(text,'webkitTextStrokeColor','rgb(0, 204, 102)');
  await run("document.getElementById('title-background-enabled').click()");
  await set('title-background-color','#123456');
  await set('title-background-opacity','35');
  await computed(text,'backgroundColor','rgba(18, 52, 86, 0.35)');
  await chooseTestColor('#title-background-color','#ff8800','#ff8800');
  await computed(text,'backgroundColor','rgba(255, 136, 0, 0.35)');
  await set('title-background-opacity','0');
  await computed(text,'backgroundColor','rgba(255, 136, 0, 0)');
  await set('title-background-opacity','100');
  await computed(text,'backgroundColor','rgb(255, 136, 0)');
  // Same original GIF bytes, no conversion or replacement during decoration.
  assert.equal(await run("document.querySelector("+JSON.stringify(image)+").src"),originalGif);
  assert.equal(await run("document.querySelector("+JSON.stringify(first+" .ii-visual")+").dataset.sdkType"),'3');
  await set('outline-width','none','change');await computed(text,'webkitTextStrokeWidth','0px');
  await run("document.getElementById('title-background-enabled').click()");
  await computed(text,'backgroundColor','rgba(0, 0, 0, 0)');
  await run("document.querySelector('#title-style-popover [data-style=italic]').click();document.querySelector('#title-style-popover [data-style=underline]').click()");
  await computed(text,'fontStyle','normal');await computed(text,'textDecorationLine','none');
  // Exercise real OS clipboard write/read and the same button used by the user.
  const uri=await run("(()=>{const c=document.createElement('canvas');c.width=c.height=32;const x=c.getContext('2d');x.fillStyle='#fc3420';x.fillRect(0,0,32,32);return c.toDataURL('image/png');})()");
  await clipboard.write([new ClipboardItem({'image/png':new Blob([Buffer.from(uri.split(',')[1],'base64')],{type:'image/png'})})]);
  const clipUri=await run("window.deckBridge.readClipboardImage()");assert.match(clipUri,/^data:image\/png;base64,/);
  const originalBytes=Buffer.from(clipUri.split(',')[1],'base64'),firstImage=userImagePack();
  assert.equal(firstImage.icons.length,1);assert.equal(firstImage.icons[0].image,clipUri);
  assert.equal(saveUserImage(originalBytes,'image/png','duplicate-file'),firstImage.icons[0].filename);
  assert.equal(userImagePack().icons.length,1);
  const extra=saveUserImage(Buffer.from(gifUri.split(',')[1],'base64'),'image/gif','original-animation');
  assert.equal(userImagePack().icons.length,2);assert(fs.readFileSync(path.join(userImageDir(),extra)).equals(Buffer.from(gifUri.split(',')[1],'base64')));
  assert.equal(removeUserImage('../outside.png'),false);assert.equal(removeUserImage(extra),true);
  assert.equal((await packs()).find(p=>p.id===userImageId).icons.length,1);
  console.log('USER_IMAGE_ARCHIVE_OK: clipboard original, duplicate file, original GIF, safe individual removal');
  await run("document.querySelector('#inspector .sdk-state-style')?.click();document.querySelector('#inspector .sdk-state-buttons button:nth-child(3)').click()");
  await until("document.querySelector("+JSON.stringify(first+" .ii-visual")+").dataset.sdkType==='1'");
  await clipboard.writeText('icon lab no-image test');
  assert.equal(await run("window.deckBridge.readClipboardImage()"),null);
  console.log('ICON_LAB_SMOKE_OK: four keys, real SDK state, GIF, title change, library apply, italic, underline, outline, Qt color selection, title background alpha, real clipboard');
  // Check common action settings modal (no live Windows input on CI).
  await run("document.querySelector('#ii-action-settings').click()");
  await until("!!document.querySelector('dialog.ii-action-dialog')");
  assert.equal(await run("document.querySelector('dialog.ii-action-dialog[open] .ii-action-title strong').textContent"),'단축키');
  assert.equal(await run("document.querySelector('dialog.ii-action-dialog[open] .sdk-state-preview')===null"),true);
  await run("document.querySelector('dialog.ii-action-dialog[open] .ii-action-title button').click()");
  await until("!document.querySelector('dialog.ii-action-dialog')");
  assert.equal(await run("document.querySelectorAll('#inspector .sdk-state-icon').length"),2);
  // Verify catalogue and every enabled action's modal through UI handlers.
  await run("document.querySelector('#inspector .inspector-save')?.click()");
  assert(await run("document.querySelector('.library').getBoundingClientRect().left>document.querySelector('.work').getBoundingClientRect().left"));
  assert(await run("document.querySelectorAll('.ii-library-action:not(:disabled)').length>=40"));
  // The library integration buttons are outside all property/settings dialogs.
  const libraryAudit=await run(`(()=>{const buttons=Array.from(document.querySelectorAll('#app>.library .ii-integration-gear,#app>.library .ii-fusion-manager-button'));const lum=s=>s.match(/\\d+/g).slice(0,3).map(Number).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);return buttons.map(b=>{const s=getComputedStyle(b),a=lum(s.color),c=lum(s.backgroundColor);return {name:b.getAttribute('aria-label')||b.textContent,contrast:(Math.max(a,c)+.05)/(Math.min(a,c)+.05),dark:c<.2};});})()`);
  assert.equal(libraryAudit.length,3);
  assert(libraryAudit.every(x=>x.dark&&x.contrast>=4.5),'Library integration controls: '+JSON.stringify(libraryAudit));
  console.log('LIBRARY_INTEGRATION_CONTRAST_OK: '+JSON.stringify(libraryAudit));
  const categoryAudit=await run(`(()=>{const headers=[...document.querySelectorAll('.ii-category-header')];const colors=[...document.querySelectorAll('.ii-action-category')].map(e=>({name:e.dataset.category,color:getComputedStyle(e).getPropertyValue('--ii-category-icon').trim()}));return {headers:headers.map(e=>getComputedStyle(e).backgroundColor),heights:headers.map(e=>e.getBoundingClientRect().height),colors,grips:document.querySelectorAll('.ii-category-grip').length};})()`);
  assert.equal(categoryAudit.grips,13);assert.equal(categoryAudit.colors.length,13);assert(!categoryAudit.colors.some(x=>x.name==='GitHub 마퀴 검증'));assert(categoryAudit.colors.some(x=>x.name==='POP 메뉴'));assert.equal(new Set(categoryAudit.headers).size,1);assert.equal(new Set(categoryAudit.heights).size,1);assert.equal(new Set(categoryAudit.colors.map(x=>x.color)).size,13);
  const contrast=(fg,bg)=>{const lum=hex=>hex.replace('#','').match(/../g).map(s=>parseInt(s,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((s,n,i)=>s+n*[.2126,.7152,.0722][i],0);const x=lum(fg),y=lum(bg);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
  assert(categoryAudit.colors.every(x=>contrast(x.color,'#39434f')>=4.5),'Category icon contrast: '+JSON.stringify(categoryAudit.colors));
  const reordered=await run(`(()=>{const prior=window.IIActionCategories.order();const grips=document.querySelectorAll('.ii-category-grip');grips[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,bubbles:true}));const next=window.IIActionCategories.order();const stored=JSON.parse(localStorage.getItem('deckforge-ii-action-category-order-v1'));window.iconLabRenderLibrary();const rendered=[...document.querySelectorAll('.ii-action-category')].map(e=>e.dataset.category);window.IIActionCategories.reset();return {prior,next,stored,rendered,reset:window.IIActionCategories.order()};})()`);
  assert.equal(reordered.next[0],reordered.prior[1]);assert.equal(reordered.next[1],reordered.prior[0]);assert.deepEqual(reordered.next,reordered.stored);assert.deepEqual(reordered.next,reordered.rendered);assert.deepEqual(reordered.prior,reordered.reset);
  console.log('CATEGORY_ORDER_AND_ICON_CONTRAST_OK: 13 headers, saved ordering, reset, icon contrast');

  // Unconfigured HA is visible; assignment opens shared settings and cancellation keeps the key.
  await run("document.querySelector('[data-action-id=ha-toggle]').click()");
  await until("!!document.querySelector('#ii-settings-dialog[open] #ii-ha-url')");
  await run("document.querySelector('#ii-settings-dialog header button').click()");
  await until("!document.querySelector('#ii-settings-dialog')");
  assert.equal(await run("document.querySelector('.ii-action-controls strong')?.dataset.actionType"),'ha-toggle');
  const tiles=await run("Array.from(document.querySelectorAll('#inspector .press-tabs-grid>.press-tab-tile,#inspector .press-tabs-grid>.ii-save-tile'),e=>({width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}))");
  assert.equal(tiles.length,4);assert(tiles.every(x=>Math.abs(x.width-tiles[0].width)<=1&&Math.abs(x.height-tiles[0].height)<=1),JSON.stringify(tiles));
  assert(await run("!!document.querySelector('#inspector .ii-current-action-icon svg')||!!document.querySelector('#inspector .ii-current-action-icon img')||!!document.querySelector('#inspector .ii-current-action-icon').textContent"));
  console.log('BETA_INSPECTOR_TILES_OK: four equal tiles and action icon');
  // Use a detached draft copy for layout tests; restore the original model.
  const gestureLayout=await run(`(()=>{
   const page=currentPage(),i=state.selected,original=page[i],oldSession=inspectorSession,oldTab=activePressTab;
   const read=()=>{const root=document.getElementById('inspector'),heading=root.querySelector(':scope>.ii-action-controls'),toolbar=root.querySelector(':scope>.action-layout-toolbar'),visual=root.querySelector(':scope>.ii-icon-outline'),h=heading?.getBoundingClientRect(),t=toolbar?.getBoundingClientRect(),v=visual?.getBoundingClientRect();return {name:heading?.querySelector('strong')?.textContent,disabled:heading?.querySelector('#ii-action-settings')?.disabled,heading:h?.height,toolbar:t?.height,top:h?.top,visualTop:v?.top,ordered:!!(h&&t&&v&&h.bottom<=t.top+1&&t.bottom<=v.top+1),tiles:toolbar?.querySelectorAll('.press-tab-tile,.ii-save-tile').length,visible:!!(h?.height&&t?.height&&v?.height),scroll:root.scrollHeight-root.clientHeight,emptyFooterHeight:root.querySelector(':scope>.press-tabs-controls')?.getBoundingClientRect().height??null,emptyDeleteDisabled:root.querySelector(':scope>.press-tabs-controls>.press-tab-delete')?.disabled??null};};
   try{
    const sample=DeckCore.createAction('hotkey');pressEnsureMeta(sample);sample.pressActions={double:null,hold:null};page[i]=sample;inspectorSession=null;activePressTab='single';renderInspector();const single=read();
    activePressTab='double';renderInspector();const emptyDouble=read();
    activePressTab='hold';renderInspector();const emptyHold=read();
    sample.pressActions.double=DeckCore.createAction('website');sample.pressActions.hold=DeckCore.createAction('text');sample.pressMeta.enabled.double=true;sample.pressMeta.enabled.hold=true;
    activePressTab='double';renderInspector();const double=read();
    activePressTab='hold';renderInspector();const hold=read();
    return [single,emptyDouble,emptyHold,double,hold];
   }finally{page[i]=original;inspectorSession=oldSession;activePressTab=oldTab;renderInspector();}
  })()`);
  assert.deepEqual(gestureLayout.map(x=>x.name),['단축키','미등록 액션','미등록 액션',await run("ACTIONS.get('website').label"),await run("ACTIONS.get('text').label")]);
  assert.deepEqual(gestureLayout.map(x=>x.disabled),[false,true,true,false,false]);
  assert(gestureLayout.every(x=>x.visible&&x.ordered&&x.tiles===4&&Math.abs(x.heading-gestureLayout[0].heading)<=1&&Math.abs(x.toolbar-gestureLayout[0].toolbar)<=1),JSON.stringify(gestureLayout));
  console.log('PRESS_INSPECTOR_HEADER_OK: consistent heading, edit button, four tiles and icon region across assigned/empty single/double/hold');
  for(const x of gestureLayout.slice(1,3))assert(x.emptyDeleteDisabled===true&&x.emptyFooterHeight===0&&x.scroll<=1,'Empty gesture inspector overflow: '+JSON.stringify(x));
  const haLockedAudit=await run(`(()=>{
   const page=currentPage(),i=state.selected,original=page[i],oldSession=inspectorSession,oldTab=activePressTab;
   try{return ['ha-toggle','ha-sensor','ha-other'].map(type=>{
    const item=DeckCore.createAction(type);pressEnsureMeta(item);item.pressActions={double:DeckCore.createAction('website'),hold:DeckCore.createAction('text')};page[i]=item;inspectorSession=null;activePressTab='hold';renderInspector();
    const root=document.getElementById('inspector'),tiles=[...root.querySelectorAll('.press-tab-tile')],before=JSON.stringify(item);
    for(const tile of tiles.slice(1)){tile.click();tile.querySelector('button').click();tile.querySelector('input').click();tile.querySelector('input').dispatchEvent(new Event('change',{bubbles:true}));}
    const blocked=!setPressSlot(i,'double',DeckCore.createAction('text'))&&!setPressSlot(i,'hold',DeckCore.createAction('text'));
    return {type,selected:activePressTab,blocked,unchanged:before===JSON.stringify(item),hiddenSlots:!pressSlotAction(item,'double')&&!pressSlotAction(item,'hold'),single:!tiles[0].querySelector('button').disabled,locked:tiles.length===3&&tiles.slice(1).every(t=>t.getAttribute('aria-disabled')==='true'&&!t.classList.contains('selected')&&t.querySelector('button').disabled&&t.querySelector('input').disabled&&getComputedStyle(t).cursor==='default'&&Number(getComputedStyle(t).opacity)<.6&&!t.querySelector('input').title),scroll:root.scrollHeight-root.clientHeight};
   });}finally{page[i]=original;inspectorSession=oldSession;activePressTab=oldTab;renderInspector();}
  })()`);
  assert(haLockedAudit.every(x=>x.selected==='single'&&x.blocked&&x.unchanged&&x.hiddenSlots&&x.single&&x.locked&&x.scroll<=1),JSON.stringify(haLockedAudit));
  console.log('HA_SINGLE_GESTURE_UI_OK: three HA types, fixed disabled tabs, no click or assignment, preserved stored settings');
  // Exercise the actual II properties modal, not the legacy inline shortcut editor.
  const hotkeyTitles=await run(`(()=>{
   const saved=clone(state),session=inspectorSession,tab=activePressTab;
   const result={};
   const change=(node,value)=>{node.value=value;node.dispatchEvent(new Event('change',{bubbles:true}));};
   const setup=(keys='',title='')=>{
    const item=newAction('hotkey');item.title=title;item.settings.keys=keys;
    state.selected=0;currentPage()[0]=item;inspectorSession=null;activePressTab='single';renderInspector();
    return item;
   };
   const open=()=>{document.querySelector('#ii-action-settings').click();const d=document.querySelector('dialog.ii-action-dialog[open]');if(!d)throw Error('shortcut properties modal missing');return d;};
   const choose=(d,key)=>{const s=[...d.querySelectorAll('.hotkey-choices select')].find(el=>[...el.options].some(o=>o.value===key));if(!s)throw Error('shortcut option missing '+key);change(s,key);};
   const confirm=d=>d.querySelector('.inspector-save-bar button:last-child').click();
   try{
    const item=setup();let d=open();
    [...d.querySelectorAll('.hotkey-modifier')].find(b=>b.textContent==='Ctrl').click();choose(d,'C');confirm(d);
    result.direct={title:item.title,keys:item.settings.keys,visible:[...document.querySelectorAll('#inspector .sdk-state-icon[data-state-title] .state-title-input')].map(e=>e.value)};
    d=open();const preset=[...d.querySelectorAll('select')].find(el=>[...el.options].some(o=>o.value==='paste'));change(preset,'paste');confirm(d);
    result.preset={title:item.title,keys:item.settings.keys};
    const custom=setup('Ctrl+C','내 제목');const pair=ensureStateTitlePair(custom);pair.first.title='내 제목';pair.second.title='';const before=pair.second.enabled;
    d=open();choose(d,'V');confirm(d);
    result.custom={title:custom.title,first:custom.settings.stateTitles.first.title,second:custom.settings.stateTitles.second.title,enabledUnchanged:custom.settings.stateTitles.second.enabled===before};
    d=open();choose(d,'X');d.querySelector('.ii-action-title button').click();
    result.cancel={title:custom.title,keys:custom.settings.keys};
    const system=setup();d=open();[...d.querySelectorAll('.hotkey-modifier')].find(b=>b.textContent==='Win').click();choose(d,'R');confirm(d);result.system={title:system.title,keys:system.settings.keys};
    const unnamed=setup('','사용자 제목');d=open();choose(d,'Q');confirm(d);result.unknown={title:unnamed.title,keys:unnamed.settings.keys};
    return result;
   }finally{document.querySelector('dialog.ii-action-dialog[open]')?.close();state=saved;inspectorSession=session;activePressTab=tab;render();}
  })()`);
  assert.equal(hotkeyTitles.direct.title,'복사');assert.equal(hotkeyTitles.direct.keys,'Ctrl+C');
  assert.deepEqual(hotkeyTitles.direct.visible,['복사','복사']);
  assert.deepEqual(hotkeyTitles.preset,{title:'붙여넣기',keys:'Ctrl+V'});
  assert.deepEqual(hotkeyTitles.custom,{title:'내 제목',first:'내 제목',second:'붙여넣기',enabledUnchanged:true});
  assert.deepEqual(hotkeyTitles.cancel,{title:'내 제목',keys:'Ctrl+V'});
  assert.deepEqual(hotkeyTitles.system,{title:'실행 창',keys:'Win+R'});
  assert.deepEqual(hotkeyTitles.unknown,{title:'사용자 제목',keys:'Q'});
  console.log('HOTKEY_MODAL_TITLE_OK: direct, preset, independent state titles, cancel, named system shortcut, custom title preservation');
  const githubFixed=await run(`(()=>{const page=currentPage(),i=state.selected,old=page[i],session=inspectorSession,tab=activePressTab;try{const item=newAction('github-multi');item.settings.targets=[{repository:'ci/a',workflow:'1',label:'Repository A'},{repository:'ci/b',workflow:'2',label:'Repository B'}];item.pressActions={double:newAction('hotkey'),hold:newAction('website')};item.pressMeta={enabled:{single:true,double:false,hold:false},representative:'hold'};page[i]=item;inspectorSession=null;activePressTab='hold';renderInspector();const root=document.getElementById('inspector'),tiles=[...root.querySelectorAll('.press-tab-tile')];const before=root.querySelector('#key-title')?.value;const stored=JSON.stringify(item);tiles[1].click();tiles[2].click();const blocked=!setPressSlot(i,'double',newAction('text'))&&!setPressSlot(i,'hold',newAction('text'));window.IIGitHub.step(item,i,1);const after=root.querySelector('#key-title')?.value;return {labels:tiles.map(t=>t.querySelector('.press-tab-name').textContent),disabled:tiles.slice(1).every(t=>t.querySelector('button').disabled&&t.querySelector('input').disabled),selected:activePressTab,blocked,unchanged:stored===JSON.stringify(item),before,after,visual:displayItem(item,i).title,physical:window.getD200XDisplayItem(item,i).title};}finally{page[i]=old;inspectorSession=session;activePressTab=tab;renderInspector();}})()`);
  assert.deepEqual(githubFixed.labels,['다중 저장소 빌드 상태','다음 저장소','빌드 페이지 열기']);assert(githubFixed.disabled&&githubFixed.blocked&&githubFixed.unchanged&&githubFixed.selected==='single',JSON.stringify(githubFixed));assert.equal(githubFixed.before,'Repository A');assert.equal(githubFixed.after,'Repository B');assert.equal(githubFixed.visual,'Repository B');assert.equal(githubFixed.physical,'Repository B');console.log('GITHUB_MULTI_FIXED_GESTURES_OK: locked tabs, preserved settings, selected title and device visual');
  const fullKeyAudit=await run(`(()=>{
   const saved=clone(state),session=inspectorSession,tab=activePressTab,ids=[...new Set(CATALOG.flatMap(([,entries])=>entries.map(e=>e[0])))],out=[];
   try{
    state.selected=0;activePressTab='single';
    for(const id of ids){
     const item=newAction(id);if(!item)continue;
     currentPage()[0]=item;inspectorSession=null;renderInspector();
     const root=document.getElementById('inspector'),tiles=[...root.querySelectorAll('.press-tab-tile,.ii-save-tile')],cards=[...root.querySelectorAll('.sdk-state-icon')],visual=root.querySelector(':scope>.ii-icon-outline'),head=root.querySelector(':scope>.ii-action-controls');
     const box=e=>{const r=e?.getBoundingClientRect();return r?[r.x,r.y,r.width,r.height].map(Math.round):null;};
     out.push({id,tiles:tiles.map(box),cards:cards.map(box),visual:box(visual),head:box(head),scroll:root.scrollHeight-root.clientHeight});
    }
    return out;
   }finally{state=saved;inspectorSession=session;activePressTab=tab;render();}
  })()`);
  assert(fullKeyAudit.length>=49,'Incomplete LCD catalogue audit');
  const canonical=fullKeyAudit.find(x=>x.id==='hotkey');
  assert(canonical?.tiles.length===4,'Missing common LCD reference');
  for(const x of fullKeyAudit){
   assert.equal(x.tiles.length,4,'LCD '+x.id+' missing fixed press/save cells');
   assert(x.tiles.every((v,i)=>v&&v.every((n,j)=>Math.abs(n-canonical.tiles[i][j])<=1)), 'LCD '+x.id+' tile geometry: '+JSON.stringify(x));
   assert(x.scroll<=1,'LCD '+x.id+' inspector overflow: '+JSON.stringify(x));
  }
  console.log('LCD_COMMON_LAYOUT_OK: '+JSON.stringify(fullKeyAudit.map(x=>({id:x.id,scroll:x.scroll,cards:x.cards.length}))));

  await run("document.querySelector('#ii-action-settings').click()");
  await until("!!document.querySelector('#ii-settings-dialog[open] #ii-ha-url')");
  const haCalls=[],haRows=[{entity_id:'switch.ci',state:'off',attributes:{friendly_name:'CI switch'}},{entity_id:'sensor.ci',state:'23',attributes:{friendly_name:'CI temperature',unit_of_measurement:'°C',device_class:'temperature'}},{entity_id:'sensor.ci_humidity',state:'42',attributes:{friendly_name:'CI humidity',unit_of_measurement:'%',device_class:'humidity'}},{entity_id:'switch.ci_z',state:'off',attributes:{friendly_name:'Z switch 10'}},{entity_id:'switch.ci_a',state:'off',attributes:{friendly_name:'A switch 2'}},{entity_id:'switch.ci_ko_b',state:'off',attributes:{friendly_name:'발코니등'}},{entity_id:'switch.ci_ko_g10',state:'off',attributes:{friendly_name:'거실등 10'}},{entity_id:'switch.ci_ko_g2',state:'off',attributes:{friendly_name:'거실등 2'}}];
  let haPeer,allowHAWS=true,holdHAHTTP=null,haStateReads=0,haSubscriptions=0;
  const setHAState=state=>{haRows[0].state=state;};
  const emitHAState=state=>{setHAState(state);haPeer.send(JSON.stringify({type:'event',id:1,event:{data:{entity_id:'switch.ci',new_state:{...haRows[0]}}}}));};
  const mockHA=require('node:http').createServer((req,res)=>{
   res.setHeader('Content-Type','application/json');
   if(req.headers.authorization!=='Bearer ci-ha-token'){res.writeHead(401);res.end('{}');return;}
   if(req.method==='POST'&&req.url.startsWith('/api/services/')){let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{haCalls.push({path:req.url,body:JSON.parse(body)});if(req.url.endsWith('/turn_on'))setHAState('on');else if(req.url.endsWith('/turn_off'))setHAState('off');res.end('[]');});return;}
   if(req.url==='/api/states'){haStateReads++;const payload=JSON.stringify(haRows);if(holdHAHTTP){const hold=holdHAHTTP;holdHAHTTP=null;hold(()=>res.end(payload));return;}res.end(payload);return;}
   res.end(JSON.stringify(req.url==='/api/services'?[]:{message:'API running'}));
  });
  const haWS=new WebSocketServer({server:mockHA,path:'/api/websocket'});
  haWS.on('connection',ws=>{haPeer=ws;ws.send(JSON.stringify({type:'auth_required'}));ws.on('message',raw=>{const m=JSON.parse(String(raw));if(m.type==='auth'){ws.send(JSON.stringify({type:allowHAWS&&m.access_token==='ci-ha-token'?'auth_ok':'auth_invalid'}));}else if(m.type==='subscribe_events'){haSubscriptions++;ws.send(JSON.stringify({type:'result',id:m.id,success:true,result:null}));}else if(m.type==='get_states'){ws.send(JSON.stringify({type:'result',id:m.id,success:true,result:haRows}));}else if(m.type==='config/entity_registry/list_for_display'){ws.send(JSON.stringify({type:'result',id:m.id,success:true,result:{entities:[{ei:'sensor.ci',di:'device.ci'},{ei:'sensor.ci_humidity',di:'device.ci'},{ei:'switch.ci',di:'device.switch'}]}}));}else if(m.type==='config/device_registry/list'){ws.send(JSON.stringify({type:'result',id:m.id,success:true,result:[{id:'device.ci',name:'CI climate device'},{id:'device.switch',name:'CI switch device'}]}));}});});
  await new Promise(ok=>mockHA.listen(0,'127.0.0.1',ok));
  try{
   await run("document.querySelector('#ii-ha-url').value="+JSON.stringify('http://127.0.0.1:'+mockHA.address().port)+";document.querySelector('#ii-ha-token').value='ci-ha-token';document.querySelector('#ii-ha-save').click()");
   await until("!!document.querySelector('dialog.ii-action-dialog[open]')");
   assert.equal(await run("!!document.querySelector('dialog.ii-action-dialog input[type=password]')"),false);
   assert.equal(await run("!!document.querySelector('dialog.ii-action-dialog input[type=url]')"),false);
   await until("!!Array.from(document.querySelectorAll('dialog.ii-action-dialog option')).find(o=>o.value==='switch.ci')");
   await until("!!Array.from(document.querySelectorAll('dialog.ii-action-dialog .ii-ha-fields select:first-of-type option')).find(o=>o.value==='switch.ci_a')");
   assert.deepEqual(await run("Array.from(document.querySelector('dialog.ii-action-dialog .ii-ha-fields select').options,o=>o.value)"),['','switch.ci_ko_g2','switch.ci_ko_g10','switch.ci_ko_b','switch.ci_a','switch.ci','switch.ci_z']);
   assert.equal(await run("Array.from(document.querySelector('dialog.ii-action-dialog .ii-ha-fields select').options).some(o=>o.value==='sensor.ci')"),false);
   await run("document.querySelector('dialog.ii-action-dialog .ii-ha-picker-trigger').click()");
   await until("!!document.querySelector('.ii-ha-picker-menu:popover-open')");
   await run("Array.from(document.querySelectorAll('.ii-ha-picker-menu:popover-open .ii-ha-choice')).find(x=>x.dataset.entityId==='switch.ci_z').querySelector('.ii-ha-star').click()");
   assert.equal(await run("document.querySelector('dialog.ii-action-dialog .ii-ha-entity-model').options[1].value"),'switch.ci_z');
   assert.equal(await run("JSON.parse(localStorage.getItem('deckforge-ii-ha-favorites-v1')).includes('switch.ci_z')"),true);
   assert.equal(await run("document.querySelector('dialog.ii-action-dialog .ii-ha-entity-model').value"),'');
   await run("Array.from(document.querySelectorAll('.ii-ha-picker-menu:popover-open .ii-ha-choice')).find(x=>x.dataset.entityId==='switch.ci_z').querySelector('.ii-ha-star').click()");
   assert.equal(await run("document.querySelector('dialog.ii-action-dialog .ii-ha-entity-model').options[1].value"),'switch.ci_ko_g2');
   await run("document.querySelector('.ii-ha-picker-menu:popover-open').hidePopover()");
   console.log('HA_FAVORITES_OK: Korean first, independent favorite toggle, persisted list and restored sort');

   // The representative title checkbox must not force both HA state artworks to the same icon.
   const artworkStates=await run("(()=>{const item={type:'ha-toggle',title:'CI',icon:{kind:'file',value:'legacy'},settings:{stateTitles:{first:{enabled:true,title:'CI',style:{}},second:{enabled:false,title:'CI',style:{}}},sdkStateIcons:{off:{kind:'file',value:'off'},on:{kind:'file',value:'on'}}}};return [window.iconLabHAVisual(item,false).icon.value,window.iconLabHAVisual(item,true).icon.value]})()");
   assert.deepEqual(artworkStates,['off','on']);
   console.log('HA_SORT_AND_STATE_ART_OK: category preserved, name order, independent artwork with shared title');

   await run("document.querySelector('dialog.ii-action-dialog[open] .ii-action-title button').click()");
   await until("!document.querySelector('dialog.ii-action-dialog')");
   assert(!fs.readFileSync(path.join(app.getPath('userData'),'ha-connection.json'),'utf8').includes('ci-ha-token'));
   await until("window.deckBridge.haInfo().then(x=>x.live===true)");
   await until("window.deckBridge.haEntities().then(xs=>xs.some(x=>x.entity_id==='sensor.ci'&&x.deviceId==='device.ci'&&x.deviceClass==='temperature'&&x.deviceName==='CI climate device'))");
   emitHAState('on');
   await until("window.deckBridge.haEntities().then(xs=>xs.some(x=>x.entity_id==='switch.ci'&&x.state==='on'))");
   assert.equal(await run("window.iconLabHAVisual({type:'ha-sensor',title:'온도',settings:{entityId:'sensor.ci'}}).haRows[0].value"),'23 °C');
   assert.equal(await run("window.iconLabHAVisual({type:'ha-toggle',title:'CI',settings:{entityId:'switch.ci'}}).haState"),'on');
   // Exercise the saved HA action via the actual visible preview Run button.
   await run("document.querySelector('#ii-action-settings').click()");
   await until("Array.from(document.querySelectorAll('dialog.ii-action-dialog[open] .ii-ha-entity-model option')).some(o=>o.value==='switch.ci')");
   await run("(()=>{const s=document.querySelector('dialog.ii-action-dialog[open] .ii-ha-entity-model');s.value='switch.ci';s.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('dialog.ii-action-dialog[open] .inspector-save-bar button:last-child').click();})()");
   await until("!document.querySelector('dialog.ii-action-dialog[open]')");
   await run("document.querySelector('#inspector .inspector-save').click()");
   await until("document.querySelector('#inspector .action-preview-test')?.disabled===false");
   await run("document.querySelector('#inspector .action-preview-test').click()");
   for(let n=0;n<100&&!haCalls.length;n++)await new Promise(r=>setTimeout(r,50));
   assert.deepEqual(haCalls,[{path:'/api/services/switch/turn_off',body:{entity_id:'switch.ci'}}]);
   await until("window.iiUpdateSafe()");
   emitHAState('off');
   await until("window.deckBridge.haEntities().then(xs=>xs.some(x=>x.entity_id==='switch.ci'&&x.state==='off'))");
   await run("document.querySelector('#inspector .action-preview-test').click()");
   for(let n=0;n<100&&haCalls.length<2;n++)await new Promise(r=>setTimeout(r,50));
   assert.deepEqual(haCalls[1],{path:'/api/services/switch/turn_on',body:{entity_id:'switch.ci'}});
   await until("window.iiUpdateSafe()");
   console.log('HA_PREVIEW_RUN_OK: saved switch action, actual HTTP off/on requests from preview button');
   // External changes without a physical or editor action: compare real DOM artwork
   // and the actual PNG contained in the virtual HID page/key ZIP.
   const haTestDeck=new TestDeck(),haTestState=await run('JSON.stringify(state)');
   let releaseHAHTTP=null;
   try{
    const slot=await run(`(()=>{const i=state.selected,a=currentPage()[i];if(a?.type!=='ha-toggle')throw Error('missing saved HA switch');const art=color=>{const c=document.createElement('canvas');c.width=c.height=196;const x=c.getContext('2d');x.fillStyle=color;x.fillRect(0,0,196,196);return {kind:'file',value:c.toDataURL('image/png')};};a.settings.sdkStateIcons={off:art('#bb2222'),on:art('#22bb22')};inspectorSession=null;persist();render();return i;})()`);
    assert(Number.isInteger(slot)&&slot>=0&&slot<13);
    const {COLUMNS}=require('./constants-ii.cjs');const zipSlot=(slot%COLUMNS)+'_'+Math.floor(slot/COLUMNS);
    const readFrame=async(expected,base)=>{
     for(let i=0;i<100;i++){
      for(const bytes of [...haTestDeck.pages.slice(base.pages),...haTestDeck.keys.slice(base.keys)]){
       const z=await require('jszip').loadAsync(bytes),man=JSON.parse(await z.file('manifest.json').async('string')),name=man[zipSlot]?.ViewParam?.[0]?.Icon;
       if(name&&(await z.file(name).async('nodebuffer')).equals(expected))return;
      }
      await new Promise(r=>setTimeout(r,100));
     }
     throw Error('HA external state image missing in virtual HID ZIP');
    };
    const mark=()=>({pages:haTestDeck.pages.length,keys:haTestDeck.keys.length});
    const verify=async(state,base)=>{
     const visual='window.getD200XDisplayItem(DeckCore.visibleActions(state)['+slot+'],'+slot+')';
     const layer='document.querySelector("#key-grid [data-index=\\"'+slot+'\\"] .ii-visual")';
     await until('('+layer+')?.dataset.haState==='+JSON.stringify(state)+'&&('+layer+')?.querySelector(".ii-image")?.getAttribute("src")==='+visual+'.icon.value');
     const expected=Buffer.from(await run('window.renderDeckKeyImage('+visual+','+slot+')'),'base64');
     await readFrame(expected,base);return expected;
    };
    emitHAState('on');
    await until("window.deckBridge.haEntities().then(xs=>xs.some(x=>x.entity_id==='switch.ci'&&x.state==='on'))");
    await deviceHost.attach(haTestDeck);
    await until("!window.D200XPageEntryPending()");
    await verify('on',{pages:0,keys:0});
    let prior=mark();emitHAState('off');const off=await verify('off',prior);
    prior=mark();emitHAState('on');const on=await verify('on',prior);assert(!off.equals(on));
    // Delayed HTTP snapshot cannot undo a newer WS event.
    await ha.refresh();
    const arrived=new Promise(resolve=>{holdHAHTTP=release=>{releaseHAHTTP=release;resolve();};});
    const race=ha.refresh();await arrived;
    prior=mark();emitHAState('off');await verify('off',prior);
    releaseHAHTTP();releaseHAHTTP=null;await race;
    assert.equal(ha.entities().find(x=>x.entity_id==='switch.ci').state,'off');
    // No WS event: reconciliation still updates both images in live mode.
    prior=mark();const reads=haStateReads;setHAState('on');await verify('on',prior);
    assert(ha.info().live&&haStateReads>reads);
    // Disconnect and reject WS authentication; HTTP fallback must remain usable.
    allowHAWS=false;haPeer.terminate();await until("window.deckBridge.haInfo().then(x=>x.online&&!x.live)");
    prior=mark();setHAState('off');await verify('off',prior);
    prior=mark();setHAState('on');await verify('on',prior);
    assert(!ha.info().live);await until("window.IISettings.statusLabel()==='폴링 연결 (3초)'");
    allowHAWS=true;const subscriptions=haSubscriptions;ha.resume();
    await until("window.deckBridge.haInfo().then(x=>x.live)");
    assert(haSubscriptions>subscriptions);await until("window.IISettings.statusLabel()==='실시간 연결 (WebSocket)'");
    assert.equal(haCalls.length,2,'external sync must not execute HA service');
    assert(!fs.readFileSync(logFile,'utf8').includes('ci-ha-token'),'HA token leaked to log');
    console.log('HA_EXTERNAL_SYNC_OK: DOM ON/OFF + actual HID ZIP, live HTTP reconciliation, stale HTTP protection, WS-off polling, resume subscription');
   }finally{releaseHAHTTP?.();deviceHost.detach();await run("state=DeckCore.migrateState(JSON.parse("+JSON.stringify(haTestState)+"));inspectorSession=null;persist();render();true;");}

   const sensorLayout=await run(`(async()=>{const rows=[{name:'실외 온도',value:'23 °C'},{name:'실내 습도',value:'42 %'},{name:'에어컨 전력',value:'100 W'}];const item={type:'ha-sensor',sensorDisplay:true,haRows:rows,title:'센서',titleStyle:{visible:true}};const host=document.createElement('div');host.style.cssText='position:fixed;left:0;top:0;width:196px;height:196px;z-index:-1';document.body.append(host);try{await window.iconLabPaint(host,item,0,false);const reads=host.querySelector('.ii-ha-readings'),initial=reads.getBoundingClientRect().height;item.titleStyle.visible=false;await window.iconLabPaint(host,item,0,false);const expanded=reads.getBoundingClientRect().height,rowsFit=Array.from(reads.children).every(x=>x.scrollHeight<=x.clientHeight+1);const png=await window.renderDeckKeyImage(item,0,false);const image=new Image();image.src='data:image/png;base64,'+png;await image.decode();const c=document.createElement('canvas');c.width=c.height=196;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,164,196,26).data;let light=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]>150&&pixels[i+1]>150&&pixels[i+2]>150)light++;return {initial,expanded,rowsFit,light,hidden:host.querySelector('.ii-label').hidden};}finally{host.remove();}})()`);
   assert(sensorLayout.hidden&&sensorLayout.expanded>sensorLayout.initial+30&&sensorLayout.rowsFit&&sensorLayout.light>0,JSON.stringify(sensorLayout));
   console.log('HA_SENSOR_FULL_HEIGHT_OK: title hidden, three sensor rows and lower physical bitmap region');
   console.log('HA_WS_OK: authenticated subscription, snapshot, live switch change and sensor value');
    const haTempHumidity=await run("(()=>{window.__haTempHumidityPrevious={action:currentPage()[0],selected:state.selected,activePressTab,inspectorSession};const item=newAction('ha-temp-humidity');currentPage()[0]=item;state.selected=0;inspectorSession=null;activePressTab='single';render();return {supported:window.iconLabSupports('ha-temp-humidity'),cards:document.querySelectorAll('#inspector .sdk-state-icon').length,titleHidden:getComputedStyle(document.querySelector('#inspector .title-setting-field')).display==='none',titleInputs:document.querySelectorAll('#inspector .state-title-input').length,titleValues:Array.from(document.querySelectorAll('#inspector .state-title-input')).map(x=>x.value)};})()");
    assert.deepEqual(haTempHumidity,{supported:true,cards:2,titleHidden:true,titleInputs:2,titleValues:['','']},JSON.stringify(haTempHumidity));
   await run("document.querySelector('#inspector #ii-action-settings').click()");
   await until("Array.from(document.querySelectorAll('.ordered-multi-dialog [data-field=deviceId] option')).some(o=>o.value==='device.ci')");
    const genericHASettings=await run("(()=>({genericFields:!!document.querySelector('.ordered-multi-dialog .ii-ha-fields'),referenceDevice:!!document.querySelector('.ordered-multi-dialog [data-field=entityId]')}))()");
    assert.deepEqual(genericHASettings,{genericFields:false,referenceDevice:false},JSON.stringify(genericHASettings));
   await run("(()=>{const s=document.querySelector('.ordered-multi-dialog [data-field=deviceId]');s.value='device.ci';s.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('.ordered-multi-dialog .inspector-save-bar button:last-child').click();})()");
   await until("!document.querySelector('.ordered-multi-dialog')");
    const selectedClimate=await run("(()=>{const item=currentPage()[0],s=item.settings;return {deviceId:s.deviceId,temperatureEntityId:s.temperatureEntityId,humidityEntityId:s.humidityEntityId,showTemperature:s.showTemperature,showHumidity:s.showHumidity,selectedDeviceName:s.selectedDeviceName,autoEntityTitle:s.autoEntityTitle,itemTitle:item.title,titleValues:Array.from(document.querySelectorAll('#inspector .state-title-input')).map(x=>x.value)};})()");
    assert.deepEqual(selectedClimate,{deviceId:'device.ci',temperatureEntityId:'sensor.ci',humidityEntityId:'sensor.ci_humidity',showTemperature:true,showHumidity:true,selectedDeviceName:'CI climate device',autoEntityTitle:'CI climate device',itemTitle:'CI climate device',titleValues:['CI climate device','CI climate device']},JSON.stringify(selectedClimate));
   const climateVisual=await run("(()=>{const item=currentPage()[0];item.settings.stateTitles.first.title='거실 센서';item.settings.stateTitles.second.title='거실 센서';item.settings.iconScales={first:120};item.settings.iconPositions={first:{x:10,y:-5}};const both=window.getD200XDisplayItem(item,0),temperature=window.iconLabHAVisual({...item,settings:{...item.settings,showHumidity:false}}),humidity=window.iconLabHAVisual({...item,settings:{...item.settings,showTemperature:false}}),none=window.iconLabHAVisual({...item,settings:{...item.settings,showTemperature:false,showHumidity:false}});return {rows:both.haRows.map(x=>x.value),valuesOnly:both.haValuesOnly,title:both.title,temperature:temperature.haRows.map(x=>x.value),humidity:humidity.haRows.map(x=>x.value),none:none.haRows.length};})()");
   assert.deepEqual(climateVisual,{rows:['23°C','42%'],valuesOnly:true,title:'거실 센서',temperature:['23°C'],humidity:['42%'],none:0},JSON.stringify(climateVisual));
    const climateRender=await run("(async()=>{const host=document.createElement('div');host.style.cssText='position:fixed;left:0;top:0;width:196px;height:196px;z-index:-1';document.body.append(host);try{const visual=window.getD200XDisplayItem(currentPage()[0],0);await window.iconLabPaint(host,visual,0,false);const image=host.querySelector('.ii-image'),readings=host.querySelector('.ii-ha-readings'),png=await window.renderDeckKeyImage(visual,0,false),bitmap=new Image();bitmap.src='data:image/png;base64,'+png;await bitmap.decode();const canvas=document.createElement('canvas');canvas.width=canvas.height=196;const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);const bg=ctx.getImageData(0,0,1,1).data,data=ctx.getImageData(0,0,196,68).data;let iconPixels=0;for(let i=0;i<data.length;i+=4)if(Math.abs(data[i]-bg[0])+Math.abs(data[i+1]-bg[1])+Math.abs(data[i+2]-bg[2])>120)iconPixels++;return {imageHidden:image.hidden,valuesOnly:readings.classList.contains('ii-ha-values-only'),rows:[...readings.children].map(x=>({text:x.textContent,children:[...x.children].map(c=>c.tagName)})),transform:readings.style.transform,iconPixels};}finally{host.remove();}})()");
    assert.equal(climateRender.imageHidden,true,JSON.stringify(climateRender));assert.equal(climateRender.valuesOnly,true,JSON.stringify(climateRender));assert.deepEqual(climateRender.rows,[{text:'23°C',children:['STRONG']},{text:'42%',children:['STRONG']}],JSON.stringify(climateRender));assert.match(climateRender.transform,/translate\(5\.10204cqw, -2\.55102cqw\) scale\(1\.2\)$/);assert.equal(climateRender.iconPixels,0,JSON.stringify(climateRender));
   const climateRun=await run("window.deckBridge.haRun('ha-temp-humidity',currentPage()[0].settings)");
   assert.equal(climateRun.state,'온습도 조회 완료');assert.equal(haCalls.length,2,'온습도 조회는 HA 서비스 호출을 하지 않아야 합니다.');
    console.log('HA_TEMP_HUMIDITY_ACTION_OK: separate action, hidden key artwork, grouped movable readings, auto device-name Key Up/Down titles and matching preview/bitmap');
   await run("(()=>{const p=window.__haTempHumidityPrevious;if(p){currentPage()[0]=p.action;state.selected=p.selected;activePressTab=p.activePressTab;inspectorSession=p.inspectorSession;persist(false);render();delete window.__haTempHumidityPrevious;}return true;})()");

   console.log('HA_SHARED_SETTINGS_OK: auto open, cancel preserves action, resume, encrypted token and no credentials in action modal');
  }finally{ha.stop();for(const ws of haWS.clients)ws.terminate();await new Promise(ok=>haWS.close(ok));await new Promise(ok=>mockHA.close(ok));}
  const retiredCatalogue=await run(`(()=>{const removed=['github-build',...Array.from({length:9},(_,i)=>'marquee-test-'+String(i+1).padStart(2,'0'))];const ids=CATALOG.flatMap(([,entries])=>entries.map(e=>e[0]));return {hidden:removed.every(id=>!ids.includes(id)&&!document.querySelector('[data-action-id="'+id+'"]')&&!window.iconLabSupports(id)),searchHidden:removed.every(id=>!actionSearchChoices().some(x=>x.id===id)),legacy:removed.every(id=>ACTIONS.has(id)&&DeckCore.createAction(id).type===id),multi:ids.includes('github-multi')&&!!document.querySelector('[data-action-id=github-multi]')&&window.iconLabSupports('github-multi')};})()`);
   assert.deepEqual(retiredCatalogue,{hidden:true,searchHidden:true,legacy:true,multi:true});
   console.log('II_RETIRED_CATALOGUE_OK: single and 9 diagnostic actions retired; legacy assignments retained; multi available');
   await run("document.querySelector('[data-action-id=github-multi]').click()");
  await until("!!document.querySelector('#ii-settings-dialog[open] #ii-github-token')");
  await run("document.querySelector('#ii-github-token').value='ci-github-token';document.querySelector('#ii-github-save').click()");
  await until("!!document.querySelector('dialog.ii-action-dialog[open]')");
  await until("!!Array.from(document.querySelectorAll('dialog.ii-action-dialog option')).find(o=>o.value==='ci/demo')");
  assert.equal(await run("!!document.querySelector('dialog.ii-action-dialog input[type=password]')"),false);
  await run("document.querySelector('dialog.ii-action-dialog[open] .ii-action-title button').click()");
  await until("!document.querySelector('dialog.ii-action-dialog')");
  const gh=await github.poll({repository:'ci/demo',workflow:'42',branch:'main'});
  assert.equal(gh.number,77);assert.equal(gh.kind,'success');assert.equal(await github.open({repository:'ci/demo',workflow:'42',branch:'main'}),true);
  assert(!fs.readFileSync(path.join(app.getPath('userData'),'github-connection.json'),'utf8').includes('ci-github-token'));
  const githubFit=await run(`(async()=>{const host=document.createElement('div');host.style.cssText='position:fixed;left:0;top:0;width:72px;height:72px;z-index:-1';document.body.append(host);try{const out=[];for(const status of ['빌드 성공','빌드 실패','빌드 진행 중','설정 확인']){await window.iconLabPaint(host,{type:'github-build',sensorDisplay:true,title:'CI',titleStyle:{visible:true,align:'top'},ghDisplay:{status,number:'#123456',color:'#39D98A'}},0,false);const nodes=Array.from(host.querySelectorAll('.ii-ha-readings>strong'));out.push({status,fit:nodes.every(e=>e.scrollWidth<=e.clientWidth+1),text:nodes[0]?.textContent});}return out;}finally{host.remove();}})()`);
  assert(githubFit.every(x=>x.fit&&x.text===x.status),'GitHub editor status text: '+JSON.stringify(githubFit));
  const githubProgressFit=await run(`(async()=>{const host=document.createElement('div');host.style.cssText='position:fixed;left:0;top:0;width:72px;height:72px;z-index:-1';document.body.append(host);try{await window.iconLabPaint(host,{type:'github-build',sensorDisplay:true,title:'CI',titleStyle:{visible:true,align:'top'},ghDisplay:{status:'설치파일 생성',number:'#154 32/39',color:'#FFD35A',progress:32/39,detail:'Build installer'}},0,false);const nodes=[...host.querySelectorAll('.ii-ha-readings>strong')],bar=host.querySelector('.ii-gh-progress-track'),fill=bar?.firstElementChild;if(!bar||!fill)return false;return nodes.length===2&&nodes.every(e=>e.scrollWidth<=e.clientWidth+1)&&bar.getAttribute('aria-valuenow')==='82'&&Math.abs(fill.getBoundingClientRect().width/bar.getBoundingClientRect().width-32/39)<.03&&nodes[1].getBoundingClientRect().bottom<=bar.getBoundingClientRect().top;}finally{host.remove();}})()`);
  assert(githubProgressFit,'GitHub progress preview geometry and real fraction at 72px');
  console.log('GITHUB_PROGRESS_FIT_OK: phase, build number, step fraction and bar');
  console.log('GITHUB_STATUS_FIT_OK: full status and build number at 72px');
  console.log('GITHUB_SHARED_SETTINGS_OK: onboarding, catalogue, latest run, encrypted credential');
  await run("(()=>{const dt=new DataTransfer();dt.setData('application/x-d200x-action','fusion-command');document.querySelectorAll('#key-grid .deck-key')[state.selected].dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));document.querySelector('#ii-replace-action .primary')?.click();})()");
  await until("!!document.querySelector('#ii-settings-dialog[open] #ii-fusion-enable')");
  await run("document.querySelector('#ii-fusion-enable').click()");
  await until("document.getElementById('app').classList.contains('fusion-inline-open')");
  assert.equal(await run("!!document.querySelector('.ii-fusion-manager-button')"),false);
  assert.equal(await run("document.querySelector('#fusion-inline-panel').hidden"),false);
  assert(panelView&&!panelView.webContents.isDestroyed());
  await run("document.querySelector('#fusion-inline-close').click()");
  await until("!document.getElementById('app').classList.contains('fusion-inline-open')");
  await run("document.querySelector('#ii-action-settings').click()");
  await until("document.getElementById('app').classList.contains('fusion-inline-open')");
  await panelView.webContents.executeJavaScript("catalogueReady.then(()=>{document.getElementById('exploreSearch').value='ShapeRectangleTwoPoint';renderExplorer();})");
  const managerFonts=await panelView.webContents.executeJavaScript(`(async()=>{const faces=await document.fonts.load('500 14px "Fusion Pretendard"','한글 Fusion 123');return faces.some(f=>f.family.includes('Fusion Pretendard')&&f.status==='loaded')&&getComputedStyle(document.documentElement).fontFamily.includes('Fusion Pretendard');})()`);
  assert.equal(managerFonts,true);console.log('II_FUSION_FONT_RENDER_OK: embedded manager font loaded');
  const managerCard=await panelView.webContents.executeJavaScript("(()=>{const c=document.querySelector('[data-command-id=ShapeRectangleTwoPoint]');return !!c&&c.draggable;})()");
  assert.equal(managerCard,true);
  await panelView.webContents.executeJavaScript("document.querySelector('[data-command-id=ShapeRectangleTwoPoint]').click()");
  await until("DeckCore.visibleActions(state)[state.selected].settings.commandId==='ShapeRectangleTwoPoint'");
  assert.equal(await run("inspectorSession.dirty"),false);
  assert.equal(await panelView.webContents.executeJavaScript("getComputedStyle(document.getElementById('detail')).display==='none'"),true);
  await run("window.IIFusion.drop({id:'CICommand',name:'CI 명령'},state.selected)");
  assert.equal(await run("inspectorSession.dirty"),true);
  const hoverResult=await run(`(()=>{const selected=state.selected,dirty=inspectorSession.dirty,snapshot=JSON.stringify(state),dt=new DataTransfer();dt.setData('application/x-d200x-action','hotkey');for(const target of document.querySelectorAll('#physical-controls .physical-control,#key-grid .deck-key')){for(const type of ['dragenter','dragover','dragleave'])target.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:dt}));}return {same:JSON.stringify(state)===snapshot&&state.selected===selected&&inspectorSession.dirty===dirty,dialog:!!document.querySelector('#inspector-unsaved-dialog')};})()`);
  assert.deepEqual(hoverResult,{same:true,dialog:false});
  console.log('FUSION_CLICK_INSERT_OK: first actual manager card committed, existing command draft, no detail, hover preserves draft');
  await run("document.querySelector('#inspector .inspector-cancel').click()");
  await until("!document.getElementById('app').classList.contains('fusion-inline-open')");
  assert.equal(await run("DeckCore.visibleActions(state)[state.selected].settings.commandId"),'ShapeRectangleTwoPoint');
  await run("document.querySelector('#ii-action-settings').click()");
  await until("document.getElementById('app').classList.contains('fusion-inline-open')");
  await run("window.IIFusion.drop({id:'CICommand',name:'CI 명령'},state.selected)");
  await run("document.querySelector('#inspector .inspector-save').click()");
  await until("!document.getElementById('app').classList.contains('fusion-inline-open')");
  assert.equal(await run("DeckCore.visibleActions(state)[state.selected].settings.commandId"),'CICommand');
  console.log('FUSION_INLINE_PANEL_OK: native view, X, cancel, save');
  // POP manager is a separate draft target. Real manager click plus simulated cross-view payload.
  const popManagerSaved=await run("JSON.stringify(state)");
  try{
   await run("(()=>{const a=newAction('pop-menu');a.settings.popKnob=1;currentPage()[5]=a;state.selected=5;activePressTab='single';inspectorSession=null;render();document.querySelector('#ii-action-settings').click();document.querySelector('#ii-pop-fusion-manager').click();})()");
   await until("window.IIPopFusionPanelActive()&&document.getElementById('app').classList.contains('fusion-inline-open')");
   await panelView.webContents.executeJavaScript("catalogueReady.then(()=>{document.getElementById('exploreSearch').value='ShapeRectangleTwoPoint';renderExplorer();})");
   await panelView.webContents.executeJavaScript("document.querySelector('[data-command-id=ShapeRectangleTwoPoint]').click()");
   await until("window.IIPopInspectorItem()?.settings.commandId==='ShapeRectangleTwoPoint'");
   const drop=await run(`(()=>{const d=document.querySelector('dialog.ii-pop-inline[open]'),slot=d.querySelector('[data-pop-slot="1"]'),data=new DataTransfer();data.setData('text/plain',window.DeckForgeFusionDrag.encode({id:'CICommand',name:'CI 명령'}));const hover=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:data});slot.dispatchEvent(hover);slot.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));return {accepted:hover.defaultPrevented,id:window.IIPopInspectorItem()?.settings.commandId,isolated:currentPage()[5].settings.popSlots.every(x=>x===null),sameOwner:window.IIPopFusionPanelOwnsDialog(d)};})()`);
   assert.deepEqual(drop,{accepted:true,id:'CICommand',isolated:true,sameOwner:true});
   // Double-click and the lower property button must open only the existing manager.
   await run("document.querySelector('#fusion-inline-close').click()");
   await until("!window.IIPopFusionPanelActive()&&!document.getElementById('app').classList.contains('fusion-inline-open')");
   await run("document.querySelector('dialog.ii-pop-inline [data-pop-slot=\"1\"]').dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true}))");
   await until("window.IIPopFusionPanelActive()&&document.getElementById('app').classList.contains('fusion-inline-open')");
   assert.equal(await run("!!document.querySelector('dialog.ordered-multi-dialog:modal')"),false);
   await run("document.querySelector('#inspector #ii-action-settings').click()");
   assert.equal(await run("window.IIPopFusionPanelActive()&&!document.querySelector('dialog.ordered-multi-dialog:modal')"),true);
   await run("document.querySelector('#fusion-inline-close').click()");
   await until("!window.IIPopFusionPanelActive()&&!document.getElementById('app').classList.contains('fusion-inline-open')");
   await run("document.querySelector('#inspector #ii-action-settings').click()");
   await until("window.IIPopFusionPanelActive()&&document.getElementById('app').classList.contains('fusion-inline-open')");
   assert.equal(await run("!!document.querySelector('dialog.ordered-multi-dialog:modal')"),false);
   await run("[...document.querySelectorAll('dialog.ii-pop-inline[open]>.ii-pop-footer>button')].find(b=>b.textContent==='취소').click()");
   await until("!window.IIPopFusionPanelActive()&&!document.getElementById('app').classList.contains('fusion-inline-open')");
   assert.equal(await run("window.IIPopFusionInsert({id:'CICommand',name:'CI 명령'})"),false);
   assert.equal(await run("currentPage()[5].settings.popSlots.every(x=>x===null)"),true);
   console.log('II_POP_FUSION_MANAGER_OK: actual manager click, synthetic drag, double-click and property button use existing manager only, draft isolation, cancel and late insert rejection');
  }finally{await run("document.querySelector('dialog.ii-pop-inline[open]')?.close();window.IIPopInlineValidate();true;");if(panelSession?.pop)await closePanel();await run("state=DeckCore.migrateState(JSON.parse("+JSON.stringify(popManagerSaved)+"));inspectorSession=null;render();true;");}
  assert.equal(await fusion.run('CICommand'),true);
  assert.equal(await fusion.tooltip('CICommand'),'CI 설명');
  const collected=await fusion.collect(false);assert.equal(collected.descriptions.collected,1);
  const savedFusion=JSON.parse(fs.readFileSync(path.join(app.getPath('userData'),'Cache','Fusion','descriptions','catalog-v1.json'),'utf8'));assert.equal(savedFusion.tooltips.CICommand,'CI 설명');
  assert((await fusion.query('CICommand')).items.some(x=>x.id==='CICommand'&&x.registered===true));
  assert.equal((await artwork.info()).mode,'basic');
  const fixtureZip=new (require('jszip'))();
  // Generate a real PNG directly, rather than relying on nativeImage GIF decoding.
  const fixturePng=Buffer.from(await run("(()=>{const c=document.createElement('canvas');c.width=32;c.height=32;const ctx=c.getContext('2d');ctx.fillStyle='#368fd1';ctx.fillRect(4,4,24,24);return c.toDataURL('image/png').split(',')[1]})()"),'base64');
  assert.equal(fixturePng.subarray(0,8).toString('hex'),'89504e470d0a1a0a','CI PNG signature');
  assert(!require('electron').nativeImage.createFromBuffer(fixturePng).isEmpty(),'CI PNG decode');
  const hash=require('node:crypto').createHash('sha256').update(fixturePng).digest('hex');
  fixtureZip.file('icons/Extrude.png',fixturePng);fixtureZip.file('manifest.json',JSON.stringify({format:'deckforge-ii-fusion-original-v1',icons:{Extrude:{file:'icons/Extrude.png',sha256:hash}}}));
  const fixtureFile=path.join(app.getPath('userData'),'ci-fusion-pack.zip');fs.writeFileSync(fixtureFile,await fixtureZip.generateAsync({type:'nodebuffer'}));
  assert.equal((await artwork.info()).bundledCount,321);
  const menuCatalog=JSON.parse(fs.readFileSync(path.join(__dirname,'fusion-manager','fusion-menu-catalog.json'),'utf8')),menuIds=[...new Set(menuCatalog.entries.map(x=>x.id))],missing=[];
  assert.equal(menuIds.length,326);
  for(const id of menuIds){const uri=await artwork.icon(id);if(!uri){missing.push(id);continue;}assert(uri.startsWith('data:image/png;base64,'),'bundled menu PNG: '+id);const image=nativeImage.createFromDataURL(uri);assert(!image.isEmpty(),'bundled decode: '+id);assert.deepEqual(image.getSize(),{width:144,height:144},'bundled size: '+id);}
  assert.deepEqual(missing.sort(),['APIHelpCommand','ExchangeAppStoreCommand','FusionDOFAnalysisCommand','ParaMeshShowSelectionPanelCmd','SystemModelerAutomationDocsCmd'].sort());
  const bundledLine=await artwork.icon('DrawPolyline');
  console.log('FUSION_BUNDLED_MENU_OK: 321/326 menu IDs, 144x144 PNG, no external pack');
  const baseline=await artwork.icon('Extrude');assert(baseline.startsWith('data:image/png;'));
   const layoutTest=await run(`(async()=>{const icon={kind:'file',value:${JSON.stringify(baseline)}},item={type:'fusion-command',fusionCommandArtwork:true,icon,title:'돌출',titleStyle:{visible:true,align:'bottom'}},host=document.createElement('div');host.style.cssText='position:fixed;width:196px;height:196px;left:0;top:0;z-index:-1';document.body.append(host);try{await window.iconLabPaint(host,item,0,false);const img=host.querySelector('.ii-image'),rect=img.getBoundingClientRect(),origin=host.getBoundingClientRect();const geometry=window.iiFusionArtworkLayout(item);const custom=window.iiFusionArtworkLayout({...item,settings:{keyPressIcons:{up:icon}}});await window.iconLabPaint(host,{...item,fusionCommandArtwork:false},0,false);return {geometry,custom,width:rect.width,top:rect.top-origin.top,reset:host.querySelector('.ii-image').getBoundingClientRect().width};}finally{host.remove();}})()`);
   assert.deepEqual(layoutTest.geometry,{scale:.85,offset:-.04});assert.deepEqual(layoutTest.custom,{scale:1,offset:0});assert(Math.abs(layoutTest.width-166.6)<1&&Math.abs(layoutTest.top-6.86)<1&&Math.abs(layoutTest.reset-196)<1,JSON.stringify(layoutTest));console.log('FUSION_ARTWORK_LAYOUT_OK: automatic artwork reduced, user art unchanged');
  assert.equal((await artwork.importPack(fixtureFile)).count,1);assert.equal(await artwork.icon('Extrude'),baseline);
  await artwork.setMode('original');assert((await artwork.icon('Extrude')).startsWith('data:image/png;'));
  const artRoot=path.join(app.getPath('userData'),'FusionArtwork'),selected=JSON.parse(fs.readFileSync(path.join(artRoot,'selection.json'),'utf8'));
  fs.writeFileSync(path.join(artRoot,selected.pack,'icons','Extrude.png'),'corrupted');
  assert.equal(await artwork.icon('Extrude'),baseline);
  fs.rmSync(path.join(artRoot,selected.pack),{recursive:true,force:true});assert.equal(await artwork.icon('Extrude'),baseline);assert.equal((await artwork.info()).effective,'basic');
  await artwork.setMode('basic');
  const standardSource={id:'ci-fusion-standard',name:'CI 원본',version:'1.0.0',purpose:'fusion-original',icons:[{filename:'Extrude.png',name:'돌출',tags:['Extrude','돌출'],image:'data:image/png;base64,'+fixturePng.toString('base64')}]};const standard=await parseIconPack(await encodeStandardPack(standardSource));assert.equal(standard.purpose,'fusion-original');assert.deepEqual(standard.icons[0].tags,['Extrude','돌출']);await saveLibraryPack(standard);assert.equal((await artwork.info()).libraryPack,standard.id);assert((await artwork.icon('Extrude')).startsWith('data:image/png;'));await artwork.setMode('basic');await removePack(packFile,standard.id);installedPacks=await readPacks(packFile);
  const numeric=await run("(()=>{const on={filename:'Lamp_1.png'},off={filename:'Lamp_2.png'},pack={purpose:'home-assistant',icons:[on,off]};return [iconPairType(on,pack).state,iconPairType(off,pack).state,findIconCompanion(pack,on)===off,iconPairType(on,{purpose:'general'})]})()");assert.deepEqual(numeric,['on','off',true,null]);
  const basicSource={...standardSource,id:'ci-fusion-basic',name:'CI 기본팩',purpose:'fusion-basic',icons:[{...standardSource.icons[0],filename:'DrawPolyline.png'}]};const basicPack=await parseIconPack(await encodeStandardPack(basicSource));assert.equal(basicPack.purpose,'fusion-basic');await saveLibraryPack(basicPack);assert.equal((await artwork.info()).basicCount,1);assert.equal((await artwork.info()).mode,'basic');assert.equal(await artwork.icon('DrawPolyline'),basicPack.icons[0].image);await saveLibraryPack(standard);assert.equal((await artwork.info()).mode,'original');assert.equal(await artwork.icon('DrawPolyline'),basicPack.icons[0].image);await removePack(packFile,standard.id);installedPacks=await readPacks(packFile);await artwork.removeLibraryPack(standard.id);assert.equal((await artwork.info()).mode,'basic');assert.equal(await artwork.icon('DrawPolyline'),basicPack.icons[0].image);await removePack(packFile,basicPack.id);installedPacks=await readPacks(packFile);await artwork.removeLibraryPack(basicPack.id);assert.equal((await artwork.info()).basicCount,0);assert.equal(await artwork.icon('DrawPolyline'),bundledLine);assert.equal((await artwork.info()).bundledCount,321);
  const tagMetadata=await fusion.artworkMetadata();const rectangleMeta=tagMetadata('ShapeRectangleTwoPoint');assert(rectangleMeta.tags.includes('ShapeRectangleTwoPoint')&&rectangleMeta.tags.includes('스케치')&&rectangleMeta.tags.includes('작성'));const taggedRoundtrip=await parseIconPack(await encodeStandardPack({...standardSource,icons:[{...standardSource.icons[0],filename:'ShapeRectangleTwoPoint.png',...rectangleMeta}]}));assert.deepEqual(taggedRoundtrip.icons[0].tags,rectangleMeta.tags.map(t=>t.slice(0,60)));console.log('FUSION_TAGGED_EXPORT_OK: menu tags and original pack roundtrip');
  console.log('FUSION_ARTWORK_OK: basic, original, per-image corruption, missing pack fallback, standard library purpose, private basic menu pack');
  console.log('FUSION_COLLECTION_OK: persisted description and merged catalogue');
  console.log('FUSION_DIRECT_OK: shared setup, live catalogue, tooltip and command POST');
  await run("document.getElementById('settings-trigger').click()");
  await until("!!document.querySelector('#ii-settings-dialog[open] #ii-doubleMs')");
  await until("document.querySelector('#ii-startup-auto-connect')?.checked===true");
  assert.equal(await run("document.querySelector('#ii-startup-login').checked"),false);
  // Real Windows HKCU registration with a unique self-test name; never
  // change the installed user's DeckForge II startup entry.
  const registryKey='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
  const queryStartup=()=>require('node:child_process').spawnSync('reg.exe',['query',registryKey,'/v',startupRegistryName],{encoding:'utf8',windowsHide:true});
  try{
   assert.deepEqual(saveStartup({autoConnect:false,openAtLogin:true}),{autoConnect:false,supported:true,openAtLogin:true});
   const registered=queryStartup();assert.equal(registered.status,0,registered.stderr);
   assert(registered.stdout.includes(startupRegistryName)&&registered.stdout.includes(process.execPath)&&registered.stdout.includes('--startup'),'Actual Run entry must point to the executable');
   readStartup();assert.deepEqual(startupInfo(),{autoConnect:false,supported:true,openAtLogin:true});
   app.setLoginItemSettings({...loginOptions(),openAtLogin:true,enabled:false});
   assert.equal(startupInfo().openAtLogin,false,'Respect Windows disabled startup entry');
   assert.equal(saveStartup({autoConnect:false,openAtLogin:true}).openAtLogin,true);
   assert.deepEqual(saveStartup({autoConnect:true,openAtLogin:false}),{autoConnect:true,supported:true,openAtLogin:false});
   assert.notEqual(queryStartup().status,0,'Run entry must be removed');
   await run("(()=>{document.querySelector('#ii-startup-login').checked=true;document.querySelector('#ii-startup-login').closest('.ii-settings-group').querySelector('button').click();})()");
   await until("document.querySelector('#ii-startup-login').checked&&document.querySelector('#ii-startup-login').closest('.ii-settings-group').querySelector('.hint').textContent.includes('저장 완료')");
   assert.equal(startupInfo().openAtLogin,true);
   saveStartup({autoConnect:true,openAtLogin:false});
  }finally{app.setLoginItemSettings({...loginOptions(),openAtLogin:false});}
  console.log('STARTUP_SETTINGS_OK: actual Windows Run entry, enabled/disabled, readback, UI apply, auto-connect and cleanup');
  const fixedSettingsTop=await run("document.getElementById('ii-settings-dialog').getBoundingClientRect().top");
  assert.equal(await run("getComputedStyle(document.getElementById('ii-settings-dialog')).borderTopWidth"),'2px');
  assert.equal(await run("getComputedStyle(document.getElementById('ii-settings-dialog')).borderTopColor"),'rgb(215, 219, 224)');
  await run("document.getElementById('ii-doubleMs').value='230';document.getElementById('ii-holdMs').value='650';document.getElementById('ii-press-save').click()");
  assert.equal(await run("window.IISettingsPress.get().doubleMs"),230);
  assert.equal(await run("JSON.parse(localStorage.getItem('deckforge-ii-press-times')).holdMs"),650);
  await run("document.getElementById('ii-doubleMs').value='200';document.getElementById('ii-holdMs').value='600';document.getElementById('ii-press-save').click()");
  await run("document.querySelector('[data-page=device]').click()");
  await until("!!document.querySelector('#ii-settings-device-status')");
  await run("document.querySelector('[data-page=profiles]').click()");
  await until("!!document.querySelector('#ii-settings-profile-list option')");
  // Check actual computed colors across every settings page, including the reported HA page.
  for(const page of ['general','device','profiles','ha','fusion','github','update','about']){
   await run("document.querySelector('[data-page="+page+"]').click()");
   await until("document.querySelector('[data-page="+page+"]')?.getAttribute('aria-current')==='true'");
   const lowContrast=await run(`(()=>{const luminance=s=>{const a=s.match(/\\d+(?:\\.\\d+)?/g).slice(0,3).map(Number).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);return .2126*a[0]+.7152*a[1]+.0722*a[2];};return Array.from(document.querySelectorAll('#ii-settings-dialog .ii-settings-body button:not(:disabled),#ii-settings-dialog .ii-settings-panel input,#ii-settings-dialog .ii-settings-panel select')).filter(e=>{const s=getComputedStyle(e),a=luminance(s.color),b=luminance(s.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)<4.5;}).map(e=>e.textContent||e.id||e.tagName)})()`);
   assert.deepEqual(lowContrast,[],'Settings control contrast: '+page);
   const geometry=await run(`(()=>{const d=document.getElementById('ii-settings-dialog'),head=d.querySelector('header').getBoundingClientRect(),close=d.querySelector('header button').getBoundingClientRect(),foot=d.querySelector('.inspector-save-bar').getBoundingClientRect(),buttons=[...d.querySelectorAll('.ii-settings-panel button')];return {header:head.height,close:[close.width,close.height],footer:foot.height,heights:buttons.map(b=>b.getBoundingClientRect().height),selected:[...d.querySelectorAll('nav button[aria-current=true]')].length,title:d.querySelector('header strong').textContent};})()`);assert(Math.abs(geometry.header-44)<=1&&geometry.close.every(v=>Math.abs(v-28)<=1)&&Math.abs(geometry.footer-50)<=1&&geometry.heights.every(v=>Math.abs(v-32)<=1)&&geometry.selected===1&&geometry.title.startsWith('설정 · '),'Settings geometry: '+JSON.stringify(geometry));
   assert(Math.abs(await run("document.getElementById('ii-settings-dialog').getBoundingClientRect().top")-fixedSettingsTop)<=1,'Settings dialog top moved: '+page);
  }
  console.log('SETTINGS_CONTRAST_OK: all settings pages');
  await run("document.querySelector('[data-page=update]').click()");
  await until("document.querySelector('#ii-update-latest')?.textContent.includes("+JSON.stringify(testUpdateVersion())+")");
  assert.equal(await run("document.querySelector('#ii-update-install').disabled"),false);
  console.log('BETA_UPDATE_UI_OK: simulated newer version and enabled install');
  await run("document.querySelector('[data-page=about]').click()");
  await until("!!document.querySelector('#ii-settings-version')");
  await run("document.querySelector('#ii-settings-dialog header button').click()");
  await until("!document.querySelector('#ii-settings-dialog')");
  console.log('SETTINGS_UNIFIED_OK: gear, shared timing persistence, device/profile/about pages');

  // Inspect rendered controls rather than merely opening and closing a modal.
  const auditModal=async id=>{
   const result=await run(`(()=>{const d=Array.from(document.querySelectorAll('dialog[open]')).at(-1);if(!d)return {missing:true};const fields=d.querySelector('.fields');const bounds=d.getBoundingClientRect();const rgb=s=>{const a=s.match(/\\d+(?:\\.\\d+)?/g)||[];return a.map(Number);};const lum=a=>a.slice(0,3).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((s,n,i)=>s+n*[.2126,.7152,.0722][i],0);const background=e=>{for(let x=e;x;x=x.parentElement){const a=rgb(getComputedStyle(x).backgroundColor);if(a.length===3||a[3]===1)return a;}return [48,48,48];};const controls=Array.from(d.querySelectorAll('button,select,textarea,input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color])')).filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');const poor=[],outside=[];for(const e of controls){const s=getComputedStyle(e),rect=e.getBoundingClientRect(),name=(e.textContent||e.dataset.field||e.title||e.tagName).trim().slice(0,100);if(!e.disabled){const a=lum(rgb(s.color)),b=lum(background(e));if((Math.max(a,b)+.05)/(Math.min(a,b)+.05)<4.5)poor.push(name);}if(rect.left<bounds.left-1||rect.right>bounds.right+1)outside.push(name);}return {poor,outside,overflow:d.scrollWidth-d.clientWidth,fieldsOverflow:fields?fields.scrollWidth-fields.clientWidth:0,count:controls.length};})()`);
   assert(!result.missing&&result.overflow<=1&&result.fieldsOverflow<=1&&!result.poor.length&&!result.outside.length,'Property modal '+id+': '+JSON.stringify(result));return result.count;
  };
  let inspectedControls=0;
  const ids=await run("Array.from(document.querySelectorAll('.ii-library-action:not(:disabled)'),x=>x.dataset.actionId).filter(id=>id!=='fusion-command')");
  for(const id of ids){
   await run("document.querySelector('[data-action-id="+JSON.stringify(id)+"]').click()");
   if(id==='pop-menu'){
    await until("!!document.querySelector('dialog.ii-pop-inline[open]')&&DeckCore.visibleActions(state)[state.selected]?.type==='pop-menu'");
   }else{
    await until("document.querySelector('.ii-action-controls strong')?.dataset.actionType==="+JSON.stringify(id));
    await run("document.querySelector('#ii-action-settings').click()");
   }
   await until("!!document.querySelector('dialog.ii-action-dialog')");
   assert.equal(await run("document.querySelector('dialog.ii-action-dialog[open] .ii-action-title strong').textContent"),await run("document.querySelector('[data-action-id="+JSON.stringify(id)+"] .action-caption').textContent"));
   assert.equal(await run("document.querySelector('dialog.ii-action-dialog[open] .sdk-state-preview')===null"),true);
   if(id==='ha-toggle'||id==='ha-sensor'){
    const caption=id==='ha-toggle'?'연동 기기 추가':'센서 추가';
    await until("Array.from(document.querySelectorAll('dialog.ii-action-dialog[open] button')).some(b=>b.textContent==="+JSON.stringify(caption)+")");
    await run("Array.from(document.querySelectorAll('dialog.ii-action-dialog[open] button')).find(b=>b.textContent==="+JSON.stringify(caption)+").click()");
    // Stress layout with a realistic long entity label, without changing saved data.
    await run("document.querySelectorAll('dialog.ii-action-dialog[open] .ii-ha-fields select').forEach(s=>{s.add(new Option('긴 기기 표시 이름 '.repeat(15)+'sensor.a_very_long_entity_identifier','ci-layout-long'));})");
    if(id==='ha-sensor'){const sensorRows=await run(`(()=>{const d=document.querySelector('dialog.ii-action-dialog[open]');const rows=()=>[...d.querySelectorAll('.ii-ha-sensor-row')];const first=rows()[0],last=rows().at(-1);const before=rows().length;const footer=d.querySelector('.ii-ha-sensor-footer');const layout=!!footer?.querySelector('.ii-ha-sensor-footer-tools')&&!!first.querySelector('.ii-ha-sensor-grip')&&!!first.querySelector('.ii-ha-sensor-remove');const dt=new DataTransfer();last.querySelector('.ii-ha-sensor-grip').dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));first.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dt,clientY:first.getBoundingClientRect().top+1}));rows()[0].querySelector('.ii-ha-sensor-remove').click();return {before,after:rows().length,layout};})()`);assert(sensorRows.layout&&sensorRows.after===sensorRows.before-1);}
    inspectedControls+=await auditModal(id+' populated row');
   }
   if(id==='github-multi'){
    await until("Array.from(document.querySelectorAll('dialog.ii-action-dialog[open] button')).some(b=>b.textContent==='저장소 추가')");
    await run("Array.from(document.querySelectorAll('dialog.ii-action-dialog[open] button')).find(b=>b.textContent==='저장소 추가').click()");
    await until("!!document.querySelector('dialog.ii-action-dialog[open] .ii-github-target')");
    const githubRows=await run(`(()=>{const d=document.querySelector('dialog.ii-action-dialog[open]');const add=d.querySelector('.ii-github-add');add.click();const cards=Array.from(d.querySelectorAll('.ii-github-target'));const first=cards.at(-2),last=cards.at(-1);for(const [card,value] of [[first,'CI first'],[last,'CI second']]){const input=card.querySelector('input');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}const dt=new DataTransfer();last.querySelector('.ii-github-drag-handle').dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));first.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dt,clientY:first.getBoundingClientRect().top+1}));const ordered=Array.from(d.querySelectorAll('.ii-github-target input')).map(e=>e.value);const moved=d.querySelectorAll('.ii-github-target');const rail=moved[moved.length-2].querySelector('.ii-github-row-tools');const grip=rail.querySelector('.ii-github-drag-handle').getBoundingClientRect(),remove=rail.querySelector('.ii-github-remove').getBoundingClientRect(),inputs=rail.previousElementSibling.getBoundingClientRect();rail.querySelector('.ii-github-remove').click();return {ordered:ordered.slice(-2),countBefore:cards.length,countAfter:d.querySelectorAll('.ii-github-target').length,stacked:grip.bottom<=remove.top&&grip.width<=30&&remove.width<=30&&grip.height>40&&remove.height>40&&Math.abs(grip.top-inputs.top)<=1&&Math.abs(remove.bottom-inputs.bottom)<=1&&Math.abs(grip.height-remove.height)<=1};})()`);
    assert.deepEqual(githubRows.ordered,['CI second','CI first']);
    assert.equal(githubRows.countAfter,githubRows.countBefore-1);assert(githubRows.stacked,JSON.stringify(githubRows));
    console.log('GITHUB_TARGET_LAYOUT_OK: compact handles, drag reorder, delete');

   }
   if(id==='github-build'||id==='github-multi'){const footerLayout=await run(`(()=>{const d=document.querySelector('dialog.ii-action-dialog[open]'),footer=d.querySelector('.ii-github-footer'),refresh=footer?.querySelector('.ii-github-refresh'),buttons=footer?[...footer.querySelectorAll('button')]:[];if(!refresh||buttons.length!==3)return false;const r=refresh.getBoundingClientRect(),rects=buttons.map(b=>b.getBoundingClientRect());return rects.every(x=>Math.abs(x.height-r.height)<=1&&Math.abs(x.top-r.top)<=1)&&Math.abs(r.left-footer.getBoundingClientRect().left-parseFloat(getComputedStyle(footer).paddingLeft))<=2&&r.right<rects[1].left;})()`);assert(footerLayout,'GitHub footer alignment and button height');}
    if(['open-app','terminal','terminal-admin','folder-shortcut'].includes(id)){
     const row=await run(`(()=>{const d=document.querySelector('dialog.ii-action-dialog[open]'),r=d.querySelector('.ii-program-options');if(!r)return null;const labels=[...r.querySelectorAll('label')],rects=labels.map(x=>x.getBoundingClientRect());return {count:labels.length,hold:[...r.querySelectorAll('[data-field=hold] option')].map(o=>o.value),nowrap:labels.every(x=>getComputedStyle(x).whiteSpace==='nowrap'),sameLine:rects.every(x=>Math.abs(x.top-rects[0].top)<=2),overflow:r.scrollWidth-r.clientWidth};})()`);
     assert(row&&row.count===(id==='open-app'?3:2)&&row.nowrap&&row.sameLine&&row.overflow<=1,'Program option row: '+JSON.stringify(row));
     if(id==='open-app'){
      assert.deepEqual(row.hold,['none','close','force']);
      const aligned=await run(`(()=>{const d=document.querySelector('dialog.ii-action-dialog[open]'),r=d.querySelector('.ii-program-options'),h=r?.querySelector('[data-field=hold]'),app=d.querySelector('[data-field=app]'),args=d.querySelector('[data-field=args]');if(!h||!app||!args)return false;const x=h.getBoundingClientRect().left;return Math.abs(x-app.getBoundingClientRect().left)<=1&&Math.abs(x-args.getBoundingClientRect().left)<=1&&['foreground','preventDuplicate'].every((k,i)=>{const c=r.querySelector('[data-field='+k+']'),l=c?.parentElement.querySelector('label');return c&&l&&c.getBoundingClientRect().right<=l.getBoundingClientRect().left&&l.textContent===(i?'중복 실행 방지':'창 맨 앞으로');});})()`);
      assert(aligned,'Open program field alignment and leading checkboxes');
     }
     const shared=await run(`(()=>{const r=document.querySelector('dialog.ii-action-dialog[open] .ii-program-options'),h=r.querySelector('[data-field=hold]'),a=r.querySelector('[data-field=foreground]'),b=r.querySelector('[data-field=preventDuplicate],[data-field=alwaysNewWindow]');return [a,b].every((c,i)=>{const l=c.parentElement.querySelector('label'),s=getComputedStyle(c),x=c.getBoundingClientRect();return s.appearance==='none'&&s.borderTopLeftRadius==='50%'&&x.width===x.height&&x.right<=l.getBoundingClientRect().left&&l.textContent===(i?(b.dataset.field==='alwaysNewWindow'?'중복 열기 방지':'중복 실행 방지'):'창 맨 앞으로');})&&(!h||a.getBoundingClientRect().left-h.getBoundingClientRect().right>=15)&&r.scrollWidth-r.clientWidth<=1;})()`);
     assert(shared,'Shared execution option circles, labels and spacing: '+id);
     console.log('II_PROGRAM_OPTIONS_ROW_OK: '+id);
    }
   const clearContract=await run(`(()=>{const d=document.querySelector('dialog.ii-action-dialog[open]');const fields=[...d.querySelectorAll('.fields input[data-field]')].filter(x=>['text','url','search','tel','email'].includes(x.type)&&!x.readOnly);return fields.every(x=>x.parentElement.classList.contains('ii-clear-field')&&x.parentElement.querySelector('button.ii-clear-input')?.type==='button');})()`);
   assert(clearContract,'Common clear input contract: '+id);
   if(['open-app','file-open','folder-shortcut','open'].includes(id)){
    const clear=await run(`(()=>{const d=document.querySelector('dialog.ii-action-dialog[open]'),x=d.querySelector('[data-field=path],[data-field=app]');if(!x||x.readOnly)return null;const b=x.parentElement.querySelector('.ii-clear-input'),original=x.value;let changes=0;x.addEventListener('change',()=>changes++);x.value='C:/CI clear probe';x.dispatchEvent(new Event('change',{bubbles:true}));const r=x.getBoundingClientRect(),q=b.getBoundingClientRect(),visible=getComputedStyle(b).visibility==='visible',inside=q.left>=r.left&&q.right<=r.right&&q.top>=r.top&&q.bottom<=r.bottom;b.click();const empty=x.value===''&&getComputedStyle(b).visibility==='hidden'&&changes===2;x.value=original;x.dispatchEvent(new Event('change',{bubbles:true}));return {inside,visible,empty};})()`);
    assert(clear&&clear.inside&&clear.visible&&clear.empty,'Common clear field behavior: '+id+' '+JSON.stringify(clear));
    if(id==='folder-shortcut')assert.equal(await run("document.querySelector('dialog.ii-action-dialog[open] [data-field=alwaysNewWindow]').dataset.inverted"),'true');
    console.log('II_COMMON_CLEAR_FIELD_OK: '+id);
   }
   inspectedControls+=await auditModal(id);

   if(id==='pop-menu'){
    await run("Array.from(document.querySelectorAll('dialog.ii-pop-inline[open] > .ii-pop-footer > button')).find(b=>b.textContent.trim()==='취소').click()");
   }else{
    await run("document.querySelector('dialog.ii-action-dialog[open] .ii-action-title button').click()");
   }
   await until("!document.querySelector('dialog.ii-action-dialog')");
  }
  console.log('BASIC_CATALOG_MODAL_OK: '+ids.length+' enabled action modals');
  console.log('PROPERTY_MODAL_AUDIT_OK: '+ids.length+' action modals, '+inspectedControls+' rendered controls (including HA added rows and GitHub multi)');
  // Compile a harmless, uniquely named Windows EXE: the marker proves actual execution.
  const probeDir=path.join(app.getPath('userData'),'program launch probe');
  fs.mkdirSync(probeDir,{recursive:true});
  const probeExe=path.join(probeDir,'DeckForgeIIProgramProbe.exe'),probeSrc=path.join(probeDir,'probe.cs'),marker=path.join(probeDir,'launched.txt');
  fs.writeFileSync(probeSrc,'using System; using System.IO; class Probe { [STAThread] static void Main() { File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"launched.txt"), Environment.CurrentDirectory); } }');
  const csc=path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
  require('node:child_process').execFileSync(csc,['/nologo','/target:winexe','/platform:x64','/out:'+probeExe,probeSrc],{windowsHide:true,stdio:'inherit'});
  selfTestProgramPath=probeExe;
  await run("document.querySelector('[data-action-id=open-app]').click()");
  await until("document.querySelector('.ii-action-controls strong')?.dataset.actionType==='open-app'");
  await run("document.querySelector('#ii-action-settings').click()");
  await until("!!document.querySelector('dialog.ii-action-dialog[open]')");
   await run("(()=>{const h=document.querySelector('dialog.ii-action-dialog[open] [data-field=hold]');if(!h||h.disabled)throw Error('primary hold option missing');h.value='force';h.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await run("document.querySelector('dialog.ii-action-dialog[open] [data-path-picker=app]').click()");
  await until("document.querySelector('dialog.ii-action-dialog[open] [data-field=app]')?.value==="+JSON.stringify(probeExe));
  await run("Array.from(document.querySelectorAll('dialog.ii-action-dialog[open] .inspector-save-bar button')).find(b=>b.textContent==='확인').click()");
  await until("!document.querySelector('dialog.ii-action-dialog')");
  // The real Windows metadata and icon helpers have sequential 5s + 8s
  // timeouts, followed by Electron fallback. Do not conflate that wait with
  // the dirty/save assertion.
  for(let attempt=0;attempt<300&&await run("!!window.iconLabArtworkPending");attempt++)await new Promise(r=>setTimeout(r,100));
  assert.equal(await run("!!window.iconLabArtworkPending"),false,'Windows artwork extraction did not finish');
  assert.equal(await run("document.querySelector('#inspector .inspector-save')?.disabled"),false,'Program path must be an unsaved inspector change');
  const warningBefore=await run("JSON.stringify(state)");
  const warningSnapshot=await run("inspectorSession.snapshot");
  await run("document.querySelector('#key-grid [data-index=\"13\"]').click()");
  await until("!!document.querySelector('#inspector-unsaved-dialog[open] .ii-unsaved-details')");
  const review=await run("(()=>{const d=document.querySelector('#inspector-unsaved-dialog');return {text:d.querySelector('.ii-unsaved-details').textContent,buttons:[...d.querySelectorAll('button')].map(b=>b.textContent)}})()");
  assert(review.text.includes('대상:')&&review.text.includes('변경 항목:')&&review.text.includes('프로그램'),'Missing actual program draft details: '+JSON.stringify(review));
  assert.deepEqual(review.buttons,['변경된 속성창 열기','변경 취소','저장']);
  await run("document.querySelector('#inspector-unsaved-dialog button').click()");
  assert.equal(await run("JSON.stringify(state)"),warningBefore);assert.equal(await run("inspectorSession.snapshot"),warningSnapshot);
  assert.equal(await run("document.querySelector('#inspector .inspector-save')?.disabled"),false);
  await run("window.clearD200XWarningPresses();window.IIHandleUnsavedWarningInput({index:13,kind:1,state:1,pressed:true});window.IIHandleUnsavedWarningInput({index:13,kind:1,state:0,pressed:false});true;");
  await until("!!document.querySelector('#inspector-unsaved-dialog[open] .ii-unsaved-details')");
  await run("document.querySelector('#inspector-unsaved-dialog button').click()");
  assert.equal(await run("JSON.stringify(state)"),warningBefore);
  assert.equal(await run("inspectorSession.dirty"),true);
  console.log('II_UNSAVED_REVIEW_OK: editor and physical wide warning, actual changed program, draft and save state retained');
  await run("document.querySelector('#inspector .inspector-save').click()");
  await until("document.querySelector('#inspector .action-preview-test')?.disabled===false");
  assert(await run("document.querySelector('#inspector .action-preview-test').getBoundingClientRect().height>0"));
  assert.equal(await run("DeckCore.visibleActions(state)[state.selected].settings.app"),probeExe);
   assert.equal(await run("DeckCore.visibleActions(state)[state.selected].settings.hold"),'force');
   console.log('II_PROGRAM_HOLD_SETTING_OK: force saved through primary modal');
  await run("document.querySelector('#inspector .action-preview-test').click()");
  for(let n=0;n<200&&!fs.existsSync(marker);n++)await new Promise(r=>setTimeout(r,100));
  assert(fs.existsSync(marker),'EXE did not launch through UI/SDK. Status: '+await run("document.getElementById('ii-action-status')?.textContent"));
  const canonicalDirectory=value=>fs.realpathSync.native(value).toLowerCase();
  assert.equal(canonicalDirectory(fs.readFileSync(marker,'utf8')),canonicalDirectory(probeDir),'EXE working directory');
  await until("document.getElementById('ii-action-status')?.textContent.includes('SDK 실행 요청 완료')");
  selfTestProgramPath=null;
  console.log('PROGRAM_OPEN_E2E_OK: picker, confirm, save, SDK run, real EXE marker, working directory');
  // Real GET through the official SDK onRun path and reused Windows handler; loopback only.
  const http=require('node:http');let requests=0;
  const local=http.createServer((req,res)=>{requests++;res.end('ok');});
  await new Promise(ok=>local.listen(0,'127.0.0.1',ok));
  try{
   const received=await runSDK(0,'website',{url:'http://127.0.0.1:'+local.address().port+'/',open:'get'});
   assert.equal(received.type,'website');
   assert.equal(await windowsAction('open-website',{url:received.settings.url,mode:received.settings.open}),true);
   assert.equal(requests,1);
  }finally{await new Promise(ok=>local.close(ok));}
  console.log('ACTION_LAB_SMOKE_OK: action-only modal and actual HTTP GET');
  // Empty slot registration and explicit occupied-slot replacement, through DOM drop events.
  const drop=(slot,id)=>run("(()=>{const dt=new DataTransfer();dt.setData('application/x-d200x-action',"+JSON.stringify(id)+");document.querySelector('#key-grid [data-index=\""+slot+"\"]').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));})()");
  await drop(4,'website');
  await until("DeckCore.visibleActions(state)[4]?.type==='website'");
  assert.equal(await run("DeckCore.visibleActions(state)[4].title"),'웹페이지');
  assert.equal(await run("!!document.querySelector('#ii-replace-action[open]')"),false);
  await drop(4,'open-app');
  await until("!!document.querySelector('#ii-replace-action[open]')");
  await run("Array.from(document.querySelectorAll('#ii-replace-action button')).find(x=>x.textContent==='취소').click()");
  await until("!document.querySelector('#ii-replace-action')");
  assert.equal(await run("DeckCore.visibleActions(state)[4]?.type"),'website');
  await drop(4,'open-app');
  await until("!!document.querySelector('#ii-replace-action[open]')");
  await run("Array.from(document.querySelectorAll('#ii-replace-action button')).find(x=>x.textContent==='변경').click()");
  await until("DeckCore.visibleActions(state)[4]?.type==='open-app'");
  assert.equal(await run("DeckCore.visibleActions(state)[4].title"),'프로그램 열기');
  await until("document.querySelector('#key-grid [data-index=\"4\"] .ii-visual')?.dataset.sdkType==='1'");
  console.log('FULL_LAYOUT_DROP_OK: 14 screen positions, 5 physical controls, profile/page, empty drop, cancel and confirm replacement');
  // Category preferences must survive reconstruction of the entire catalogue.
  const category=await run("document.querySelector('.ii-group-title').textContent");
  await run("document.querySelector('.ii-group-title').click();renderLibrary()");
  assert.equal(await run("document.querySelector('.ii-group-title').getAttribute('aria-expanded')"),'false');
  assert.equal(await run("JSON.parse(localStorage.getItem('deckforge-ii-basic-action-folds')).includes("+JSON.stringify(category)+")"),true);
  await run("document.querySelector('.ii-group-title').click();renderLibrary()");
  assert.equal(await run("document.querySelector('.ii-group-title').getAttribute('aria-expanded')"),'true');
  console.log('CATALOG_FOLD_OK: collapse, redraw, persistence, expand');
  assert.deepEqual(await pressSDK(4,true),{slot:4,pressed:true});
  assert.deepEqual(await pressSDK(4,false),{slot:4,pressed:false});
  console.log('SDK_PRESS_EVENTS_OK: original keydown and keyup callbacks');
  const gifRequest={slot:12,data:gifUri,text:'SDK GIF regression'};
  const firstGif=await output(gifRequest),secondGif=await output(gifRequest);
  assert.equal(firstGif.type,3);assert.equal(firstGif.gifdata,gifUri);assert.equal(firstGif,secondGif);
  const simultaneous=await Promise.all([output({...gifRequest,text:'SDK GIF concurrent'}),output({...gifRequest,text:'SDK GIF concurrent'})]);
  assert.equal(simultaneous[0],simultaneous[1]);assert.equal(simultaneous[0].textData,'SDK GIF concurrent');
  console.log('SDK_GIF_REUSE_OK: actual SDK round trip and duplicate reuse');
  const fake=new TestDeck();
  await deviceHost.attach(fake);
  await until("!window.D200XPageEntryPending()");
  assert(fake.pages.length>0,'complete USB page was not written');
  const zip=await require('jszip').loadAsync(fake.pages.at(-1));
  const manifest=JSON.parse(await zip.file('manifest.json').async('string'));
  assert.equal(Object.keys(manifest).length,14);
  // Start with an unconfigured Fusion key on the virtual device, then edit,
  // save, and compare the transmitted bitmap to the live resolved artwork.
  const fusionSavedState=await run("JSON.stringify(state)");
  try{
   await run("(()=>{inspectorSession=null;const a=newAction('fusion-command');currentPage()[5]=a;state.selected=5;activePressTab='single';persist();render();})()");
   await new Promise(r=>setTimeout(r,600));
   await run("window.iconLabConfigureIntegration('fusion-command',5);true;");
   await until("window.IIFusion.panelOpen()");
   const firstPrior=fake.pages.length+fake.keys.length;
   assert(await run("window.IIFusion.insert({id:'DrawPolyline',name:'폴리선'})"));
   await until("!inspectorSession?.dirty&&window.getD200XDisplayItem(currentPage()[5],5)?.icon?.kind==='file'");
   const firstExpected=Buffer.from(await run("window.renderDeckKeyImage(window.getD200XDisplayItem(currentPage()[5],5),5)"),'base64');
   let firstMatch=false;for(let i=0;i<60&&!firstMatch;i++){
    for(const bytes of [...fake.pages.slice(-3),...fake.keys.slice(-6)]){
     const z=await require('jszip').loadAsync(bytes),man=JSON.parse(await z.file('manifest.json').async('string')),name=man['0_1']?.ViewParam?.[0]?.Icon;
     if(name&&(await z.file(name).async('nodebuffer')).equals(firstExpected)){firstMatch=true;break;}
    }
    if(!firstMatch)await new Promise(r=>setTimeout(r,100));
   }
   assert(firstMatch&&fake.pages.length+fake.keys.length>firstPrior,'First Fusion command missing from device ZIP before Save');
   console.log('FUSION_FIRST_ASSIGN_OK: first command automatically committed and transmitted without Save');
   const prior=fake.pages.length+fake.keys.length;
   await run("(()=>{const a=currentPage()[5];a.settings.commandId='Extrude';a.settings.commandName='돌출';a.title='돌출';persistInspectorChange();renderGrid([5]);renderInspector();})()");
   await until("window.getD200XDisplayItem(currentPage()[5],5)?.icon?.kind==='file'");
   await new Promise(r=>setTimeout(r,350)); // draft repaint must not consume the commit
   await run("document.querySelector('#inspector .inspector-save').click();true;");
   await until("!inspectorSession?.dirty&&window.getD200XDisplayItem(currentPage()[5],5)?.title==='돌출'");
   const fusionExpected=Buffer.from(await run("window.renderDeckKeyImage(window.getD200XDisplayItem(currentPage()[5],5),5)"),'base64');
   let match=false;for(let i=0;i<60&&!match;i++){
    for(const bytes of [...fake.pages.slice(-3),...fake.keys.slice(-6)]){
     const z=await require('jszip').loadAsync(bytes),man=JSON.parse(await z.file('manifest.json').async('string')),name=man['0_1']?.ViewParam?.[0]?.Icon;
     if(name&&(await z.file(name).async('nodebuffer')).equals(fusionExpected)){match=true;break;}
    }
    if(!match)await new Promise(r=>setTimeout(r,100));
   }
   assert(match&&fake.pages.length+fake.keys.length>prior,'Saved Fusion artwork/title missing from actual device ZIP');
   console.log('FUSION_DEVICE_SAVE_OK: saved command name and resolved icon reach virtual HID');
  }finally{await run("state=DeckCore.migrateState(JSON.parse("+JSON.stringify(fusionSavedState)+"));inspectorSession=null;persist();render();true;");}
  let hits=0;const usbHTTP=http.createServer((_req,res)=>{hits++;res.end('ok');});
  await new Promise(ok=>usbHTTP.listen(0,'127.0.0.1',ok));
  try{
   await run("(()=>{inspectorSession=null;state.selected=4;const item=newAction('website');item.settings.url='http://127.0.0.1:"+usbHTTP.address().port+"/';item.settings.open='get';currentPage()[5]=item;persist(false);render();})()");
   const before=fake.pages.length+fake.keys.length;await until("!window.D200XPageEntryPending()");
   for(let i=0;i<100&&fake.pages.length+fake.keys.length===before;i++)await new Promise(r=>setTimeout(r,100));
   assert(fake.pages.length+fake.keys.length>before,'updated key/page missing');
   fake.emit('key',{kind:1,index:5,state:1,pressed:true});
   fake.emit('key',{kind:1,index:5,state:0,pressed:false});
   for(let i=0;i<100&&!hits;i++)await new Promise(r=>setTimeout(r,100));
   assert.equal(hits,1,'unselected physical key should execute once through SDK');
   assert.equal(await run("state.selected"),4);
   // Saved POP -> physical LCD -> display-only popup -> knob selection -> official SDK -> real loopback GET.
   const popSaved=await run("JSON.stringify(state)");
   try{
    await run("(()=>{inspectorSession=null;const a=newAction('pop-menu'),b=newAction('website');a.settings.popKnob=1;b.settings.url="+JSON.stringify('http://127.0.0.1:'+usbHTTP.address().port+'/pop')+";b.settings.open='get';a.settings.popSlots[0]=b;currentPage()[5]=a;DeckCore.setSharedPopMenu(state,a);persist(false);render();})()");
    await until("!window.D200XPageEntryPending()&&window.iiUpdateSafe()");
    fake.emit('key',{kind:1,index:5,state:1,pressed:true});fake.emit('key',{kind:1,index:5,state:0,pressed:false});
    for(let i=0;i<100&&(!popTest.window||!popTest.window.isVisible());i++)await new Promise(r=>setTimeout(r,100));
    assert(popTest.window?.isVisible(),'Saved POP did not open');
    await until("window.IIPopTriggerIdle()");
    fake.emit('key',{kind:1,index:5,state:1,pressed:true});fake.emit('key',{kind:1,index:5,state:0,pressed:false});
    for(let i=0;i<100&&popTest.window;i++)await new Promise(r=>setTimeout(r,100));
    assert(!popTest.window,'Same physical POP key must close the menu');assert.equal(hits,1,'Closing POP must not execute a command');
    await until("window.IIPopTriggerIdle()&&window.iiUpdateSafe()");
    fake.emit('key',{kind:1,index:5,state:1,pressed:true});fake.emit('key',{kind:1,index:5,state:0,pressed:false});
    for(let i=0;i<100&&(!popTest.window||!popTest.window.isVisible());i++)await new Promise(r=>setTimeout(r,100));
    assert(popTest.window?.isVisible(),'POP must reopen after toggle close');
    console.log('II_POP_TRIGGER_TOGGLE_OK: same physical LCD key closes without execution, then reopens');
    fake.emit('key',{kind:2,index:17,state:1,pressed:true});fake.emit('key',{kind:2,index:17,state:0,pressed:false});
    for(let i=0;i<100&&hits<2;i++)await new Promise(r=>setTimeout(r,100));assert.equal(hits,2,'POP website GET must execute once');
    await until("window.iiUpdateSafe()");assert(!popTest.window);assert.equal(await run("state.selected"),4);
    console.log('II_POP_EXECUTION_GET_OK: physical POP, selected saved action, real SDK, one HTTP GET');
    // Both side gestures point at the saved LCD configuration, with no local menu.
    await run("(()=>{const binding=DeckCore.controlBinding(state,14);binding.down=DeckCore.makeSideAction({navigation:'pop-menu'});binding.sideHold=DeckCore.makeSideAction({navigation:'pop-menu'});persist(false);render();})()");
    await until("!window.D200XPageEntryPending()&&window.iiUpdateSafe()&&window.IIPopTriggerIdle()");
    assert.equal(await run("window.IIPopTriggerSnapshot(14)?.knob"),1);
    assert.equal(await run("window.IIPopTriggerSnapshot(19)?.knob"),1);
    for(const hold of [false,true]){
     const before=hits;
     fake.emit('key',{kind:1,index:15,state:1,pressed:true});
     if(hold)await new Promise(r=>setTimeout(r,800));
     fake.emit('key',{kind:1,index:15,state:0,pressed:false});
     for(let i=0;i<100&&(!popTest.window||!popTest.window.isVisible());i++)await new Promise(r=>setTimeout(r,100));
     assert(popTest.window?.isVisible(),'Shared POP side '+(hold?'hold':'down')+' did not open');
     await until("window.IIPopTriggerIdle()");
     fake.emit('key',{kind:2,index:17,state:1,pressed:true});fake.emit('key',{kind:2,index:17,state:0,pressed:false});
     for(let i=0;i<100&&hits===before;i++)await new Promise(r=>setTimeout(r,100));
     assert.equal(hits,before+1,'Shared side POP must execute the same GET once');
     await until("window.iiUpdateSafe()&&window.IIPopTriggerIdle()");assert(!popTest.window);
    }
    console.log('II_POP_SHARED_SIDE_OK: one saved menu, LCD and side short/hold, real SDK, loopback GET');
    // Exercise saved POP/hardware/SDK dispatch; mock only foreground and
    // final Windows injection so CI cannot send keys to the runner desktop.
    const capture=windowsAction.capturePopForeground,captureTarget=windowsAction.capturePopTarget,readApp=windowsAction.readPopTargetApp,activate=windowsAction.activatePopTarget,send=windowsAction.sendPopHotkey,forwarded=[];
    const ticket='1:4294967295:3';
    try{
     let active='2:99:4';windowsAction.capturePopForeground=async()=>active;
     windowsAction.capturePopTarget=async()=>ticket;
     windowsAction.activatePopTarget=async(target,prior,before)=>{before();assert.equal(target,ticket);assert.equal(prior,active);active=target;return true;};
     windowsAction.readPopTargetApp=async target=>{assert.equal(target,ticket);return 'C:\\CI\\한글.exe';};
     windowsAction.sendPopHotkey=async(keys,target,before)=>{before();forwarded.push({keys,target});return true;};
     await run("(()=>{inspectorSession=null;const a=newAction('pop-menu'),b=newAction('hotkey');a.settings.popKnob=1;b.settings.keys='Ctrl+C';a.settings.popMode='foreground';a.settings.popSlots[0]=DeckCore.createAction('text');a.settings.popApps=[{path:'C:/CI/한글.exe',slots:[b]}];currentPage()[5]=a;DeckCore.setSharedPopMenu(state,a);persist(false);render();})()");
     await until("!window.D200XPageEntryPending()&&window.iiUpdateSafe()");
     fake.emit('key',{kind:1,index:5,state:1,pressed:true});fake.emit('key',{kind:1,index:5,state:0,pressed:false});
     for(let i=0;i<100&&(!popTest.window||!popTest.window.isVisible());i++)await new Promise(r=>setTimeout(r,100));
     assert(popTest.window?.isVisible(),'POP hotkey menu did not open');
     const context=fs.readFileSync(logFile,'utf8').split('\n').filter(Boolean).map(JSON.parse).reverse().find(x=>x.kind==='pop-app-context');
     assert.equal(context?.recognized,true);assert.equal(context?.app,'한글.exe');assert.equal(context?.matched,true);assert(!Object.hasOwn(context,'path'));
     fake.emit('key',{kind:2,index:17,state:1,pressed:true});fake.emit('key',{kind:2,index:17,state:0,pressed:false});
     for(let i=0;i<100&&!forwarded.length;i++)await new Promise(r=>setTimeout(r,100));
     assert.deepEqual(forwarded,[{keys:'Ctrl+C',target:ticket}]);assert(!popTest.window);
     assert.equal(await run("state.selected"),4);
     console.log('II_POP_HOTKEY_DISPATCH_OK: saved hotkey, physical POP, real SDK, one guarded request; OS injection mocked');
    }finally{windowsAction.capturePopForeground=capture;windowsAction.capturePopTarget=captureTarget;windowsAction.readPopTargetApp=readApp;windowsAction.activatePopTarget=activate;windowsAction.sendPopHotkey=send;}
    const sendText=windowsAction.sendPopText,textForwarded=[];
    try{
     windowsAction.capturePopForeground=async()=>ticket;
     windowsAction.capturePopTarget=async()=>ticket;windowsAction.readPopTargetApp=async()=>null;
     windowsAction.sendPopText=async(text,enter,mode,target,before)=>{before();textForwarded.push({text,enter,mode,target});return true;};
     for(const [mode,enter] of [['typing',false],['clipboard',true]]){
      const count=textForwarded.length;
      await run("(()=>{inspectorSession=null;const a=newAction('pop-menu'),b=newAction('text');a.settings.popKnob=1;b.settings.body='한글 ABC';b.settings.mode="+JSON.stringify(mode)+";b.settings.enter="+enter+";a.settings.popSlots[0]=b;currentPage()[5]=a;DeckCore.setSharedPopMenu(state,a);persist(false);render();})()");
      await until("!window.D200XPageEntryPending()&&window.iiUpdateSafe()");
      fake.emit('key',{kind:1,index:5,state:1,pressed:true});fake.emit('key',{kind:1,index:5,state:0,pressed:false});
      for(let i=0;i<100&&(!popTest.window||!popTest.window.isVisible());i++)await new Promise(r=>setTimeout(r,100));
      assert(popTest.window?.isVisible(),'POP text menu did not open');
      const context=fs.readFileSync(logFile,'utf8').split('\n').filter(Boolean).map(JSON.parse).reverse().find(x=>x.kind==='pop-app-context');
      assert.equal(context?.recognized,false);assert.equal(context?.app,null);assert.equal(context?.matched,false);
      fake.emit('key',{kind:2,index:17,state:1,pressed:true});fake.emit('key',{kind:2,index:17,state:0,pressed:false});
      for(let i=0;i<100&&textForwarded.length===count;i++)await new Promise(r=>setTimeout(r,100));
      assert.deepEqual(textForwarded[count],{text:'한글 ABC',enter,mode,target:ticket});assert(!popTest.window);
     }
     assert.equal(textForwarded.length,2);
     console.log('II_POP_TEXT_DISPATCH_OK: saved Unicode text, typing and clipboard/Enter, real SDK, guarded requests; OS injection mocked');
    }finally{windowsAction.capturePopForeground=capture;windowsAction.capturePopTarget=captureTarget;windowsAction.readPopTargetApp=readApp;windowsAction.sendPopText=sendText;}
    const runFusion=fusion.run,fusionCalls=[];
    try{
     fusion.run=async id=>{fusionCalls.push(id);return runFusion(id);};
     windowsAction.readPopTargetApp=async()=> 'C:\\CI\\Fusion.exe';
     await run("(()=>{inspectorSession=null;const a=newAction('pop-menu'),b=newAction('fusion-command');a.settings.popKnob=1;a.settings.popMode='foreground';b.settings.commandId='CICommand';b.settings.commandName='CI 명령';a.settings.popApps=[{path:'C:/CI/Fusion.exe',slots:[b]}];currentPage()[5]=a;DeckCore.setSharedPopMenu(state,a);persist(false);render();})()");
     await until("!window.D200XPageEntryPending()&&window.iiUpdateSafe()");
     for(const [fg,expected] of [[ticket,false],['1:1:3',true]]){
      windowsAction.capturePopForeground=async()=>fg;windowsAction.capturePopTarget=async()=>fg;
      const count=fs.readFileSync(logFile,'utf8').split('\n').filter(x=>x.includes('"kind":"pop-fusion-result"')).length;
      fake.emit('key',{kind:1,index:5,state:1,pressed:true});fake.emit('key',{kind:1,index:5,state:0,pressed:false});
      for(let i=0;i<100&&(!popTest.window||!popTest.window.isVisible());i++)await new Promise(r=>setTimeout(r,100));
      assert(popTest.window?.isVisible(),'POP Fusion menu did not open');
      fake.emit('key',{kind:2,index:17,state:1,pressed:true});fake.emit('key',{kind:2,index:17,state:0,pressed:false});
      let records=[];
      for(let i=0;i<100;i++){records=fs.readFileSync(logFile,'utf8').split('\n').filter(Boolean).map(JSON.parse).filter(x=>x.kind==='pop-fusion-result');if(records.length>count)break;await new Promise(r=>setTimeout(r,100));}
      assert.equal(records.length,count+1);assert.equal(records.at(-1).ok,expected);
      assert.equal(fusionCalls.length,expected?1:0);assert(!popTest.window);
      await until("window.iiUpdateSafe()");
     }
     assert.deepEqual(fusionCalls,['CICommand']);console.log('II_POP_FUSION_OK: saved command, mock HID, SDK, existing Fusion host, PID mismatch blocked; no real Fusion');
    }finally{fusion.run=runFusion;windowsAction.capturePopForeground=capture;windowsAction.capturePopTarget=captureTarget;windowsAction.readPopTargetApp=readApp;}
   }finally{popTest.cancel('ci-pop-cleanup');await run("state=DeckCore.migrateState(JSON.parse("+JSON.stringify(popSaved)+"));inspectorSession=null;persist();render();true;");}
   // One physical Logic key, with independently configured GET targets.
   const received=[];usbHTTP.removeAllListeners('request');usbHTTP.on('request',(req,res)=>{received.push(req.url);res.end('ok');});
   await run("(()=>{const mk=p=>{const a=newAction('website');a.settings.url='http://127.0.0.1:"+usbHTTP.address().port+"/'+p;a.settings.open='get';return a;};inspectorSession=null;const logic=newAction('logic');logic.slots={single:mk('single'),double:mk('double'),hold:mk('hold')};currentPage()[6]=logic;const folder=newAction('folder');folder.title='시스템';currentPage()[7]=folder;persist(false);render();})()");
   const wait=ms=>new Promise(r=>setTimeout(r,ms));
   await wait(800);
   const key=(index,pressed)=>fake.emit('key',{kind:1,index,state:pressed?1:0,pressed});
   key(6,true);key(6,false);key(6,true);key(6,false);
   for(let i=0;i<50&&!received.includes('/double');i++)await wait(100);
   assert.deepEqual(received,['/double']);
   key(6,true);await wait(750);key(6,false);
   for(let i=0;i<50&&!received.includes('/hold');i++)await wait(100);
   assert.deepEqual(received,['/double','/hold']);
   key(7,true);key(7,false);await until("state.folderPath?.length===1");await until("!window.D200XPageEntryPending()");
   const folderBackAudit=await run(`(async()=>{
     const info=window.iiTestFolderBackInfo();
     const item={type:'folder-back',title:'뒤로',icon:{kind:'glyph',glyph:'↩'},titleStyle:DeckCore.TITLE};
     const prepared=window.prepareDeckKeyImage(item,13),preview=await prepared.render(),device=await window.iiTestDeviceImage(item,13);
     const blank=()=>Array(19).fill(null),root=DeckCore.createAction('folder'),child=DeckCore.createAction('folder');
     root.title='폴더';root.settings.stateTitles={first:{enabled:true,title:'시스템'},second:{enabled:false,title:'다른 제목'}};root.pages=[blank()];root.pageIndex=1;root.pages[0][2]=child;
     child.title='유틸리티';child.pages=[blank(),blank()];child.pageIndex=1;
     const model={pages:[blank()],page:0,pinned:blank(),folderPath:[4,2]};model.pinned[4]=root;
     const nested=window.iiTestFolderBackInfo(model);
     DeckCore.changeFolderPage(model,2);const next=window.iiTestFolderBackInfo(model);
     child.title='네트워크';const renamed=window.iiTestFolderBackInfo(model);
     return {info,nested,next,renamed,format:device.format,same:preview===device.png,signature:JSON.parse(prepared.signature).folderBack,png:device.png};
   })()`);
   assert.deepEqual(folderBackAudit.info,{names:['시스템'],depth:1,page:1,total:1});
   assert.deepEqual(folderBackAudit.signature,folderBackAudit.info);
   assert.deepEqual(folderBackAudit.nested,{names:['시스템','유틸리티'],depth:2,page:2,total:3});
   assert.deepEqual(folderBackAudit.next,{names:['시스템','유틸리티'],depth:2,page:3,total:3});
   assert.deepEqual(folderBackAudit.renamed,{names:['시스템','네트워크'],depth:2,page:3,total:3});
   assert.equal(folderBackAudit.format,'png');assert(folderBackAudit.same);
   const folderBackPng=Buffer.from(folderBackAudit.png,'base64');assert.equal(folderBackPng.readUInt32BE(16),392);assert.equal(folderBackPng.readUInt32BE(20),196);
   await until("document.querySelector('#key-grid .wide .ii-wide-preview')?.complete===true&&document.querySelector('#key-grid .wide .ii-wide-preview')?.naturalWidth===392");
   assert.equal(await run("document.querySelector('#key-grid .wide .ii-wide-preview').getAttribute('src')"),'data:image/png;base64,'+folderBackAudit.png);
   const widePathAudit=await run(`(async()=>{
     const info={names:['덱폴더','시스템','유틸리티','네트워크 설정'],depth:4,page:2,total:5};
     const result=await window.iiTestFolderBackRender(info);
     const device=await window.iiTestFolderBackRender(info,true);
     const fit=window.iiTestFolderPathFit('가나다라마바사아자차카타파하'.repeat(40));
     const path='\\\\'+['덱폴더','시스템','유틸리티','네트워크 설정'].join('\\\\')+'\\\\';
     const wrapped=window.iiTestFolderPathWrap(path);
     return {result,device,fit,wrapped,path};
   })()`);
   assert.equal(widePathAudit.fit.size,20+4/3);assert(widePathAudit.fit.truncated);assert.equal(widePathAudit.fit.lines.length,2);
   assert.equal(widePathAudit.wrapped.size,29+4/3);assert.equal(widePathAudit.wrapped.lines.length,2);assert.equal(widePathAudit.wrapped.lines.join(''),widePathAudit.path);
   assert(['gif','png'].includes(widePathAudit.result.format));
   const widePathBytes=Buffer.from(widePathAudit.result.png,'base64');
   if(widePathAudit.result.format==='gif'){
     assert(widePathBytes.length<=600000);assert.equal(widePathBytes.readUInt16LE(6),392);assert.equal(widePathBytes.readUInt16LE(8),196);
   }else{assert.equal(widePathBytes.readUInt32BE(16),392);assert.equal(widePathBytes.readUInt32BE(20),196);}
   assert(['gif','png'].includes(widePathAudit.device.format));
   if(widePathAudit.device.format==='gif'){for(const part of widePathAudit.device.cycle?.parts||[widePathAudit.device]){const bytes=Buffer.from(part.png,'base64');assert(bytes.length<=600000);assert.equal(bytes.readUInt16LE(6),392);assert.equal(bytes.readUInt16LE(8),196);}}
   console.log('II_FOLDER_BACK_PANEL_OK: actual editor PNG, state title, pinned route, page changes, minimum size and wide budget '+widePathAudit.result.format+' '+widePathBytes.length);
   key(13,true);key(13,false);await until("!state.folderPath?.length");await until("!window.D200XPageEntryPending()");
   const priorRequests=received.length;
   deviceHost.setPaused(true);assert(deviceHost.status().paused&&deviceHost.status().connected);
   key(6,true);key(6,false);await wait(800);assert.equal(received.length,priorRequests);
   deviceHost.setPaused(false);assert(!deviceHost.status().paused&&deviceHost.status().connected);
   key(6,true);key(6,false);for(let i=0;i<50&&received.length===priorRequests;i++)await wait(100);
   assert.equal(received.at(-1),'/single');assert.equal(received.length,priorRequests+1);
   console.log('DEVICE_PAUSE_OK: connected while paused, input blocked and resumed');
   // Exercise the real renderer overlay scheduler and wide-input dismissal.
   await run("window.d200xActionStatus('폴더 열기 실패: 선택한 폴더가 존재하지 않습니다');true;");
   assert.equal(await run("window.iiTestFolderNotice()?.detail"),'폴더가 존재하지 않습니다');
   key(13,true);key(13,false);await until("window.iiTestFolderNotice()===null");
   await run("window.d200xActionStatus('폴더 열기 실패: 선택한 폴더가 존재하지 않습니다');true;");
   await wait(2100);
   await run("window.d200xActionStatus('폴더 열기 실패: 선택한 폴더가 존재하지 않습니다');true;");
   await wait(2100);assert.equal(await run("!!window.iiTestFolderNotice()"),true,'Repeated error must reset timer');
   await until("window.iiTestFolderNotice()===null");
   console.log('II_FOLDER_WIDE_NOTICE_OK: dismissal and repeated four-second timer');
   const sleepDeck=new TestDeck(),sleepHost=createDeviceHost({send:()=>{},log:()=>{},displayPolicy:{idleSeconds:0,detachSeconds:60}});
   await sleepHost.attach(sleepDeck);
   try{assert.equal(sleepDeck.sleepTimes.at(-1),300);sleepHost.sleep();assert.equal(sleepDeck.sleepTimes.at(-1),1);sleepDeck.emit('key',{kind:1,index:0,pressed:true,state:1});assert.deepEqual(sleepDeck.sleepTimes.slice(-2),[0,300]);assert.throws(()=>sleepHost.setDisplayPolicy({idleSeconds:-1,detachSeconds:60}));}
   finally{sleepHost.detach();}
   assert.equal(sleepDeck.sleepTimes.at(-1),60);console.log('DEVICE_DISPLAY_POLICY_OK: connection timeout armed, manual sleep/wake, normal disconnect delay, invalid policy rejected');
   await sleepHost.attach(sleepDeck);sleepHost.detach('CI abnormal detach');assert.equal(sleepDeck.sleepTimes.at(-1),300);
   const timeoutDeck=new TestDeck(),renewCallbacks=new Map();let renewId=0;
   const renewTimers={setTimeout:(fn,ms)=>{const id=++renewId;renewCallbacks.set(id,{fn,ms});return id;},clearTimeout:id=>renewCallbacks.delete(id)};
   const timeoutHost=createDeviceHost({send:()=>{},log:()=>{},renewTimers});
   const fireRenew=()=>{assert.equal(renewCallbacks.size,1);const [id,{fn,ms}]=renewCallbacks.entries().next().value;assert.equal(ms,60000);renewCallbacks.delete(id);fn();};
   try{
    await timeoutHost.attach(timeoutDeck);assert.deepEqual(timeoutDeck.sleepTimes,[0,300]);
    fireRenew();assert.deepEqual(timeoutDeck.sleepTimes,[0,300,300]);
    timeoutHost.sleep();assert.equal(timeoutDeck.sleepTimes.at(-1),1);assert.equal(renewCallbacks.size,0);
    timeoutHost.wake();assert.deepEqual(timeoutDeck.sleepTimes.slice(-2),[0,300]);assert.equal(renewCallbacks.size,1);
    timeoutHost.detach('CI abnormal detach');assert.equal(timeoutDeck.sleepTimes.at(-1),300);assert.equal(renewCallbacks.size,0);
   }finally{timeoutHost.detach();}
   console.log('DEVICE_HOST_LOSS_TIMEOUT_OK: initial arm, timed renewal, sleep gate, wake rearm, abnormal detach');

   // Diagnostic-only lock/unlock uses the existing generic wire path.
   for(const proto of [0x0f,0x10]){
    const reports=require('./d200x-wire-adapter-ii.cjs').reports(0,proto,Buffer.alloc(0));
    assert.equal(reports.length,1);assert.equal(reports[0].length,1025);
    assert.equal(reports[0].subarray(0,9).toString('hex'),proto===0x0f?'007c7c000f00000000':'007c7c001000000000');
    assert(reports[0].subarray(9).every(b=>b===0));
   }
   const probeFrames=[],probeEvents=[];let probeMarker=false;
   const markerIO={pending:()=>probeMarker,set:v=>{probeMarker=v;}};
   const makeProbeDeck=()=>{const d=new TestDeck();d.sendFrame=(cmd,proto,payload)=>probeFrames.push([cmd,proto,payload?.length||0]);return d;};
   const probeHost=createDeviceHost({send:(event,value)=>probeEvents.push({event,value}),log:()=>{},displayPolicy:{idleSeconds:0,detachSeconds:30},lockRecovery:markerIO});
   const probeDeck=makeProbeDeck(),probePng=await run("window.renderDeckKeyImage(null,0,false)"),probeWide=await run("window.renderDeckKeyImage(null,13,false)");
   const probeImages=Array.from({length:14},(_,index)=>({index,png:index===13?probeWide:probePng,format:'png'}));
   const probeWait=async fn=>{for(let i=0;i<120&&!fn();i++)await wait(25);assert(fn(),'lock probe sync timeout');};
   await probeHost.attach(probeDeck);
   try{
    probeHost.sync(probeImages,'blank',false,'lock-probe-initial');await probeWait(()=>!probeHost.status().inputSuspended);
    assert.throws(()=>probeHost.lockProbeStart(5));
    assert.deepEqual(probeHost.lockProbeStart(50),{timeoutMs:15000,delayMs:50});
    assert.equal(probeMarker,true);assert.deepEqual(probeFrames.at(-1),[0,0x0f,0]);assert(probeHost.status().inputSuspended);
    assert.throws(()=>probeHost.brightness(50));assert.throws(()=>probeHost.sleep());
    probeEvents.length=0;
    probeDeck.emit('key',{kind:1,index:0,state:1,pressed:true});probeDeck.emit('key',{kind:1,index:0,state:0,pressed:false});
    probeDeck.emit('key',{kind:1,index:17,state:2,pressed:false,knob:true});
    assert.equal(probeEvents.filter(e=>e.event==='key').length,0);
    assert.deepEqual(probeFrames.at(-1),[0,0x0f,0]);
    const pageCount=probeDeck.pages.length;
    probeHost.sync(probeImages,'blank',false,'lock-probe-latest');assert.equal(probeDeck.pages.length,pageCount);
    assert.equal(probeHost.lockProbeUnlock(),true);assert.equal(probeMarker,false);assert.deepEqual(probeFrames.at(-1),[0,0x10,0]);assert(probeHost.status().inputSuspended);
    await probeWait(()=>!probeHost.status().inputSuspended);
    assert(probeDeck.pages.length>pageCount);
    assert.equal(probeEvents.filter(e=>e.event==='synced').at(-1).value.pageToken,'lock-probe-latest');
    probeDeck.emit('key',{kind:1,index:0,state:1,pressed:true});probeDeck.emit('key',{kind:1,index:0,state:0,pressed:false});
    assert.equal(probeEvents.filter(e=>e.event==='key').length,2);
    assert.throws(()=>probeHost.lockProbeStart(0,'invalid'));
    assert.deepEqual(probeHost.lockProbeStart(50,'observe'),{timeoutMs:60000,delayMs:50});
    probeEvents.length=0;
    probeDeck.emit('key',{kind:1,index:0,state:1,pressed:true});probeDeck.emit('key',{kind:1,index:0,state:0,pressed:false});
    probeDeck.emit('key',{kind:1,index:17,state:2,pressed:false,knob:true});
    assert.deepEqual(probeFrames.at(-1),[0,0x0f,0]);assert.equal(probeEvents.filter(e=>e.event==='key').length,0);
    assert(probeHost.lockProbeUnlock());await probeWait(()=>!probeHost.status().inputSuspended);
    assert.deepEqual(probeHost.lockProbeStart(50,'input'),{timeoutMs:60000,delayMs:50});
    probeEvents.length=0;
    probeDeck.emit('key',{kind:1,index:0,state:1,pressed:true});
    assert.deepEqual(probeFrames.at(-1),[0,0x10,0]);assert(probeHost.status().inputSuspended);
    await probeWait(()=>!probeHost.status().inputSuspended);
    probeDeck.emit('key',{kind:1,index:0,state:0,pressed:false});
    assert.equal(probeEvents.filter(e=>e.event==='key').length,0);
    probeDeck.emit('key',{kind:1,index:0,state:1,pressed:true});probeDeck.emit('key',{kind:1,index:0,state:0,pressed:false});
    assert.equal(probeEvents.filter(e=>e.event==='key').length,2);
    probeHost.lockProbeStart(0,'input');probeEvents.length=0;
    probeDeck.emit('key',{kind:1,index:17,state:2,pressed:false,knob:true,gesture:'left'});
    assert.deepEqual(probeFrames.at(-1),[0,0x10,0]);await probeWait(()=>!probeHost.status().inputSuspended);
    assert.equal(probeEvents.filter(e=>e.event==='key').length,0);
    probeHost.lockProbeStart(0,'input');probeEvents.length=0;
    probeDeck.emit('key',{kind:1,index:17,state:4,pressed:false,knob:true,gesture:'hold-left'});
    await probeWait(()=>!probeHost.status().inputSuspended);
    probeDeck.emit('key',{kind:1,index:17,state:4,pressed:false,knob:true,gesture:'hold-left'});
    probeDeck.emit('key',{kind:1,index:17,state:0,pressed:false,knob:true,gesture:'up'});
    assert.equal(probeEvents.filter(e=>e.event==='key').length,0);
    probeDeck.emit('key',{kind:1,index:17,state:3,pressed:false,knob:true,gesture:'right'});
    assert.equal(probeEvents.filter(e=>e.event==='key').length,1);
    probeHost.lockProbeStart(0,'observe');probeDeck.disconnect();
    assert.equal(probeMarker,true);const beforeReconnect=probeFrames.length;await probeDeck.connectAsync();await probeWait(()=>!probeHost.status().inputSuspended);
    assert.equal(probeMarker,false);assert.deepEqual(probeFrames.slice(beforeReconnect).filter(f=>f[1]===0x10),[[0,0x10,0]]);
    probeHost.lockProbeStart(0,'observe');probeHost.detach();assert.equal(probeMarker,true);assert.equal(probeDeck.sleepTimes.at(-1),30);
   }finally{probeHost.detach();}
   const recoveryDeck=makeProbeDeck(),recoveryHost=createDeviceHost({send:()=>{},log:()=>{},lockRecovery:markerIO});
   try{await recoveryHost.attach(recoveryDeck);assert.equal(probeMarker,false);assert.deepEqual(probeFrames.at(-1),[0,0x10,0]);assert.equal(recoveryDeck.sleepTimes.at(-1),300);}finally{recoveryHost.detach();}
   console.log('II_LOCK_PROBE_OK: 15/60s observation, physical wake, held release fence, latest page, disconnect marker, reconnect unlock');

   if(process.platform==='win32'){
    // Exercise the actual main-window event handler with an isolated fake HID.
    // No OS shutdown, no real USB, no mutation of the running editor's host.
    const originalHost=deviceHost,originalQuitting=quitting;
    for(const seconds of [0,1,60]){
     const d=new TestDeck(),events=[],disconnect=d.disconnect.bind(d);
     d.disconnect=()=>{events.push(['disconnect',d.sleepTimes.at(-1)]);return disconnect();};
     const host=createDeviceHost({send:()=>{},log:()=>{},displayPolicy:{idleSeconds:0,detachSeconds:seconds}});
     await host.attach(d);
     deviceHost=host;
     try{
      const before=d.sleepTimes.length;
      win.emit('query-session-end',{});assert.equal(d.sleepTimes.length,before);assert(d.connected);
      win.emit('session-end',{});assert.equal(d.sleepTimes.length,before+1);assert.equal(d.sleepTimes.at(-1),seconds);
      assert.deepEqual(events,[['disconnect',seconds]]);assert.equal(host.status().enabled,false);assert.equal(quitting,true);
      win.emit('session-end',{});assert.equal(d.sleepTimes.length,before+1);assert.equal(events.length,1);
     }finally{deviceHost=originalHost;quitting=originalQuitting;host.detach();}
    }
    console.log('WINDOWS_SESSION_END_DISPLAY_OK: query unchanged, committed event writes saved 0/1/60 second policy before HID close; duplicate safe');
   assert.equal(isWorkerCrashStatus({connected:false,enabled:false,message:WORKER_CRASH_MESSAGE}),true);
   assert.equal(isWorkerCrashStatus({connected:false,enabled:false,message:'연결 해제'}),false);
   assert.equal(isConflictStatus({message:'다른 편집기 실행 감지 · USB 연결 해제: Ulanzi.exe'}),true);
   assert.equal(isConflictStatus({message:'연결 해제'}),false);
   assert.equal(scheduleWorkerReconnect('ci-blocked'),false);
   console.log('WORKER_RECONNECT_GUARD_OK: crash/conflict matchers and selfTest guard verified');
   }
   console.log('LOGIC_FOLDER_E2E_OK: double/hold dispatched once, folder enter/back');
   await run("(()=>{choose(16);controlDrop(16,'system-volume','down',true);})()");
   assert.equal(await run("DeckCore.controlBinding(state,16).target"),'volume');
   // controlDrop edits the selected knob's inspector draft. Commit it through
   // the normal save path before the independent external assignment test.
   await run("if(inspectorSession?.dirty)saveInspector();true;");
   assert.equal(await run("inspectorSession?.dirty===true"),false,'Native knob inspector draft must be saved');
   assert.equal(await run("DeckCore.controlBinding(JSON.parse(inspectorSession?.snapshot||JSON.stringify(state)),16).target"),'volume');
   assert.equal(await run("typeof window.deckBridge.adjustBrightness"),'function');
   console.log('CONTROL_ASSIGN_OK: knob volume binding and native brightness IPC');
   const knobLayoutAudit=await run(`(()=>{
    const saved=clone(state),session=inspectorSession,tab=knobTab,gesture=controlGesture,out=[];
    try{
     for(const index of [16,17,18]){
      state.selected=index;inspectorSession=null;
      for(const mode of ['normal','held']){
       knobTab=mode;controlGesture=mode==='held'?'holdLeft':'left';renderControlInspector();
       const root=document.getElementById('inspector'),rect=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round);};
       out.push({index,mode,tiles:[...root.querySelectorAll('.control-tile-holder')].map(rect),props:rect(root.querySelector('.ii-knob-properties')),save:rect(root.querySelector('.inspector-save-bar')),scroll:root.scrollHeight-root.clientHeight});
      }
     }
     return out;
    }finally{state=saved;inspectorSession=session;knobTab=tab;controlGesture=gesture;render();}
   })()`);
   const knobRef=knobLayoutAudit[0];
   assert(knobLayoutAudit.every(x=>x.tiles.length===3&&JSON.stringify(x.tiles)===JSON.stringify(knobRef.tiles)&&JSON.stringify(x.props)===JSON.stringify(knobRef.props)&&JSON.stringify(x.save)===JSON.stringify(knobRef.save)&&x.scroll<=1),'Knob layout: '+JSON.stringify(knobLayoutAudit));
   console.log('KNOB_COMMON_LAYOUT_OK: '+JSON.stringify(knobLayoutAudit));
   // Original ordinary GIF transmission, only when no visual composition is required.
   {
    const nativeEncoder=require('gifenc').GIFEncoder(),pixels=new Uint8Array(196*196),palette=[[18,22,30],[255,202,70]];
    nativeEncoder.writeFrame(pixels,196,196,{palette,repeat:0,delay:100});
    pixels.fill(1);nativeEncoder.writeFrame(pixels,196,196,{delay:100});nativeEncoder.finish();
    const nativeGif=Buffer.from(nativeEncoder.bytes()).toString('base64'),nativeUri='data:image/gif;base64,'+nativeGif;
    const audit=await run(`(async()=>{const item={type:'website',title:'',titleStyle:{...DeckCore.TITLE,visible:false},icon:{kind:'file',value:${JSON.stringify(nativeUri)}}};
     const output=async(one,index=0)=>window.iiTestDeviceImage(one,index);
     const raw=atob(item.icon.value.split(',')[1]),large=btoa(raw.slice(0,-1)+String.fromCharCode(0x21,0xfe)+(String.fromCharCode(255)+'A'.repeat(255)).repeat(1200)+String.fromCharCode(0,0x3b));
     const original=await output(item),oversize=await output({...item,icon:{kind:'file',value:'data:image/gif;base64,'+large}}),withTitle=await output({...item,title:'Title',titleStyle:{...item.titleStyle,visible:true}}),withBackground=await output({...item,keyBackground:{enabled:true,color:'#183650'}}),scaled=await output({...item,iconScale:80}),moved=await output({...item,iconPosition:{x:10,y:0}}),small=await output({...item,icon:{kind:'file',value:${JSON.stringify(gifUri)}}}),preview=await window.renderDeckKeyImage(item,0);
     return {original,oversize:oversize.format,withTitle:withTitle.format,withBackground:withBackground.format,scaled:scaled.format,moved:moved.format,small:small.format,preview:preview.startsWith('iVBOR')};})()`);
    assert.equal(audit.original.format,'gif');assert.equal(audit.original.png,nativeGif);
    for(const key of ['oversize','withTitle','withBackground','scaled','moved','small'])assert.equal(audit[key],'png',key);
    assert.equal(audit.preview,true);
    console.log('NATIVE_ORIGINAL_GIF_OK: exact bytes, size/title/background/geometry fallback, original preview unchanged');
   }
   // Verify a real HA compositor GIF and an independent frame-by-frame decode
   // of a complex stationary background with a moving strip.
   const haMoving=await run(`(async()=>{const a={type:'ha-toggle',title:'화장실 환풍기 동작 확인',titleStyle:{...DeckCore.TITLE,marquee:true,marqueeSpeed:1000,size:12},icon:{kind:'glyph',glyph:'★'},keyBackground:{enabled:true,color:'#183650'},haState:'on'};return await window.iiTestDeviceImage(a,9);})()`);
   assert.equal(haMoving.format,'gif');assert(Buffer.from(haMoving.png,'base64').length<=300000);
   const wideEncoder=createMarqueeEncoder(),wideBase=new Uint8Array(392*196*4);
    for(let i=3;i<wideBase.length;i+=4)wideBase[i]=255;
    const wideNext=wideBase.slice();for(let i=0;i<30;i++){wideNext[i*4]=255;wideNext[i*4+1]=255;wideNext[i*4+2]=255;}
    const wideId=wideEncoder.start(wideBase,wideNext,2,{type:'folder-back',slot:14,wide:true});
    wideEncoder.append(wideId,[wideBase,wideNext]);
    const wideGif=Buffer.from(wideEncoder.finish(wideId),'base64');
    assert.equal(wideGif.readUInt16LE(6),392);assert.equal(wideGif.readUInt16LE(8),196);assert(wideGif.length<=600000);
    const fullEncoder=createMarqueeEncoder(),deltaEncoder=createMarqueeEncoder();
   const base=new Uint8Array(196*196*4);
   for(let y=0;y<196;y++)for(let x=0;x<196;x++){const i=(y*196+x)*4;base[i]=(x*19+y*7)%256;base[i+1]=(x*3+y*13)%256;base[i+2]=(x*11+y*17)%256;base[i+3]=255;}
   const frames=Array.from({length:12},(_,k)=>{const a=base.slice();for(let y=151;y<172;y++)for(let x=8+k*5;x<38+k*5;x++){const i=(y*196+x)*4;a[i]=a[i+1]=a[i+2]=255;}return a;});
   const fullId=fullEncoder.start(base,frames[3],frames.length,{type:'website'}),deltaId=deltaEncoder.start(base,frames[3],frames.length,{type:'ha-toggle',slot:10,haState:'on'});
   for(let i=0;i<frames.length;i+=8){fullEncoder.append(fullId,frames.slice(i,i+8));deltaEncoder.append(deltaId,frames.slice(i,i+8));}
   const fullGif=fullEncoder.finish(fullId),deltaGif=deltaEncoder.finish(deltaId);
    for(const [type,expected,encoding] of [['github-multi',deltaGif,'opaque-delta'],['github-build',fullGif,'full']]){
     const records=[],encoder=createMarqueeEncoder((event,value)=>records.push({event,...value})),id=encoder.start(base,frames[3],frames.length,{type,slot:10});
     for(let i=0;i<frames.length;i+=8)encoder.append(id,frames.slice(i,i+8));
     assert.equal(encoder.finish(id),expected,type+' GIF must match its selected encoding for identical frames');
     assert.equal(records[0].encoding,encoding);assert.equal(records[0].frames,frames.length);
    }
    console.log('GITHUB_MULTI_MARQUEE_DELTA_OK: multi matches HA; single remains full');
    const budgetAudit=await run(`(()=>{const fits=window.iiTestMultiMarqueeBudget;return [299999,300000,300001].map(n=>fits(btoa('x'.repeat(n))));})()`);
    assert.deepEqual(budgetAudit,[true,true,false]);
    const blockAudit=await run(`(()=>{const index=0,item={type:'github-multi',settings:{targets:[{repository:'ci/test',workflow:'1',label:'CI blocked marquee'}],marquee:true,marqueeSpeed:1000},titleStyle:{...DeckCore.TITLE,size:20}};const v=window.IIGitHub.visual(item,index);window.iiTestMultiMarqueeBlock(v,index,300001);const blocked=window.IIGitHub.visual(item,index);const changed=window.IIGitHub.visual({...item,titleStyle:{...item.titleStyle,size:19}},index);return {before:v.titleStyle.marquee,blocked:blocked.titleStyle.marquee,changed:changed.titleStyle.marquee,preserved:item.settings.marquee};})()`);
    assert.deepEqual(blockAudit,{before:true,blocked:false,changed:true,preserved:true});
    const multi20=await run(`(async()=>{const item={type:'github-multi',title:'가나다라마바사아자차카타파하1234567890ABCD',titleStyle:{...DeckCore.TITLE,align:'top',marquee:true,marqueeSpeed:1000,size:20,color:'#ffffff'},sensorDisplay:true,ghDisplay:{status:'빌드 성공',number:'#163',color:'#39D98A',progress:1}};return await window.iiTestDeviceImage(item,0);})()`);
    const multi20Bytes=Buffer.from(multi20.png,'base64').length;
    assert(['gif','png'].includes(multi20.format));if(multi20.format==='gif')assert(multi20Bytes<=300000);
    console.log('GITHUB_MULTI_MARQUEE_BUDGET_OK: '+multi20.format+' '+multi20Bytes+' bytes at 20pt; oversize fallback tested');
    const commonBudget=await run(`(async()=>{
      const fits=window.iiTestMarqueeBudget,block=window.iiTestMarqueeBlock,isBlocked=window.iiMarqueeBlocked;
      const style={...DeckCore.TITLE,marquee:true,marqueeSpeed:1000,size:20,color:'#ffffff'},rows=[];
      for(const type of ['website','github-build','ha-toggle','ha-sensor','ha-other','indicator','hotkey-switch','multi-switch']){
        const up={type,title:'Common budget UP 0123456789',titleStyle:style,keyPressAlternate:true,icon:{kind:'glyph',glyph:'★'}};
        const down={...up,title:'Common budget DOWN 0123456789'};
        block(up,3,300001);
        const isolated=isBlocked(up,3)&&!isBlocked(down,3),changed=!isBlocked({...up,titleStyle:{...style,size:19}},3);
        const result=await window.iiTestDeviceImage(up,3);
        block(down,3,300001);const downResult=await window.iiTestDeviceImage(down,3);
        rows.push({type,isolated,changed,preserved:up.titleStyle.marquee&&down.titleStyle.marquee,up:result.format,down:downResult.format});
      }
      return {boundaries:[299999,300000,300001].map(n=>fits(btoa('x'.repeat(n)))),rows};
    })()`);
    assert.deepEqual(commonBudget.boundaries,[true,true,false]);
    assert(commonBudget.rows.every(r=>r.isolated&&r.changed&&r.preserved&&r.up==='png'&&r.down==='png'),JSON.stringify(commonBudget));
    const stateTitleIsolation=await run(`(async()=>{
      const oldPressed=window.D200XPhysicalKeyPressed,host=document.createElement('div');
      host.style.cssText='position:fixed;width:98px;height:98px;container-type:inline-size';document.body.append(host);
      try{
        const index=0,style={...DeckCore.TITLE,size:12,marquee:true},title='CI terminal state isolation 0123456789';
        const item={type:'terminal-admin',title,titleStyle:style,icon:{kind:'glyph',glyph:'T'},settings:{stateTitles:{first:{enabled:true,title,style:{...style}},second:{enabled:false,title,style:{...style,size:18,marquee:false}}}}};
        const current=pressed=>{window.D200XPhysicalKeyPressed=()=>pressed;return displayKeyPressItem(item,index,false,item);};
        const paint=async visual=>{await window.iconLabPaint(host,visual,index,false);const label=host.querySelector('.ii-label');return {text:label.querySelector('.ii-text').textContent,size:label.style.fontSize,marquee:label.classList.contains('ii-marquee')};};
        const before=current(false),screenBefore=await paint(before);
        item.settings.stateTitles.second.enabled=true;
        const after=current(false),screenAfter=await paint(after),down=current(true),screenDown=await paint(down),released=current(false);
        const sameUp=JSON.stringify(screenBefore)===JSON.stringify(screenAfter)&&before.title===after.title&&JSON.stringify(before.titleStyle)===JSON.stringify(after.titleStyle)&&JSON.stringify(released.titleStyle)===JSON.stringify(after.titleStyle);
        item.settings.stateTitles.second.style={...style};
        const sameAppearanceDown=current(true),sameAppearanceUp=current(false);
        window.iiTestMarqueeBlock(sameAppearanceDown,index,300001);
        const isolated=window.iiMarqueeBlocked(sameAppearanceDown,index)&&!window.iiMarqueeBlocked(sameAppearanceUp,index);
        window.iiTestMarqueeBlock(sameAppearanceUp,index,300001);
        item.settings.stateTitles.second.style.size=19;
        const preserved=window.iiMarqueeBlocked(current(false),index);
        const legacy= {...item,settings:{}};const legacyUp=displayKeyPressItem(legacy,index,false,legacy);
        legacy.settings.stateTitles=defaultStateTitlePair(legacy);legacy.settings.stateTitles.second.enabled=true;
        const explicitUp=displayKeyPressItem(legacy,index,false,legacy);
        return {sameUp,isolated,preserved,screenBefore,screenDown,legacy:legacyUp.titleRenderState===explicitUp.titleRenderState&&JSON.stringify(legacyUp.titleStyle)===JSON.stringify(explicitUp.titleStyle),states:[before.titleRenderState,after.titleRenderState,down.titleRenderState,released.titleRenderState]};
      }finally{window.D200XPhysicalKeyPressed=oldPressed;host.remove();}
    })()`);
    assert(stateTitleIsolation.sameUp&&stateTitleIsolation.isolated&&stateTitleIsolation.preserved&&stateTitleIsolation.legacy,JSON.stringify(stateTitleIsolation));
    assert.deepEqual(stateTitleIsolation.states,['first','first','second','first']);
    assert(stateTitleIsolation.screenBefore.marquee&&!stateTitleIsolation.screenDown.marquee);
    console.log('KEY_TITLE_STATE_ISOLATION_OK: independent selected state and budget, unchanged Up screen after Down enable, release and legacy defaults');
    const commonLong=await run(`(async()=>{const item={type:'website',title:'가나다라마바사아자차카타파하1234567890ABCD',titleStyle:{...DeckCore.TITLE,align:'top',marquee:true,marqueeSpeed:1000,size:20,color:'#ffffff'},icon:{kind:'glyph',glyph:'★'}};return await window.iiTestDeviceImage(item,2);})()`);
    assert(['gif','png'].includes(commonLong.format));if(commonLong.format==='gif')assert(Buffer.from(commonLong.png,'base64').length<=300000);
    console.log('COMMON_MARQUEE_BUDGET_OK: exact boundary, independent UP/DOWN, changed render retry, stored settings preserved; '+commonLong.format);

   const keyUpCycleAudit=await run(`(async()=>{
     const api=window.iiTestKeyUpCycle,style={...DeckCore.TITLE,align:'top',marquee:true,marqueeSpeed:1000,size:20,color:'#ffffff'};
     const item={type:'website',title:'KEY UP TITLE LONG 0123456789 가나다라마바 사아자차카타파하 ABCDEFGHIJKLMNOPQRSTUVWXYZ',titleStyle:style,icon:{kind:'glyph',glyph:'★'}};
     const up=await window.iiTestDeviceImage({...item,titleRenderState:'first'},4);
     const down=await window.iiTestDeviceImage({...item,titleRenderState:'second'},4);
     const rangeOK=[2,29,30,31,32,61,120].every(n=>{const a=api.splitRanges(n);return a[0][0]===0&&a.at(-1)[1]===n&&a.every(([x,y],i)=>y-x>=2&&y-x<=30&&(!i||a[i-1][1]===x));});
     if(!up.cycle||!down.cycle)return {rangeOK,missingCycle:true,up:up.format,down:down.format};
     const durations=[];for(const part of [...up.cycle.parts,...down.cycle.parts]){const decoder=new ImageDecoder({type:'image/gif',data:Uint8Array.from(atob(part.png),c=>c.charCodeAt(0))});try{await decoder.tracks.ready;let total=0;const count=decoder.tracks.selectedTrack.frameCount;for(let i=0;i<count;i++){const {image}=await decoder.decode({frameIndex:i});total+=image.duration/1000;image.close();}durations.push({count,total,declared:part.duration,frames:part.frames,bytes:atob(part.png).length});}finally{decoder.close();}}
     const start=api.selectCycleImages([up],new Map(),'p',0,true);
     const held=api.selectCycleImages([up],start.next,'p',1,true);
     const next=api.selectCycleImages([up],held.next,'p',up.cycle.parts[0].duration,true);
     const reset=api.selectCycleImages([up],next.next,'q',100000,true);
     const switched=api.selectCycleImages([down],next.next,'p',100000,true);
     const other={...up,index:5},wide={...up,index:13};
     const multiple=api.selectCycleImages([up,other,wide],new Map(),'p',0,true);
     const advancedAll=api.selectCycleImages([up,other,wide],multiple.next,'p',up.cycle.parts[0].duration,true);
     const restored=api.selectCycleImages([up],switched.next,'p',100001,true);
     const stopped=api.selectCycleImages([{index:4,png:'static',format:'png'}],next.next,'p',100000,true);
     let fallbackCalls=0;
     const fallback=()=>{fallbackCalls++;return {index:4,png:'fallback',format:'png'};};
     const fakeOptions={index:4,count:4,full:async()=>btoa('x'.repeat(300001)),encodeRange:async()=>btoa('x'.repeat(300001)),staticResult:fallback,key:'ci-unsplittable'};
     const failure=await api.renderDeviceMarquee(fakeOptions);
     const error=await api.renderDeviceMarquee({...fakeOptions,key:'ci-encode-error',full:async()=>{throw Error('test');}});
     const boundaries=[];
     for(const n of [299999,300000,300001]){
       let encoded=0;const result=await api.renderDeviceMarquee({...fakeOptions,key:'ci-budget-'+n,full:async()=>btoa('x'.repeat(n)),encodeRange:async(from,to)=>{encoded++;return btoa('x'.repeat(to-from===4?300001:100));}});
       boundaries.push({n,format:result.format,parts:result.cycle?.parts.length||0,encoded});
     }
     const disabled=api.selectCycleImages([up],next.next,'p',100000,false);
     return {rangeOK,down:down.format,parts:durations,held:held.next.get(4).part===0,advanced:next.next.get(4).part===1,reset:reset.next.get(4).part===0,stopped:stopped.next.size===0,disabled:disabled.next.size===0,switched:switched.next.get(4).part===0&&switched.next.get(4).key!==next.next.get(4).key,restored:restored.next.get(4).part===0,multiple:[4,5,13].every(i=>advancedAll.next.get(i).part===1),fallback:failure.format==='png'&&error.format==='png'&&fallbackCalls===2,boundaries};
   })()`);
   assert(keyUpCycleAudit.rangeOK&&!keyUpCycleAudit.missingCycle&&keyUpCycleAudit.down==='gif'&&keyUpCycleAudit.switched&&keyUpCycleAudit.restored&&keyUpCycleAudit.multiple&&keyUpCycleAudit.fallback&&keyUpCycleAudit.held&&keyUpCycleAudit.advanced&&keyUpCycleAudit.reset&&keyUpCycleAudit.stopped&&keyUpCycleAudit.disabled,JSON.stringify(keyUpCycleAudit));
   assert(keyUpCycleAudit.parts.length>=2&&keyUpCycleAudit.parts.every(p=>p.bytes<=300000&&p.count===p.frames&&p.total===p.declared),JSON.stringify(keyUpCycleAudit));
   assert.deepEqual(keyUpCycleAudit.boundaries,[{n:299999,format:'gif',parts:0,encoded:0},{n:300000,format:'gif',parts:0,encoded:0},{n:300001,format:'gif',parts:2,encoded:3}]);
   const wideBudgetAudit=await run(`(async()=>{
     const api=window.iiTestKeyUpCycle,fits=window.iiTestMarqueeBudget,rows=[];
     for(const n of [599999,600000,600001]){
       let encoded=0;
       const result=await api.renderDeviceMarquee({index:13,key:'ci-wide-budget-'+n,count:4,full:async()=>btoa('x'.repeat(n)),encodeRange:async(from,to)=>{encoded++;return btoa('x'.repeat(to-from===4?600001:100));},staticResult:()=>({index:13,png:'fallback',format:'png'})});
       rows.push({n,accepted:fits(btoa('x'.repeat(n)),13),format:result.format,parts:result.cycle?.parts.length||0,encoded});
     }
     return rows;
   })()`);
   assert.deepEqual(wideBudgetAudit,[{n:599999,accepted:true,format:'gif',parts:0,encoded:0},{n:600000,accepted:true,format:'gif',parts:0,encoded:0},{n:600001,accepted:false,format:'gif',parts:2,encoded:3}]);
   console.log('DEVICE_MARQUEE_COMMON_CYCLE_OK: Up/Down, multi-slot, standard and wide exact boundaries, decode, reset and fallback');

   const fullBytes=Buffer.from(fullGif,'base64').length,deltaBytes=Buffer.from(deltaGif,'base64').length;
   assert(deltaBytes<fullBytes*.5,'delta did not substantially reduce complex synthetic GIF: '+deltaBytes+'/'+fullBytes);
   const decode=await run(`(async()=>{const make=s=>new ImageDecoder({type:'image/gif',data:Uint8Array.from(atob(s),x=>x.charCodeAt(0))});const a=make(${JSON.stringify(fullGif)}),b=make(${JSON.stringify(deltaGif)});const c=document.createElement('canvas');c.width=c.height=196;const ctx=c.getContext('2d',{willReadFrequently:true});try{await Promise.all([a.tracks.ready,b.tracks.ready]);const count=a.tracks.selectedTrack.frameCount;if(count!==12||b.tracks.selectedTrack.frameCount!==count)return {ok:false,count};for(let i=0;i<count;i++){const [x,y]=await Promise.all([a.decode({frameIndex:i}),b.decode({frameIndex:i})]);try{if(x.image.duration!==100000||x.image.duration!==y.image.duration)return {ok:false,frame:i,reason:'duration'};ctx.clearRect(0,0,196,196);ctx.drawImage(x.image,0,0);const p=ctx.getImageData(0,0,196,196).data;ctx.clearRect(0,0,196,196);ctx.drawImage(y.image,0,0);const q=ctx.getImageData(0,0,196,196).data;if(p.some((v,j)=>v!==q[j]))return {ok:false,frame:i,reason:'pixels'};}finally{x.image.close();y.image.close();}}return {ok:true,count};}finally{a.close();b.close();}})()`);
   assert(decode.ok,JSON.stringify(decode));console.log('HA_MARQUEE_DELTA_OK: '+fullBytes+' -> '+deltaBytes+' bytes, '+decode.count+' frames decoded with identical pixels/durations');
   const diagnosticAudit=await run(`(async()=>{const result=[];for(const id of ['01','02','03','04','05','06','07','08','09']){const item=DeckCore.createAction('marquee-test-'+id);const off=window.IIMarqueeTest.fixture(item,false),on=window.IIMarqueeTest.fixture(item,true);result.push({id,off:off.ghDisplay.status,marquee:on.titleStyle.marquee,status:on.ghDisplay?.status||'',encoding:on.marqueeDiagnostic.encoding,replay:on.marqueeDiagnostic.replay});}return result;})()`);
   assert.equal(diagnosticAudit.length,9);assert(diagnosticAudit.every(x=>x.off==='시험 OFF'));assert.equal(diagnosticAudit[0].marquee,false);assert(diagnosticAudit.slice(1).every(x=>x.marquee));assert.equal(diagnosticAudit[2].status,'');assert.equal(diagnosticAudit[3].encoding,'light');assert.equal(diagnosticAudit[4].encoding,'delta');assert.equal(diagnosticAudit[5].replay,true);assert.equal(diagnosticAudit[6].status,'빌드 성공');
   console.log('GITHUB_MARQUEE_DIAGNOSTIC_MODEL_OK: 9 isolated test modes');
   // The transport test requires a real permitted GIF, not an oversized full-frame fixture.
   // Exercise the previous oversized website fixture separately and require its split cycle.
   const moving=await run(`(async()=>{
     const item={type:'website',title:'D200X MARQUEE 0123456789',titleStyle:{...DeckCore.TITLE,marquee:true,marqueeSpeed:1000,size:12,color:'#ffffff'},icon:{kind:'glyph',glyph:'★'},keyBackground:{enabled:true,color:'#183650'}};
     const old=await window.iiTestDeviceImage(item,0);
     const permitted={...item,type:'ha-toggle',title:'화장실 환풍기 동작 확인',haState:'on'};
     const a=await window.iiTestDeviceImage(permitted,0),b=await window.iiTestDeviceImage(permitted,0);
     const c=await window.iiTestDeviceImage({...permitted,title:'short',titleStyle:{...permitted.titleStyle,marquee:false}},0);
     return {a,oldFormat:old.format,oldCycle:!!old.cycle,same:a.png===b.png,staticFormat:c.format};
   })()`);
   assert.equal(moving.oldFormat,'gif','oversized website fixture must render');assert(moving.oldCycle,'oversized website fixture must use split cycle');
   assert.equal(moving.a.format,'gif');assert(moving.same);assert.equal(moving.staticFormat,'png');assert(Buffer.from(moving.a.png,'base64').length<=300000);
   const g=Buffer.from(moving.a.png,'base64');assert.match(g.subarray(0,6).toString(),/^GIF8[79]a$/);assert.equal(g.readUInt16LE(6),196);assert.equal(g.readUInt16LE(8),196);assert.equal(g.at(-1),0x3b);
   const d2=new TestDeck(),h2=createDeviceHost({send:()=>{},log:()=>{}});
   const png=await run("window.renderDeckKeyImage(null,0,false)"),wide=await run("window.renderDeckKeyImage(null,13,false)");
   const images=Array.from({length:14},(_,index)=>({index,png:index===13?wide:png,format:'png'}));images[0]=moving.a;images[13]={index:13,png:wideGif.toString('base64'),format:'gif'};
   const waitFor=async(fn)=>{for(let i=0;i<100&&!fn();i++)await wait(50);assert(fn(),'GIF transport timeout');};
   try{
    await h2.attach(d2);h2.sync(images,'blank',false,'marquee-ci');await waitFor(()=>d2.pages.length===1);
    const page=await require('jszip').loadAsync(d2.pages[0]),manifest=JSON.parse(await page.file('manifest.json').async('string')),icon=manifest['0_0'].ViewParam[0].Icon;
    assert(icon.endsWith('.gif'));assert.deepEqual(await page.file(icon).async('nodebuffer'),g);
    const wideIcon=Object.values(manifest).find(entry=>entry.SmallViewMode===2)?.ViewParam?.[0]?.Icon;assert(wideIcon?.endsWith('.gif'));assert.deepEqual(await page.file(wideIcon).async('nodebuffer'),wideGif);
    h2.sync(images,'blank',false,'marquee-ci');await wait(400);assert.equal(d2.pages.length,1);assert.equal(d2.keys.length,0);
    const changed=images.slice();changed[1]={...moving.a,index:1};h2.sync(changed,'blank',false,'marquee-ci');await waitFor(()=>d2.keys.length===1);
    const keyZip=await require('jszip').loadAsync(d2.keys[0]),km=JSON.parse(await keyZip.file('manifest.json').async('string'));
    assert.deepEqual(Object.keys(km),['1_0']);assert(km['1_0'].ViewParam[0].Icon.endsWith('.gif'));assert.notEqual(km['1_0'].ViewParam[0].Icon,icon);
    h2.sync(images,'blank',false,'marquee-ci');await waitFor(()=>d2.keys.length===2);assert.equal(d2.pages.length,1);
    h2.sync(images,'blank',false,'marquee-ci-next');await waitFor(()=>d2.pages.length===2);
    const changedWide=images.slice();changedWide[13]={index:13,png:wide,format:'png'};h2.sync(changedWide,'blank',false,'marquee-ci-next');await waitFor(()=>d2.pages.length===3);assert.equal(d2.keys.length,2);
    // Pad a real GIF with a legal comment extension to exercise host size validation.
    function wideGifAtSize(size){
     const extra=size-wideGif.length,blocks=Math.ceil((extra-3)/256),payload=extra-3-blocks;
     assert(blocks>0&&payload>=blocks&&payload<=blocks*255);
     const comment=Buffer.alloc(extra);comment[0]=0x21;comment[1]=0xfe;
     let at=2,remaining=payload;
     for(let i=0;i<blocks;i++){const n=Math.min(255,remaining-(blocks-i-1));comment[at]=n;at+=n+1;remaining-=n;}
     assert.equal(remaining,0);assert.equal(at,extra-1);
     const padded=Buffer.concat([wideGif.subarray(0,-1),comment,wideGif.subarray(-1)]);
     assert.equal(padded.length,size);
     return [...images.slice(0,13),{index:13,png:padded.toString('base64'),format:'gif'}];
    }
    assert.throws(()=>h2.sync(wideGifAtSize(600001),'blank',false,'wide-oversize'),/잘못된 장치 이미지/);
    for(const [size,pageCount] of [[599999,4],[600000,5]]){
     assert.equal(h2.sync(wideGifAtSize(size),'blank',false,'wide-limit-'+size),true);
     await waitFor(()=>d2.pages.length===pageCount);
     const archive=await require('jszip').loadAsync(d2.pages.at(-1)),mf=JSON.parse(await archive.file('manifest.json').async('string')),name=Object.values(mf).find(entry=>entry.SmallViewMode===2)?.ViewParam?.[0]?.Icon;
     assert.equal((await archive.file(name).async('nodebuffer')).length,size);
    }
    console.log('NATIVE_MARQUEE_GIF_OK: encoder, cache, static PNG, PAGE GIF, independent KEY, page transition and wide size boundaries (mock HID)');
   }finally{h2.detach();}
  }finally{await new Promise(ok=>usbHTTP.close(ok));deviceHost.detach();}
  console.log('USB_MOCK_E2E_OK: 14-slot real ZIP, HID event, SDK dispatch, unselected key HTTP GET');
  // Original fixture is staged outside userData by CI and is never shipped.
  if(process.env.DF_II_EXTERNAL_TEST_PLUGIN){
   const fake=new TestDeck(),token='external-ipc-ci-page';
   await run("window.externalCIEvents=[];window.deckBridge.onExternalEvent(v=>window.externalCIEvents.push(v));true;");
   const JSZip=require('jszip'),archive=new JSZip(),fixture=process.env.DF_II_EXTERNAL_TEST_PLUGIN,folderName=path.basename(fixture);
   function addOriginal(dir,relative){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const src=path.join(dir,entry.name),name=relative+'/'+entry.name;if(entry.isDirectory())addOriginal(src,name);else if(entry.isFile())archive.file(name,fs.readFileSync(src));else throw Error('Invalid CI fixture');}}
   addOriginal(fixture,folderName);
   selfTestPluginPackage=path.join(app.getPath('userData'),folderName+'.zip');
   fs.writeFileSync(selfTestPluginPackage,await archive.generateAsync({type:'nodebuffer',compression:'DEFLATE'}));
   const bad=new JSZip(),badFile=path.join(app.getPath('userData'),'bad.ulanziPlugin.zip');
   bad.file('../manifest.json','{}');fs.writeFileSync(badFile,await bad.generateAsync({type:'nodebuffer'}));
   await assert.rejects(installPluginPackage(badFile,app.getPath('temp'),()=>{throw Error('unexpected import');}),/압축 경로/);
   await run("window.IISettings.open('plugins');true;");
   await until("!!document.querySelector('#ii-external-install-package:not(:disabled)')&&!!document.querySelector('#ii-external-import:not(:disabled)')");
   await run("document.querySelector('#ii-external-install-package').click();true;");
   await until("!!document.querySelector('#ii-external-plugin-list [data-plugin-uuid] [data-plugin-op=trust]:not(:disabled)')");
   const list=await run('window.deckBridge.externalList()');assert.equal(list.plugins.length,1);assert.equal(list.plugins[0].actions.length,25);assert.equal(list.plugins[0].trusted,false);
   const plugin=list.plugins[0].uuid;
   await run("document.querySelector('#ii-external-plugin-list [data-plugin-op=backup]').click();true;");
   await until("document.querySelector('#ii-external-plugin-message')?.textContent.includes('원본 백업 완료')");
   assert.equal((await run('window.deckBridge.externalBackups()')).backups.length,1);
   console.log('EXTERNAL_PACKAGE_INSTALL_OK: original ZIP imported via settings, untrusted by default, traversal rejected');
   await run("document.querySelector('#ii-external-plugin-list [data-plugin-op=trust]').click();true;");
   await until("document.querySelector('#ii-external-plugin-list [data-plugin-op=trust]')?.textContent==='승인 해제'");
   await run("document.querySelector('#ii-settings-dialog header button').click();true;");
   await until("!document.querySelector('#ii-settings-dialog')");
   const catalogue=await run(`(()=>{
    const entries=()=>[...document.querySelectorAll('[data-external-plugin] [data-action-id]')];
    window.IIActionPanel.set('Keypad');const keys=entries(),keyCount=keys.length,icons=keys.every(e=>e.querySelector('img')?.src.startsWith('data:image/')),disabled=keys.every(e=>e.disabled);
    const keySearch=actionSearchChoices().filter(v=>v.id.startsWith('ulanzi::')).length;
    window.IIActionPanel.set('Encoder');const knobCount=entries().length,knobSearch=actionSearchChoices().filter(v=>v.id.startsWith('ulanzi::')).length;
    window.IIActionPanel.set('Keypad');return {keyCount,knobCount,keySearch,knobSearch,icons,disabled};
   })()`);
   assert.deepEqual(catalogue,{keyCount:24,knobCount:1,keySearch:24,knobSearch:1,icons:true,disabled:false});
   console.log('EXTERNAL_PLUGIN_CATALOGUE_OK: settings import/approval, original action artwork, controller tabs and search');
   const sourceOrder=await run(`(()=>{
    const root=document.getElementById('library-list'),plugin=root.querySelector('[data-external-plugin]'),id=plugin.dataset.category,first=root.firstElementChild.dataset.category;
    const marker=plugin.querySelector('.ii-source-mark'),built=root.querySelector('[data-source=builtin]'),deck=root.querySelector('[data-source=deckforge]');
    const source={external:marker?.dataset.source,builtin:!!built,deckforge:!!deck,tooltip:marker?.title,one:plugin.querySelectorAll('.ii-source-mark').length};
    const drag=(from,to,after)=>{const a=[...root.children].find(e=>e.dataset.category===from),b=[...root.children].find(e=>e.dataset.category===to),grip=a.querySelector('.ii-category-grip'),head=b.querySelector('.ii-category-header'),rect=head.getBoundingClientRect(),dt=new DataTransfer();grip.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dt}));head.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt,clientY:after?rect.bottom-1:rect.top+1}));grip.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));};
    drag(id,first,false);const moved=root.firstElementChild.dataset.category===id,stored=JSON.parse(localStorage.getItem('deckforge-ii-action-category-order-v1'))[0]===id;
    window.IIActionPanel.set('Encoder');const knobFirst=root.firstElementChild.dataset.category===id;
    window.IIActionPanel.set('Keypad');const keyFirst=root.firstElementChild.dataset.category===id;
    drag(first,id,false);const reverse=root.firstElementChild.dataset.category===first;
    window.IIActionCategories.reset();const reset=root.lastElementChild.dataset.category===id;
    return {source,moved,stored,knobFirst,keyFirst,reverse,reset};
   })()`);
   assert.deepEqual(sourceOrder,{source:{external:'ulanzi',builtin:true,deckforge:true,tooltip:'Ulanzi 원본 플러그인',one:1},moved:true,stored:true,knobFirst:true,keyFirst:true,reverse:true,reset:true});
   console.log('PLUGIN_SOURCE_ORDER_OK: single source mark, unified native/external drag order, persisted and shared between controller tabs, reset');
   const counter='ulanzi::'+plugin+'::'+plugin+'.titlecounter',dial='ulanzi::'+plugin+'::'+plugin+'.dial';
   await until("window.iiUpdateSafe()");
   const assigned=await run(`(()=>{
    const counter=${JSON.stringify(counter)},dial=${JSON.stringify(dial)};
    const grid=()=>document.querySelector('#key-grid .deck-key[data-index="0"]'),knob=()=>document.querySelectorAll('#physical-controls .physical-control')[2];
    const drag=(id,tab,target,accept)=>{
     window.IIActionPanel.set(tab);
     const source=[...document.querySelectorAll('[data-external-plugin] [data-action-id]')].find(e=>e.dataset.actionId===id);
     if(!source)throw Error('Missing action source '+id);
     const dt=new DataTransfer();source.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dt}));
     const before=JSON.stringify(state),selected=state.selected,dest=target();
     dest.dispatchEvent(new DragEvent('dragenter',{bubbles:true,cancelable:true,dataTransfer:dt}));
     const over=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt});dest.dispatchEvent(over);
     const stable=before===JSON.stringify(state)&&selected===state.selected,highlight=dest.classList.contains('drag-over');
     if(!stable||highlight!==accept||over.defaultPrevented!==accept)throw Error('Wrong drag hover: '+JSON.stringify({id,stable,highlight,accept,prevented:over.defaultPrevented}));
     dest.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));
     source.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));
     if(accept){document.querySelector('#ii-replace-action[open] .primary')?.click();if(document.querySelector('#ii-replace-action'))throw Error('Replacement dialog not synchronously released');const index=tab==='Encoder'?16:0;if(window.IIExternalAssignments.at(state,index)?.settings?.actionUUID!==id.split('::').at(-1))throw Error('Drop did not assign: '+JSON.stringify({id,index,dirty:!!inspectorSession?.dirty,editing:inspectorEditing,selected:state.selected,dialog:!!document.querySelector('#inspector-unsaved-dialog[open]')}));}
     else if(JSON.stringify(state)!==before||document.querySelector('#ii-replace-action[open]'))throw Error('Incompatible drop changed state');
    };
    drag(dial,'Encoder',grid,false);drag(counter,'Keypad',knob,false);
    drag(counter,'Keypad',grid,true);drag(dial,'Encoder',knob,true);
    const a=window.IIExternalAssignments.at(state,0)?.settings?.actionUUID===counter.split('::').at(-1),b=window.IIExternalAssignments.at(state,16)?.settings?.actionUUID===dial.split('::').at(-1);
    const entries=window.IIExternalAssignments.descriptors(state),restored=window.IIExternalAssignments.descriptors(DeckCore.migrateState(JSON.parse(JSON.stringify(state))));
    return {a,b,entries,restored,heading:document.querySelector('#ii-action-settings')?.parentElement.querySelector('strong')?.textContent};
   })()`);
   assert(assigned.a&&assigned.b,'External assignment failed: '+JSON.stringify(assigned));assert.equal(assigned.entries.length,2);assert.deepEqual(assigned.entries,assigned.restored);assert.equal(assigned.heading,'15 Dial - all events');
   console.log('EXTERNAL_DRAG_DROP_OK: real library drag events, compatible hover without selection, rejected crossed controllers, confirmation and persistence');
   await until("window.externalCIEvents.some(v=>v.slot===0&&v.frame?.title==='0')");
   await run("choose(0);true;");assert.equal(await run("document.querySelector('.ii-action-controls strong')?.textContent"),'02 Counter - setTitle');
   await deviceHost.attach(fake);
   try{
    await until("!window.D200XPageEntryPending()");
    assert(fake.pages.length>=1);
    fake.emit('key',{kind:1,index:0,pressed:true,state:1});fake.emit('key',{kind:1,index:0,pressed:false,state:0});
    await until("window.externalCIEvents.some(v=>v.slot===0&&v.frame?.title==='1')");
    await until("document.querySelector('#key-grid .deck-key .ii-label')?.textContent.includes('1')");
    for(let i=0;i<40&&!fake.keys.length;i++)await new Promise(r=>setTimeout(r,100));
    assert(fake.keys.length>=1);
    console.log('EXTERNAL_ASSIGNMENT_OK: persistent profile identity, dedicated knob, live preview and real installed SDK via device path');
    // Compare actual editor DOM against each latest original SDK host frame.
    const visualKinds=['counter','path','base64','gifpath','gifbase64','marquee'];
    for(const [i,kind] of visualKinds.entries()){
     const id='ulanzi::'+plugin+'::'+plugin+'.'+kind;
     assert(await run("window.IIExternalAssignments.assign("+JSON.stringify(id)+","+(i+1)+",true)"));
    }
    await until("!window.D200XPageEntryPending()");
    const frameExpr=slot=>"window.externalCIEvents.findLast(e=>e.token===window.D200XPageEntryToken()&&e.slot==="+slot+"&&e.type==='frame')?.frame";
    const matched=(slot,format,old=null)=>"(()=>{const f="+frameExpr(slot)+",img=document.querySelector('#key-grid .deck-key[data-index=\""+slot+"\"] .ii-image');return !!f?.image&&f.format==="+JSON.stringify(format)+"&&f.image!=="+JSON.stringify(old)+"&&(f.format==='svg+xml'?(img?.getAttribute('data-render-source')===f.image&&img.getAttribute('src')?.startsWith('blob:')):img?.getAttribute('src')===f.image)&&img.complete&&img.naturalWidth>0;})()";
    for(const [i,kind] of visualKinds.entries())await until(matched(i+1,kind==='path'||kind==='base64'?'png':'svg+xml'));
    for(let slot=1;slot<=6;slot++){
     const old=await run("("+frameExpr(slot)+").image");
     fake.emit('key',{kind:1,index:slot,pressed:true,state:1});fake.emit('key',{kind:1,index:slot,pressed:false,state:0});
     const format=slot===1?'svg+xml':slot<=3?'png':'gif';
     await until(matched(slot,format,old));
     if(slot===1)await until("("+frameExpr(1)+")?.title==='1'&&document.querySelector('#key-grid .deck-key[data-index=\"1\"] .ii-label')?.textContent==='1'");
    }
    for(let slot=4;slot<=6;slot++){
     fake.emit('key',{kind:1,index:slot,pressed:true,state:1});fake.emit('key',{kind:1,index:slot,pressed:false,state:0});
     await until(matched(slot,'svg+xml'));
    }
    console.log('EXTERNAL_IMAGE_PREVIEW_OK: original SVG states, PNG path/Base64, GIF path/Base64/marquee, stop restoration');
    // Same $UA1 frame drives the existing 392x196 wide bitmap in editor and USB.
    const oldWide=await run("JSON.stringify(state.wideDisplay)");
    await run("state.wideDisplay.current='knobs';renderGrid([13]);window.scheduleD200XWideSync();true;");
    await until("window.D200XKnobInfo()[0]?.title==='READY'&&!!window.D200XKnobInfo()[0]?.icon");
    const wideSrc="document.querySelector('#key-grid .wide .ii-wide-preview')?.getAttribute('src')";
    await until(wideSrc+"?.startsWith('data:image/png;base64,')");
    const initialWide=await run(wideSrc);
    const checkWide=async(expected,previous)=>{
     await until("window.D200XKnobInfo()[0]?.title==="+JSON.stringify(expected));
     await until("!!("+wideSrc+")&&("+wideSrc+")!=="+JSON.stringify(previous));
     const image=await run(wideSrc),png=Buffer.from(image.split(',')[1],'base64');
     assert.equal(png.readUInt32BE(16),392);assert.equal(png.readUInt32BE(20),196);
     // Wide mode blank uses PNG, so match the actual bytes in emitted PAGE/KEY ZIP.
     let found=false;
     for(let n=0;n<100&&!found;n++){
      for(const bytes of [...fake.pages.slice(-3),...fake.keys.slice(-3)]){
       const zip=await JSZip.loadAsync(bytes),name=Object.keys(zip.files).find(k=>/^Images\/k13_.*\.png$/.test(k));
       if(name&&(await zip.file(name).async('nodebuffer')).equals(png)){found=true;break;}
      }
      if(!found)await new Promise(r=>setTimeout(r,100));
     }
     assert(found,'Wide feedback bitmap missing from actual transport: '+expected);
     return image;
    };
    fake.emit('key',{kind:2,index:17,state:3});
    let lastWide=await checkWide('R 1',initialWide);
    fake.emit('key',{kind:2,index:17,state:1});
    lastWide=await checkWide('DOWN 1',lastWide);
    await new Promise(r=>setTimeout(r,850));
    assert.equal(await run("window.D200XKnobInfo()[0]?.title"),'DOWN 1');
    fake.emit('key',{kind:2,index:17,state:5});
    lastWide=await checkWide('HR 2',lastWide);
    fake.emit('key',{kind:2,index:17,state:0});
    await checkWide('UP 2',lastWide);
    await run("state.wideDisplay.current='clock';renderGrid([13]);window.scheduleD200XWideSync();true;");
    assert.equal(await run("window.getD200XWideMode()"),'clock');
    await run("state.wideDisplay=JSON.parse("+JSON.stringify(oldWide)+");renderGrid([13]);window.scheduleD200XWideSync();true;");
    console.log('EXTERNAL_DIAL_WIDE_OK: original UA1 title/icon, rotation/down/held rotation/up, same editor and USB bitmap, native clock preserved');
    // Real original PI saves to host storage; copied instance uses its own ID and the latest values.
    const copyBefore=await run("JSON.stringify(state)"),settingId='ulanzi::'+plugin+'::'+plugin+'.settings';
    try{
     assert(await run("window.IIExternalAssignments.assign("+JSON.stringify(settingId)+",7,true)"));
     await until("!window.D200XPageEntryPending()&&window.externalCIEvents.some(e=>e.token===window.D200XPageEntryToken()&&e.slot===7&&e.frame?.title==='설정 시험')");
     const source=await run("({profile:state.profileId,instance:window.IIExternalAssignments.at(state,7).instanceId})");
     const descriptor=id=>({pluginUUID:plugin,actionUUID:plugin+'.settings',instanceId:id,settings:{}});
     const saveLabel=async(id,label)=>{
      const expr="window.deckBridge.externalInspector(7,"+JSON.stringify(id)+")";
      const matches=()=>BrowserWindow.getAllWindows().filter(w=>{
       if(w.isDestroyed()||w.webContents.isDestroyed())return false;
       try{return new URL(w.webContents.getURL()).searchParams.get('actionid')===id;}catch{return false;}
      });
      assert.equal(await run(expr),true);
      const initial=matches();
      assert.equal(initial.length,1,'Original settings inspector must have exactly one window after automatic/explicit open');
      // Preserve the automatic assignment path, then exercise both sequential
      // replacement and overlapping calls on the same real PI context.
      const prior=initial[0];
      assert.deepEqual(await run("Promise.all(["+expr+","+expr+"])"),[true,true]);
      const active=matches();
      assert.equal(active.length,1,'Duplicate original settings inspector windows');
      assert(prior.isDestroyed(),'Previous original settings inspector window was not destroyed');
      const pi=active[0];
      try{
       let ready=false;for(let i=0;i<80&&!ready;i++){ready=await pi.webContents.executeJavaScript("!!document.getElementById('save')&&!document.getElementById('save').disabled");if(!ready)await new Promise(r=>setTimeout(r,50));}
       if(!ready){
        // Diagnose the original fixture without changing the host, original SDK,
        // readiness deadline or required successful save.
        const detail=await pi.webContents.executeJavaScript(`(()=>{const sdk=typeof $UD==='undefined'?null:$UD;return {documentReady:document.readyState,visibility:document.visibilityState,status:document.getElementById('status')?.textContent||null,savePresent:!!document.getElementById('save'),saveDisabled:document.getElementById('save')?.disabled??null,sdkPresent:!!sdk,socketState:sdk?.websocket?.readyState??null,portMatches:sdk?String(sdk.port)===new URL(location.href).searchParams.get('port'):null,keyMatches:sdk?sdk.key===new URL(location.href).searchParams.get('key'):null,instanceMatches:sdk?sdk.actionid===new URL(location.href).searchParams.get('actionid'):null};})()`);
        console.error('EXTERNAL_PI_READINESS_DIAGNOSTIC:',JSON.stringify({phase:label==='Source latest'?'source':'copy',...detail}));
       }
       assert(ready,'Original settings inspector not ready');
       assert.equal(await pi.webContents.executeJavaScript("$UD.websocket.readyState"),1,'Original PI WebSocket not open');
       assert.equal(matches().length,1,'Original PI window duplicated while waiting for readiness');
       await pi.webContents.executeJavaScript("document.getElementById('label').value="+JSON.stringify(label)+";document.getElementById('save').click();true;");
       let saved=false;for(let i=0;i<80&&!saved;i++){saved=externalRuntime.readSettings([descriptor(id)])[0].label===label;if(!saved)await new Promise(r=>setTimeout(r,50));}
       assert(saved,'Original plugin settings did not persist');
      }finally{if(!pi.isDestroyed())pi.close();}
     };
     await saveLabel(source.instance,'Source latest');
     const duplicate=await run("window.IIExternalAssignments.duplicateProfile('CI external copy',"+JSON.stringify(source.profile)+")");
     assert(duplicate&&duplicate!==source.profile);
     const copied=await run("window.IIExternalAssignments.at(state,7).instanceId");
     assert.notEqual(copied,source.instance);
     assert.deepEqual(await run("window.IIExternalAssignments.at(state,7).settings.pluginSettings"),{label:'Source latest'});
     await until("!window.D200XPageEntryPending()&&window.externalCIEvents.some(e=>e.token===window.D200XPageEntryToken()&&e.slot===7&&e.frame?.title==='Source latest')");
     await saveLabel(copied,'Copy independent');
     assert.deepEqual(externalRuntime.readSettings([descriptor(source.instance),descriptor(copied)]),[{label:'Source latest'},{label:'Copy independent'}]);
     console.log('EXTERNAL_PI_SINGLE_WINDOW_OK: automatic/explicit open, replacement, overlapping requests, one connected window');
     console.log('EXTERNAL_PROFILE_COPY_OK: original PI settings, new ID, copied mount and independent subsequent save');
    }finally{await run("state=DeckCore.migrateState(JSON.parse("+JSON.stringify(copyBefore)+"));inspectorSession=null;persist();render();true;");}

    await run("window.IISettings.open('plugins');true;");
    await until("!!document.querySelector('#ii-external-plugin-list [data-plugin-op=remove]:not(:disabled)')");
    await run("document.querySelector('#ii-external-plugin-list [data-plugin-op=remove]').click();true;");
    await until("document.querySelector('#ii-external-plugin-message')?.textContent.includes('백업 보존')");
    assert.equal((await run('window.deckBridge.externalList()')).plugins.length,0);
    const backupList=await run('window.deckBridge.externalBackups()');assert.equal(backupList.backups.length,2);assert(backupList.backups.every(b=>b.uuid===plugin));
    await until("!!document.querySelector('#ii-external-backup-list [data-plugin-op=export]:not(:disabled)')");
    await run("document.querySelector('#ii-external-backup-list [data-plugin-op=export]').click();true;");
    await until("document.querySelector('#ii-external-plugin-message')?.textContent.includes('ZIP 백업 완료')");
    const portable=path.join(app.getPath('userData'),'portable-'+backupList.backups[0].id+'.zip');
    assert(fs.existsSync(portable));
    const portableZip=await JSZip.loadAsync(fs.readFileSync(portable));
    assert(Object.keys(portableZip.files).some(n=>n.endsWith('.ulanziPlugin/manifest.json')));
    await assert.rejects(externalRuntime.exportBackup(backupList.backups[0].id,folder=>exportPluginPackage(folder,portable,app.getPath('temp'))),/EEXIST/);
    assert.equal((await run('window.deckBridge.externalBackups()')).backups.length,2);
    await until("!!document.querySelector('#ii-external-backup-list [data-plugin-op=restore]:not(:disabled)')");
    await run("document.querySelector('#ii-external-backup-list [data-plugin-op=restore]').click();true;");
    await until("document.querySelector('#ii-external-plugin-message')?.textContent.includes('복원 완료')");
    const restored=await run('window.deckBridge.externalList()');assert.equal(restored.plugins.length,1);assert.equal(restored.plugins[0].trusted,false);assert.equal(restored.plugins[0].uuid,plugin);assert.equal(restored.plugins[0].actions.length,25);
    await assert.rejects(externalRuntime.restore?Promise.resolve().then(()=>externalRuntime.restore(backupList.backups[0].id)):Promise.resolve(),/already installed/);
    assert.equal((await run('window.deckBridge.externalBackups()')).backups.length,2);
    await run("document.querySelector('#ii-external-plugin-list [data-plugin-op=remove]').click();true;");
    await until("document.querySelector('#ii-external-plugin-message')?.textContent.includes('백업 보존')");
    console.log('EXTERNAL_BACKUP_RESTORE_OK: manual and removal backups, no overwrite, explicit trust, backup retained');
    selfTestPluginPackage=portable;
    await run("document.querySelector('#ii-external-install-package').click();true;");
    await until("document.querySelector('#ii-external-plugin-message')?.textContent.includes('원본 설치 완료')");
    const portableRestored=await run('window.deckBridge.externalList()');
    assert.equal(portableRestored.plugins.length,1);assert.equal(portableRestored.plugins[0].uuid,plugin);assert.equal(portableRestored.plugins[0].trusted,false);
    assert.equal(portableRestored.plugins[0].actions.length,25);
    assert(fs.existsSync(portable));
    await assert.rejects(installPluginPackage(portable,app.getPath('temp'),folder=>externalRuntime.install(folder)),/already installed/);
    await run("document.querySelector('#ii-external-plugin-list [data-plugin-op=remove]').click();true;");
    await until("document.querySelector('#ii-external-plugin-message')?.textContent.includes('백업 보존')");
    console.log('EXTERNAL_PORTABLE_BACKUP_OK: verified original ZIP export, exclusive destination, original install path, duplicate refusal, no trust transfer');
    await run("document.querySelector('#ii-settings-dialog header button').click();true;");
    await until("!document.querySelector('#ii-settings-dialog')");
    assert.equal(await run("document.querySelectorAll('[data-external-plugin]').length"),0);

    // The actual unchanged official Counter is staged outside userData by CI.
    if(process.env.DF_II_ELGATO_TEST_PLUGIN){
     const original=process.env.DF_II_ELGATO_TEST_PLUGIN,meta=require('./elgato/host.cjs').inspectNodePackage(original),uuid=meta.manifest.UUID;
     const originalZip=new JSZip();
     function add(dir,relative){for(const ent of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,ent.name),name=relative+'/'+ent.name;if(ent.isDirectory())add(file,name);else if(ent.isFile())originalZip.file(name,fs.readFileSync(file));else throw Error('Invalid original Counter entry');}}
     add(original,path.basename(original));
     selfTestPluginPackage=path.join(app.getPath('userData'),uuid+'.streamDeckPlugin');
     fs.writeFileSync(selfTestPluginPackage,await originalZip.generateAsync({type:'nodebuffer'}));
     externalRuntime.install(fixture);
     await run("window.IISettings.open('plugins');true;");
     await until("!!document.querySelector('#ii-external-install-package:not(:disabled)')");
     await run("document.querySelector('#ii-external-install-package').click();true;");
     const selector='[data-plugin-uuid="'+uuid+'"]',row=JSON.stringify(selector);
     await until("!!document.querySelector("+row+"+' [data-plugin-op=trust]:not(:disabled)')");
     const mixedList=await run('window.deckBridge.externalList()');
     assert.equal(mixedList.plugins.length,2);
     const added=mixedList.plugins.find(x=>x.uuid===uuid);
     assert.equal(added.format,'elgato');assert.equal(added.trusted,false);assert.equal(added.assignmentReady,true);assert.equal(added.actions.length,meta.actions.size);
     assert(await run("document.querySelector("+row+").textContent.includes('Stream Deck')"));
     await run("document.querySelector("+row+"+' [data-plugin-op=trust]').click();true;");
     await until("document.querySelector("+row+"+' [data-plugin-op=trust]')?.textContent==='승인 해제'");
     assert.equal((await run('window.deckBridge.externalList()')).plugins.find(x=>x.uuid===plugin).trusted,false);
     await run("document.querySelector("+row+"+' [data-plugin-op=backup]').click();true;");
     await until("document.querySelector('#ii-external-plugin-message')?.textContent.includes('원본 백업 완료')");
     const saved=(await run('window.deckBridge.externalBackups()')).backups.find(x=>x.uuid===uuid&&x.format==='elgato');assert(saved);
     const backupSelector=JSON.stringify('[data-backup-id="'+saved.id+'"]');
     await run("document.querySelector("+backupSelector+"+' [data-plugin-op=export]').click();true;");
     await until("document.querySelector('#ii-external-plugin-message')?.textContent.includes('ZIP 백업 완료')");
     const exported=path.join(app.getPath('userData'),'portable-'+saved.id+'.zip');
     assert(Object.keys((await JSZip.loadAsync(fs.readFileSync(exported))).files).some(x=>x.endsWith('.sdPlugin/manifest.json')));
     await run("document.querySelector("+row+"+' [data-plugin-op=remove]').click();true;");
     await until("!document.querySelector("+row+")");
     await run("document.querySelector("+backupSelector+"+' [data-plugin-op=restore]').click();true;");
     await until("!!document.querySelector("+row+"+' [data-plugin-op=trust]:not(:disabled)')");
     assert.equal((await run('window.deckBridge.externalList()')).plugins.find(x=>x.uuid===uuid).trusted,false);
     await assert.rejects(installPluginPackage(exported,app.getPath('temp'),folder=>externalRuntime.install(folder)),/already installed/);
     await externalRuntime.remove(uuid);
     const portableElgato=await installPluginPackage(exported,app.getPath('temp'),folder=>externalRuntime.install(folder));
     assert.equal(portableElgato.format,'elgato');assert.equal(portableElgato.trusted,false);
     
     // Test original packages via the same editor, native property windows and device path.
     await externalRuntime.trust(uuid,true);await externalRuntime.trust(plugin,true);
     await run("document.querySelector('#ii-settings-dialog header button').click();true;");
     await until("!document.querySelector('#ii-settings-dialog')");
     await run("window.IIExternalCatalog.refresh().then(()=>true)");
     const action=added.actions.find(a=>a.controllers.includes('Keypad')),elgatoId='elgato::'+uuid+'::'+action.uuid,ulanziId='ulanzi::'+plugin+'::'+plugin+'.titlecounter';
     assert(action.iconData===null||typeof action.iconData==='string');
     await until("!!document.querySelector("+JSON.stringify('[data-external-plugin="'+uuid+'"] [data-source=streamdeck]')+")");
     const originalState=await run("JSON.stringify(state)");
     try{
      assert(await run("window.IIExternalAssignments.assign("+JSON.stringify(ulanziId)+",8,true)"));
      assert(await run("window.IIExternalAssignments.assign("+JSON.stringify(elgatoId)+",9,true)"));
      await until("!window.D200XPageEntryPending()&&("+frameExpr(8)+")?.title==='0'&&("+frameExpr(9)+")?.title==='0'");
      const assigned=await run("window.IIExternalAssignments.descriptors(state).find(x=>x.slot===9)");
      assert.equal(assigned.format,'elgato');assert.equal(assigned.actionUUID,action.uuid);
      assert.deepEqual(await run("window.IIExternalAssignments.descriptors(DeckCore.migrateState(JSON.parse(JSON.stringify(state)))).find(x=>x.slot===9)"),assigned);
      // The unchanged official Counter uses the original SDPI range control.
      const slider="document.querySelector('sdpi-range')?.shadowRoot?.querySelector('input[type=range]')";
      let pi;
      for(let i=0;i<100&&!pi;i++){
       for(const w of BrowserWindow.getAllWindows()){
        if(w===win||w.isDestroyed())continue;
        try{if(await w.webContents.executeJavaScript('!!('+slider+')')){pi=w;break;}}catch{}
       }
       if(!pi)await new Promise(r=>setTimeout(r,100));
      }
      assert(pi,'Original Elgato inspector missing');
      try{
       await pi.webContents.executeJavaScript("(()=>{const el="+slider+";el.value='4';el.dispatchEvent(new Event('change',{bubbles:true,composed:true}));return true;})()");
       let saved=false;for(let i=0;i<100&&!saved;i++){saved=externalRuntime.readSettings([assigned])[0].incrementBy===4;if(!saved)await new Promise(r=>setTimeout(r,50));}
       assert(saved,'Original Elgato PI setting not saved');
      }finally{if(!pi.isDestroyed())pi.close();}
      const before=fake.pages.length+fake.keys.length;
      fake.emit('key',{kind:1,index:8,pressed:true,state:1});fake.emit('key',{kind:1,index:8,pressed:false,state:0});
      fake.emit('key',{kind:1,index:9,pressed:true,state:1});fake.emit('key',{kind:1,index:9,pressed:false,state:0});
      await until("("+frameExpr(8)+")?.title==='1'&&("+frameExpr(9)+")?.title==='4'");
      await until("document.querySelector('#key-grid .deck-key[data-index=\"9\"] .ii-label')?.textContent==='4'");
      for(let i=0;i<100&&fake.pages.length+fake.keys.length===before;i++)await new Promise(r=>setTimeout(r,100));
      assert(fake.pages.length+fake.keys.length>before,'Mixed native transport update missing');
      assert(await run("window.deckBridge.externalPreview(9,"+JSON.stringify(assigned.instanceId)+",'down')"));
      await until("("+frameExpr(9)+")?.title==='8'");
      console.log('ELGATO_EDITOR_KEYPAD_OK: original Counter and Ulanzi Probe on one editor page, original HTML settings, persisted format, input, live preview and device transport');
     }finally{await run("state=DeckCore.migrateState(JSON.parse("+JSON.stringify(originalState)+"));inspectorSession=null;persist();render();true;");}

     if(process.env.DF_II_ELGATO_LAYOUTS){
      const installed=externalRuntime.install(process.env.DF_II_ELGATO_LAYOUTS);
      await externalRuntime.trust(installed.uuid,true);
      const dialId='elgato::'+installed.uuid+'::'+installed.uuid+'.feedback';
      await run("window.IIExternalCatalog.refresh().then(()=>true)");
      const before=await run("JSON.stringify(state)");
      try{
       await run("state.wideDisplay.current='knobs';renderGrid([13]);window.scheduleD200XWideSync();true;");
       assert(await run("window.IIExternalAssignments.assign("+JSON.stringify(dialId)+",16,true)"));
       const descriptor=await run("window.IIExternalAssignments.descriptors(state).find(x=>x.slot===16)");
       assert.equal(descriptor.format,'elgato');
       await until("!window.D200XPageEntryPending()&&window.D200XKnobInfo()[0]?.title?.endsWith('50')");
       fake.emit('key',{kind:2,index:17,state:3});
       await until("window.D200XKnobInfo()[0]?.title?.endsWith('51')");
       fake.emit('key',{kind:2,index:17,state:1});
       fake.emit('key',{kind:2,index:17,state:4});
       fake.emit('key',{kind:2,index:17,state:0});
       await until("window.D200XKnobInfo()[0]?.title?.endsWith('50')");
       assert.equal(externalRuntime.readSettings([descriptor])[0].value,50);
       const customId='elgato::'+installed.uuid+'::'+installed.uuid+'.custom-layout';
       assert(await run("window.IIExternalAssignments.assign("+JSON.stringify(customId)+",17,true)"));
       await until("!window.D200XPageEntryPending()&&("+frameExpr(17)+")?.originalLayout==='layouts/custom-layout-1.json'");
       fake.emit('key',{kind:2,index:18,state:3});
       await until("("+frameExpr(17)+")?.originalLayout==='layouts/custom-layout-2.json'&&window.D200XKnobInfo()[1]?.icon?.startsWith('data:image/png;base64,')");
       const dog=await run("window.D200XKnobInfo()[1].icon");
       fake.emit('key',{kind:2,index:18,state:3});
       await until("("+frameExpr(17)+")?.originalLayout==='layouts/custom-layout-3.json'&&window.D200XKnobInfo()[1]?.title?.endsWith('50')&&window.D200XKnobInfo()[1]?.icon?.startsWith('data:image/svg+xml;base64,')");
       assert.notEqual(await run("window.D200XKnobInfo()[1].icon"),dog);
       console.log('ELGATO_EDITOR_LAYOUT_PROJECTION_OK: original custom layout image and value through existing wide feedback');
       console.log('ELGATO_EDITOR_ENCODER_OK: original Layout Previews on existing D200X knob, wide feedback and physical input simulator');
      }finally{
       await run("state=DeckCore.migrateState(JSON.parse("+JSON.stringify(before)+"));inspectorSession=null;persist();render();true;");
       await externalRuntime.remove(installed.uuid);
      }
     }
     await externalRuntime.remove(uuid);await externalRuntime.remove(plugin);
     await run("window.IIExternalCatalog.refresh().then(()=>true)");
     await until("!document.querySelector('#ii-settings-dialog')");assert.equal(externalRuntime.list().plugins.length,0);
     console.log('ELGATO_EDITOR_MANAGEMENT_OK: original Counter archive, shared settings UI, independent approval, original ZIP backup and restore, shared catalogue');
    }
    console.log('EXTERNAL_EDITOR_IPC_OK: original installed SDK, main/preload, single device host PAGE/KEY, physical event routing, remove');
   }finally{deviceHost.detach();await externalRuntime.close();externalRuntime=null;externalPage=null;}
  }
  const {centeredBounds,ownedBounds}=require('./external/inspector-window.cjs');
  assert.deepEqual(centeredBounds({x:-1500,y:100,width:980,height:900},{x:-1920,y:0,width:1920,height:1040},420,440),{x:-1220,y:330,width:420,height:440});
  assert.deepEqual(ownedBounds(win,420,440),centeredBounds(win.getBounds(),screen.getDisplayMatching(win.getBounds()).workArea,420,440));
  console.log('OWNED_WINDOW_POSITION_OK: editor monitor, negative coordinates and work area');
  // Run visible-window tests last: do not hide a previously visible Electron
  // renderer mid-suite, which can defer HTML dialog close events in Chromium.
  win.show();
  try{
   colorTestChoice='#13579b';
   const visibleColor=colorDialog.select('#abcdef',[]);assert(win.isEnabled(),'editor must remain enabled while Qt is open');
   assert.equal((await visibleColor).color,'#13579b');assert(win.isEnabled());
   colorTestChoice='cancel';
   const terminated=colorDialog.select('#abcdef',[]);assert(win.isEnabled());
   colorDialog.close();await assert.rejects(terminated);assert(win.isEnabled(),'editor must remain enabled after child termination');
   assert.equal(await colorDialog.select('#abcdef',[]),null,'color dialog can reopen after child termination');
  }finally{colorTestChoice='cancel';}
  console.log('QT_COLOR_DIALOG_OK: visible Qt, editor enabled, killed child recovery, helper excluded from USB conflict check');
  // Authenticated local API: verify the real editor without HID and without a second application.
  const apiInfo=await frontendStart;assert(apiInfo,'Frontend API did not start');
  assert.equal(deviceHost.status().connected,false);
  const apiOriginal=await run("JSON.stringify(state)");
  const WS=require('ws'),url='ws://127.0.0.1:'+apiInfo.port+'/v1';
  let apiSocket=null,apiFrame=null;
  const awaitFrame=async predicate=>{for(let i=0;i<100;i++){if(apiFrame&&predicate(apiFrame))return apiFrame;await new Promise(r=>setTimeout(r,100));}throw Error('Frontend API frame timeout');};
  try{
   await run("inspectorSession=null;state.folderPath=[];state.pages=[DeckCore.blankPage(),DeckCore.blankPage()];state.page=0;state.selected=null;const a=newAction('next');currentPage()[0]=a;persist();render();true");
   await new Promise((ok,fail)=>{const bad=new WS(url);bad.once('unexpected-response',(_req,res)=>{res.resume();assert.equal(res.statusCode,401);ok();});bad.once('open',()=>{bad.terminate();fail(Error('Unauthenticated frontend API opened'));});bad.once('error',()=>{});});
   apiSocket=new WS(url,{headers:{Authorization:'Bearer '+apiInfo.token},maxPayload:32*1024*1024});
   apiSocket.on('message',bytes=>{const v=JSON.parse(bytes.toString());if(v.type==='frame'){if(!apiFrame||v.token!==apiFrame.token)apiFrame={...v,keys:[]};const keys=new Map(apiFrame.keys.map(k=>[k.index,k]));for(const k of v.keys)keys.set(k.index,k);apiFrame={...v,keys:[...keys.values()]};}});
   await new Promise((ok,fail)=>{apiSocket.once('open',ok);apiSocket.once('error',fail);});
   const first=await awaitFrame(v=>v.page===1&&v.count===2&&v.keys.length===14&&v.keys.some(k=>k.index===0&&k.enabled));
   apiSocket.send(JSON.stringify({type:'key',token:first.token,index:0,phase:'down'}));
   apiSocket.send(JSON.stringify({type:'key',token:first.token,index:0,phase:'up'}));
   const second=await awaitFrame(v=>v.page===2&&v.token!==first.token&&v.keys.length===14);
   apiSocket.send(JSON.stringify({type:'page',token:second.token,direction:-1}));
   await awaitFrame(v=>v.page===1&&v.token!==second.token);
   await run("document.querySelector('#next-page').click();true");await awaitFrame(v=>v.page===2);
   console.log('II_FRONTEND_API_OK: authenticated loopback, no HID, key and bidirectional page navigation');
  }finally{apiSocket?.terminate();await run("state=DeckCore.migrateState(JSON.parse("+JSON.stringify(apiOriginal)+"));inspectorSession=null;persist();render();true");frontendApi?.close();}
  log('self-test-pass');windowsAction?.close();app.exit(0);
 }
}).catch(e=>{console.error(e);if(logFile)log('fatal',{message:String(e.stack||e)});app.exit(1);});
app.on('child-process-gone',(_event,details)=>{
 if(details.name===DEVICE_WORKER_SERVICE)log('usb-worker-process-gone',{reason:details.reason,code:details.exitCode});
});
app.on('second-instance',showEditor);
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',event=>{
 quitting=true;
 popTest?.cancel('quit');
 if((externalRuntime||deviceHost?.close)&&!externalQuitReady){
  event.preventDefault();
  if(!quitCleanupStarted){
   quitCleanupStarted=true;
   try{require('./sysstats-ii.cjs').stop(true);}catch{}
   try{frontendApi?.close();}catch{}
   frontendApi=null;
   try{nativeDropHost.stop();}catch{}
   const usbClose=deviceHost?.close?deviceHost.close():deviceHost?.detach();
   const tasks=Promise.allSettled([usbClose,externalRuntime?.close()]);
   let timedOut=false;
   const timer=setTimeout(()=>{
    timedOut=true;
    log('quit-cleanup-timeout',{timeoutMs:QUIT_CLEANUP_TIMEOUT_MS,hasExternal:!!externalRuntime});
    externalQuitReady=true;app.quit();
   },QUIT_CLEANUP_TIMEOUT_MS);
   void tasks.then(([usb,external])=>{
    clearTimeout(timer);
    if(usb.status==='rejected')log('usb-close-error',{message:String(usb.reason)});
    if(external.status==='rejected')log('external-close-error',{message:String(external.reason)});
    if(timedOut)return;
    externalQuitReady=true;app.quit();
   });
  }
  return;
 }
 stopBackgroundResources();if(!deviceHost?.close)deviceHost?.detach();});
app.on('will-quit',()=>{if(!selfTest&&logFile)try{log('app-will-quit',{quitting,externalQuitReady});}catch{}});
