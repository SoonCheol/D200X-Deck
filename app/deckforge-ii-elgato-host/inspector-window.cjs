'use strict';
const {randomUUID}=require('node:crypto');
const {ownedBounds,showOwnedWindow}=require('../deckforge-ii-plugin-host/inspector-window.cjs');
// Keep original HTML, scripts and settings UI unchanged. Supply only the official
// registration callback, after the original document has loaded.
async function openElgatoInspector({host,instanceId,BrowserWindow,parent=null,show=true,title='속성 편집'}){
 const handle=await host.openInspector(instanceId);let win;
 try{
  win=new BrowserWindow({...ownedBounds(parent,420,440),show:false,title,backgroundColor:'#292929',...(parent?{parent,modal:true}:{}),webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,partition:'elgato-pi-'+randomUUID()}});
  const contents=win.webContents;
  const closed=id=>{if(id===handle.uuid&&!win.isDestroyed())win.close();};
  host.on('inspectorClosed',closed);
  win.once('closed',()=>{host.off('inspectorClosed',closed);handle.close();if(show&&parent&&!parent.isDestroyed())parent.focus();});
  contents.setWindowOpenHandler(()=>({action:'deny'}));
  const guard=(e,url)=>{try{if(new URL(url).origin!==handle.origin)e.preventDefault();}catch{e.preventDefault();}};
  contents.on('will-navigate',guard);contents.on('will-redirect',guard);
  contents.on('render-process-gone',()=>{if(!win.isDestroyed())win.destroy();});
  if(show)showOwnedWindow(win,parent);
  await win.loadURL(handle.url);
  const args=[String(handle.port),handle.uuid,handle.registrationEvent,JSON.stringify(handle.info),JSON.stringify(handle.actionInfo)];
  if(win.isDestroyed())throw Error('Inspector closed');
  const registered=await contents.executeJavaScript('(()=>{const connect=window.connectElgatoStreamDeckSocket;if(typeof connect!=="function")return false;connect.apply(window,'+JSON.stringify(args)+');return true;})()');
  if(!registered)throw Error('Original inspector registration callback not available');
  await contents.insertCSS('html { outline: 2px solid #858c98 !important; outline-offset: -2px !important; }');
  return win;
 }catch(e){handle.close();if(win&&!win.isDestroyed())win.destroy();throw e;}
}
module.exports={openElgatoInspector};
