'use strict';
const {randomUUID}=require('node:crypto');
const {createInspector}=require('./inspector.cjs');
const {ownedBounds,showOwnedWindow}=require('./inspector-window.cjs');
// Qt-style documented extension list. Unknown filter formats fail explicitly,
// rather than guessing the requested selection type.
function dialogFilters(filter){
 if(!filter)return [];
 return filter.split(';;').map(group=>{
  const m=/^([^()]*)\(([^()]*)\)$/.exec(group.trim());
  if(!m)throw Error('Unsupported file filter syntax');
  const tokens=m[2].trim().split(/\s+/);
  const extensions=tokens.map(t=>{if(t==='*'||t==='*.*')return '*';if(!/^\*\.[A-Za-z0-9_+-]+(?:\.[A-Za-z0-9_+-]+)*$/.test(t))throw Error('Unsupported file extension filter');return t.slice(2);});
  return {name:m[1].trim()||'Files',extensions};
 });
}
function createWindowServices({BrowserWindow,dialog,parent=()=>null,show=true}){
 const views=new Map();
 async function selectDialog({type,filter,current}){
  const options={properties:[type==='folder'?'openDirectory':'openFile'],...(type==='file'?{filters:dialogFilters(filter)}:{})};
  const editor=parent(),focused=BrowserWindow.getFocusedWindow?.();
  const owner=focused&&!focused.isDestroyed()&&(focused===editor||focused.getParentWindow?.()===editor)?focused:editor;
  const result=await (owner&&!owner.isDestroyed()?dialog.showOpenDialog(owner,options):dialog.showOpenDialog(options));
  return !current()||result.canceled?null:result.filePaths[0]||null;
 }
 async function openView({plugin,root,relative,query,width,height,x,y,current}){
  const handle=await createInspector({root,relative,query});
  let win;
  try{
   if(!current())throw Error('Plugin stopped');
   const owner=parent(),explicit=x!==undefined&&y!==undefined;
   // Preserve explicitly requested SDK popup coordinates; otherwise center on the editor.
   win=new BrowserWindow({...(explicit?{width,height,x,y}:ownedBounds(owner,width,height)),...(!explicit&&owner&&!owner.isDestroyed()?{parent:owner}:{}),show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,partition:'ulanzi-view-'+randomUUID()}});
   const entry={win,handle},group=views.get(plugin)||new Set();group.add(entry);views.set(plugin,group);
   win.once('closed',()=>{handle.close();group.delete(entry);if(!group.size&&views.get(plugin)===group)views.delete(plugin);});
   const origin=new URL(handle.url).origin;
   win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
   win.webContents.on('will-navigate',(e,url)=>{if(new URL(url).origin!==origin)e.preventDefault();});
   win.webContents.on('will-redirect',(e,url)=>{if(new URL(url).origin!==origin)e.preventDefault();});
   await win.loadURL(handle.url);
   if(!current()||win.isDestroyed())throw Error('Popup closed during launch');
   if(show)showOwnedWindow(win,explicit?null:owner);
   return true;
  }catch(e){handle.close();if(win&&!win.isDestroyed())win.destroy();throw e;}
 }
 function closePlugin(plugin){for(const entry of [...(views.get(plugin)||[])]){entry.handle.close();if(!entry.win.isDestroyed())entry.win.destroy();}views.delete(plugin);}
 return {selectDialog,openView,closePlugin};
}
module.exports={createWindowServices,dialogFilters};
