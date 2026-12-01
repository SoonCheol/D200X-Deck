'use strict';
const {randomUUID}=require('node:crypto');
async function openInspectorWindow({host,uuid,context,BrowserWindow,parent,show=true,controller='Keypad',device='D200X',title}){
 const handle=await host.openInspector(uuid,context,{controller,device});
 let win;
 try{
  win=new BrowserWindow({width:420,height:440,show:false,...(title?{title}:{}),...(parent?{parent,modal:true}:{}),webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,partition:'ulanzi-pi-'+randomUUID()}});
  const origin=new URL(handle.url).origin,contents=win.webContents;
  contents.setWindowOpenHandler(()=>({action:'deny'}));
  contents.on('will-navigate',(e,url)=>{if(new URL(url).origin!==origin)e.preventDefault();});
  contents.on('will-redirect',(e,url)=>{if(new URL(url).origin!==origin)e.preventDefault();});
  win.once('closed',()=>handle.close());
  await win.loadURL(handle.url);
  if(show)win.show();return win;
 }catch(e){handle.close();if(win&&!win.isDestroyed())win.destroy();throw e;}
}
module.exports={openInspectorWindow};
