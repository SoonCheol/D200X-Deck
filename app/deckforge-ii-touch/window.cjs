'use strict';
const fs=require('node:fs'),path=require('node:path');
function validCommand(v){
 if(!v||typeof v!=='object')return false;
 if(['close','minimize','ready','cancel-all'].includes(v.type))return true;
 if(typeof v.token!=='string'||v.token.length>128)return false;
 if(v.type==='page')return v.direction===-1||v.direction===1;
 return v.type==='key'&&Number.isInteger(v.index)&&v.index>=0&&v.index<14&&['down','up','cancel'].includes(v.phase);
}
function createTouch({app,BrowserWindow,ipcMain,screen,Tray,Menu,nativeImage,editor,log=()=>{}}){
 let window=null,tray=null,priorThrottle=null,frame=null,opened=false;
 const filename=path.join(app.getPath('userData'),'touch-position.json');
 const sendEditor=(channel,value)=>{const w=editor();if(w&&!w.isDestroyed()&&!w.webContents.isDestroyed())w.webContents.send(channel,value);};
 const send=(value)=>{if(window&&!window.isDestroyed()&&!window.webContents.isDestroyed())window.webContents.send('ii-touch:frame',value);};
 function position(width,height){
  let saved;try{saved=JSON.parse(fs.readFileSync(filename,'utf8'));}catch{}
  const valid=Number.isFinite(saved?.x)&&Number.isFinite(saved?.y);
  const area=(valid?screen.getDisplayNearestPoint({x:saved.x+width/2,y:saved.y+height/2}):screen.getDisplayNearestPoint(screen.getCursorScreenPoint())).workArea;
  return {x:Math.round(Math.max(area.x,Math.min(area.x+area.width-width,valid?saved.x:area.x+(area.width-width)/2))),y:Math.round(Math.max(area.y,Math.min(area.y+area.height-height,valid?saved.y:area.y+(area.height-height)/2)))};
 }
 function savePosition(w){try{const {x,y}=w.getNormalBounds();fs.writeFileSync(filename,JSON.stringify({x,y}));}catch(e){log('touch-position-error',{message:String(e.message||e)});}}
 function restore(){if(!window||window.isDestroyed())return;if(window.isMinimized())window.restore();window.showInactive();}
 function active(value){
  if(opened===value)return;opened=value;
  const e=editor();if(e&&!e.isDestroyed()&&!e.webContents.isDestroyed()){
   if(value){priorThrottle=e.webContents.getBackgroundThrottling();e.webContents.setBackgroundThrottling(false);}
   else if(priorThrottle!==null){e.webContents.setBackgroundThrottling(priorThrottle);priorThrottle=null;}
   sendEditor('ii-touch:active',value);
  }
  if(!value)frame=null;
 }
 const onPublish=(event,value)=>{
  const e=editor();if(!opened||!e||e.isDestroyed()||event.sender!==e.webContents||!window||window.isDestroyed())return;
  if(!value||typeof value.token!=='string'||!Array.isArray(value.keys)||value.keys.some(k=>!Number.isInteger(k.index)||k.index<0||k.index>13||typeof k.html!=='string'))return;
  const m=value.metrics;if(!m||![m.edge,m.gap,m.radius,m.border].every(Number.isFinite)||m.edge<40||m.edge>150||m.gap<0||m.gap>30)return;
  const fresh=!frame||frame.token!==value.token;
  if(fresh)frame={...value,keys:[]};
  const keys=new Map(frame.keys.map(k=>[k.index,k]));for(const k of value.keys)keys.set(k.index,k);
  frame={...value,keys:[...keys.values()]};
  const width=Math.ceil(m.edge*5+m.gap*4+20),height=Math.ceil(m.edge*3+m.gap*2+74);
  const [w,h]=window.getContentSize();if(w!==width||h!==height)window.setContentSize(width,height);
  send(value);
 };
 const onCommand=(event,v)=>{
  if(!window||window.isDestroyed()||event.sender!==window.webContents||!validCommand(v))return;
  if(v.type==='ready'){if(frame)send(frame);return;}
  if(v.type==='close'){window.close();return;}
  if(v.type==='minimize'){sendEditor('ii-touch:command',{type:'cancel-all'});window.minimize();return;}
  if(v.type==='cancel-all'){sendEditor('ii-touch:command',v);return;}
  if(!frame||v.token!==frame.token)return;
  sendEditor('ii-touch:command',v);
 };
 ipcMain.on('ii-touch:publish',onPublish);ipcMain.on('ii-touch:command',onCommand);
 async function open(){
  if(window&&!window.isDestroyed()){restore();return;}
  const e=editor();if(!e||e.isDestroyed())return;
  const icon=nativeImage.createFromPath(path.join(__dirname,'app.png'));
  const trayIcon=nativeImage.createFromPath(path.join(__dirname,'tray.png'));
  if(icon.isEmpty()||trayIcon.isEmpty())throw Error('Touch icon missing');
  const width=464,height=336;
  const w=new BrowserWindow({...position(width,height),width,height,useContentSize:true,title:'DeckForge II Touch',icon,frame:false,focusable:false,skipTaskbar:true,resizable:false,maximizable:false,fullscreenable:false,show:false,backgroundColor:'#292929',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  window=w;w.webContents.setWindowOpenHandler(()=>({action:'deny'}));w.webContents.on('will-navigate',event=>event.preventDefault());
  w.on('minimize',()=>sendEditor('ii-touch:command',{type:'cancel-all'}));
  w.on('close',()=>savePosition(w));
  w.on('closed',()=>{if(window!==w)return;sendEditor('ii-touch:command',{type:'cancel-all'});window=null;active(false);if(tray&&!tray.isDestroyed())tray.destroy();tray=null;});
  w.webContents.on('render-process-gone',()=>{if(!w.isDestroyed())w.destroy();});
  try{
   await w.loadFile(path.join(__dirname,'index.html'));
   if(w.isDestroyed())return;
   tray=new Tray(trayIcon);tray.setToolTip('DeckForge II Touch '+app.getVersion()+' Beta');tray.on('click',restore);
   tray.setContextMenu(Menu.buildFromTemplate([{label:'Touch 열기',click:restore},{label:'Touch 최소화',click:()=>w.minimize()},{label:'Touch 닫기',click:()=>w.close()}]));
   active(true);restore();
  }catch(e){if(!w.isDestroyed())w.destroy();throw e;}
 }
 function close(){if(window&&!window.isDestroyed())window.close();}
 function dispose(){close();ipcMain.removeListener('ii-touch:publish',onPublish);ipcMain.removeListener('ii-touch:command',onCommand);}
 return {open,close,dispose};
}
module.exports={createTouch,validCommand};
