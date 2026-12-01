'use strict';
const {randomUUID}=require('node:crypto'),path=require('node:path');
const {ipcMain,dialog}=require('electron');
// Electron bounds and screen work areas are both DIP, including negative
// coordinates on monitors to the left/above the primary monitor.
function centeredBounds(owner,area,width,height){
 width=Math.min(width,area.width);height=Math.min(height,area.height);
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
 return {width,height,x:clamp(Math.round(owner.x+(owner.width-width)/2),area.x,area.x+area.width-width),y:clamp(Math.round(owner.y+(owner.height-height)/2),area.y,area.y+area.height-height)};
}
function ownedBounds(owner,width,height){
 if(!owner||owner.isDestroyed())return {width,height};
 const bounds=owner.getBounds(),area=require('electron').screen.getDisplayMatching(bounds).workArea;
 return centeredBounds(bounds,area,width,height);
}
function showOwnedWindow(win,parent){
 if(win.isDestroyed())return;
 if(parent&&!parent.isDestroyed()){
  if(parent.isMinimized())parent.restore();
  if(!parent.isVisible())parent.show();
 }
 win.show();win.moveTop();win.focus();
}
async function openInspectorWindow({host,uuid,context,BrowserWindow,parent,show=true,controller='Keypad',device='D200X',title}){
 const handle=await host.openInspector(uuid,context,{controller,device});
 let win;
 try{
  if(parent?.isDestroyed())throw Error('Editor window closed');
  if(show&&parent){if(parent.isMinimized())parent.restore();if(!parent.isVisible())parent.show();parent.focus();}
  win=new BrowserWindow({...ownedBounds(parent,420,440),show:false,backgroundColor:'#292929',...(title?{title}:{}),...(parent?{parent,modal:true}:{}),webPreferences:{preload:path.join(__dirname,'inspector-preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,partition:'ulanzi-pi-'+randomUUID()}});
  const origin=new URL(handle.url).origin,contents=win.webContents;
  contents.setWindowOpenHandler(()=>({action:'deny'}));
  contents.on('will-navigate',(e,url)=>{if(new URL(url).origin!==origin)e.preventDefault();});
  contents.on('will-redirect',(e,url)=>{if(new URL(url).origin!==origin)e.preventDefault();});
  // A private preload marks explicit, trusted Save clicks before plugin
  // handlers run. Automatic settings messages must not dismiss the PI.
  const channel='ii:inspector-explicit-save';let requestedAt=0,closeTimer=null;
  const clicked=event=>{
   if(event.sender!==contents)return;
   event.returnValue=false;
   if(event.senderFrame!==contents.mainFrame)return;
   requestedAt=Date.now();clearTimeout(closeTimer);event.returnValue=true;
  };
  const saved=result=>{
   if(result.origin!==origin||!requestedAt||Date.now()-requestedAt>5000||win.isDestroyed())return;
   clearTimeout(closeTimer);
   if(!result.ok){requestedAt=0;if(show)void dialog.showMessageBox(win,{type:'error',title:'저장 실패',message:'설정을 저장하지 못했습니다.',detail:String(result.message||'')});return;}
   closeTimer=setTimeout(()=>{requestedAt=0;if(!win.isDestroyed())win.close();},200);
  };
  ipcMain.on(channel,clicked);host.on('inspector-save-result',saved);
  win.once('closed',()=>{clearTimeout(closeTimer);ipcMain.removeListener(channel,clicked);host.off('inspector-save-result',saved);handle.close();if(show&&parent&&!parent.isDestroyed())parent.focus();});
  if(process.platform==='win32'&&typeof win.setAccentColor==='function')win.setAccentColor('#858c98');
  // Make the modal visible while loading, not a hidden disabled owner.
  if(show)showOwnedWindow(win,parent);
  await win.loadURL(handle.url);
  if(!win.isDestroyed())await contents.insertCSS('html { outline: 2px solid #858c98 !important; outline-offset: -2px !important; }');
  return win;
 }catch(e){handle.close();if(win&&!win.isDestroyed())win.destroy();throw e;}
}
module.exports={openInspectorWindow,centeredBounds,ownedBounds,showOwnedWindow};
