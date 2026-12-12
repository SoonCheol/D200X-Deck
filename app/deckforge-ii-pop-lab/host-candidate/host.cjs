'use strict';
const path=require('node:path');
const {popupBounds}=require('./geometry.cjs');
const {createKnobRouter}=require('./knob-router.cjs');
// The popup receives display-only data. Never pass action settings or execute commands here.
function cleanDisplaySlots(value){
 if(!Array.isArray(value)||value.length<8||value.length>128||value.length%8!==0)return null;
 return value.map(item=>{
  if(!item||typeof item.title!=='string'||typeof item.glyph!=='string')return null;
  const image=typeof item.image==='string'&&item.image.length<1024*1024&&/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(item.image)?item.image:null;
  return {title:item.title.slice(0,64),glyph:item.glyph.slice(0,8),image};
 });
}
function createPopTest({BrowserWindow,screen,ipcMain,version,log=()=>{},getStatus,guard,escapeShortcut=null,channel='ii:pop-test'}){
 const router=createKnobRouter();
 let current=null,epoch=0,opening=false,disposed=false,escapeOwned=false;
 const allowed=()=>{const s=getStatus();return s?.connected===true&&!s.paused&&!s.inputSuspended;};
 function closeWindow(reason){
  epoch++;
  if(escapeOwned){escapeOwned=false;escapeShortcut.unregister('Escape');}
  const s=current;current=null;
  if(!s)return;
  clearTimeout(s.timer);
  if(!s.win.isDestroyed())s.win.destroy();
  log('pop-test-close',{reason});
 }
 function cancel(reason='cancel'){
  if(!router.cancel(reason))closeWindow(reason);
 }
 function authorized(e){return !!current&&!current.win.isDestroyed()&&e.sender===current.win.webContents&&e.senderFrame===current.win.webContents.mainFrame;}
 ipcMain.handle(channel+':choose',(e,index)=>{
  if(!authorized(e)||!Number.isInteger(index)||index<0||index>=(current.slots?.length||8))return false;
  const s=current,registered=!!s.slots?.[index],execute=registered?s.onSelect:null;
  log('pop-test-select',{index,knob:s.knob,...(s.slots?{registered}:{})});cancel('selected');
  // Destroy the display window and restore the knob before invoking the saved action.
  // No executable data is accepted from the popup renderer.
  const selectedEpoch=epoch;
  if(execute)void(async()=>{
   try{
    if(disposed||current||opening||!allowed()||await guard()!==s.token||epoch!==selectedEpoch||current||opening||!allowed())return;
    const valid=()=>!disposed&&!current&&!opening&&allowed()&&epoch===selectedEpoch;
    await execute(index,valid);
   }catch(error){log('pop-select-error',{message:String(error.message||error)});}
  })();
  return true;
 });
 ipcMain.handle(channel+':close',e=>{if(!authorized(e))return false;cancel('mouse-close');return true;});
 function raise(){const w=current?.win;if(w&&!w.isDestroyed()&&w.isVisible()){w.setAlwaysOnTop(true,'pop-up-menu');w.moveTop();}}
 function closeFromTrigger(slot,knob,token){
  if(!current||!Number.isInteger(slot)||current.ownerSlot!==slot||current.knob!==knob||current.token!==token)return false;
  cancel('same-trigger');return true;
 }
 async function open(index,expectedToken=null,displaySlots=null,onSelect=null,ownerSlot=null){
  if(disposed||opening||current||![17,18,19].includes(index)||!allowed())return false;
  opening=true;const mine=epoch;
  try{
   const token=await guard();
   if(!token||(expectedToken!==null&&token!==expectedToken)||mine!==epoch||!allowed())return false;
   const point=screen.getCursorScreenPoint(),bounds=popupBounds(point,screen.getDisplayNearestPoint(point).workArea);
   const w=new BrowserWindow({...bounds,show:false,frame:false,transparent:true,resizable:false,movable:true,skipTaskbar:true,alwaysOnTop:true,focusable:false,hasShadow:false,webPreferences:{preload:path.join(__dirname,'host-preload.cjs'),additionalArguments:['--pop-test-channel='+channel],contextIsolation:true,nodeIntegration:false,sandbox:true,devTools:false}});
   const s={win:w,knob:index,token,ownerSlot,timer:null,slots:cleanDisplaySlots(displaySlots),onSelect:typeof onSelect==='function'?onSelect:null};current=s;
   w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
   w.webContents.on('will-navigate',e=>e.preventDefault());
   w.on('closed',()=>{if(current===s)cancel('window-closed');});
   w.webContents.on('render-process-gone',()=>{if(current===s)cancel('popup-renderer-gone');});
   await w.loadFile(path.join(__dirname,'index.html'),{query:{version}});
   if(current!==s||mine!==epoch||!allowed()||await guard()!==token||current!==s||mine!==epoch||!allowed()){if(current===s)cancel('open-invalidated');return false;}
   const send=value=>{if(current===s&&!w.isDestroyed())w.webContents.send(channel+':input',value);};
   if(!router.begin(index,{rotate:delta=>send({kind:'rotate',delta}),confirm:()=>{send({kind:'confirm'});s.timer=setTimeout(()=>{if(current===s)cancel('confirm-timeout');},2000);},cancel:closeWindow})){cancel('knob-unavailable');return false;}
   if(s.slots)send({kind:'menu',slots:s.slots});
   if(escapeShortcut&&!escapeShortcut.isRegistered('Escape')){
    escapeOwned=escapeShortcut.register('Escape',()=>{if(current===s)cancel('escape');});
   }
   if(escapeShortcut&&!escapeOwned)log('pop-test-escape-unavailable',{});
   w.on('move',()=>{if(current===s)raise();});
   w.showInactive();raise();log('pop-test-open',{knob:index});return true;
  }catch(error){if(current)cancel('open-error');log('pop-test-error',{message:String(error.message||error)});return false;}
  finally{opening=false;}
 }
 function input(event){try{return router.input(event);}catch(error){cancel('input-error');log('pop-test-error',{message:String(error.message||error)});return true;}}
 function status(value){if(!value?.connected){router.reset('disconnect');closeWindow('disconnect');}else if(value.paused||value.inputSuspended)cancel('input-paused');}
 function page(token){if(current&&current.token!==token)cancel('page-changed');}
 function dispose(){disposed=true;cancel('dispose');ipcMain.removeHandler(channel+':choose');ipcMain.removeHandler(channel+':close');}
 return {open,closeFromTrigger,input,status,page,cancel,dispose,raise,get window(){return current?.win||null;}};
}
module.exports={createPopTest};
