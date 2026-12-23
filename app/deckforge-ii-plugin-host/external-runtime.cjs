'use strict';
const path=require('node:path');
const {UlanziHost}=require('./host.cjs');
const {PluginRegistry}=require('./registry.cjs');
const {VisualStore}=require('./visuals.cjs');
const {PageRouter,hardware}=require('./page-router.cjs');
const {createDeviceOutput}=require('./device-output.cjs');
const {createRasterWindow}=require('./device-raster.cjs');
const {createSystemBridge}=require('./system-bridge.cjs');
const {createWindowServices}=require('./window-services.cjs');
const {openInspectorWindow}=require('./inspector-window.cjs');

// Main-process integration boundary. Does not attach or create a USB device.
// The editor owns page descriptors and acknowledges the actual displayed token.
function createExternalRuntime({userData,WebSocketServer,BrowserWindow,dialog,parent=()=>null,parseState,encoder,hotkeys,sendHotkey,openExternal,openLocal,toast,log=()=>{},language='en',publish=()=>{},showWindows=true,elgatoManagement=null}){
 const windows=createWindowServices({BrowserWindow,dialog,parent,show:showWindows});
 const system=createSystemBridge({...windows,hotkeys,sendHotkey,openExternal,openLocal,toast,log:v=>log('external-plugin-log',v)});
 const host=new UlanziHost({WebSocketServer,BrowserWindow,language,system,settingsFile:path.join(userData,'ulanzi-plugin-settings.json')});
 const registry=new PluginRegistry({userData,host}),visuals=new VisualStore({host,parseState});
 // One shared page router and USB output owner, with separate native engines.
 const mixed=elgatoManagement?elgatoManagement.createMixedRouting({ulanzi:{host,registry,visuals},elgato:elgatoManagement.engine}):null;
 const management=mixed?.registry||registry,routeHost=mixed?.host||host;
 const router=new PageRouter({...((mixed)||{host,registry,visuals}),autoRecover:true});
 router.on('recovery',v=>log('external-plugin-recovery',v));
 function list(options){const result=management.list(options);return {...result,plugins:result.plugins.map(plugin=>({...plugin,format:plugin.format||'ulanzi',assignmentReady:plugin.format!=='elgato'||plugin.actions.some(a=>a.controllers.some(c=>c==='Keypad'||c==='Encoder'))}))};}
 const raster=createRasterWindow(BrowserWindow),output=createDeviceOutput({...raster,encoder,log});
 let page=null,serial=0,closed=false;const frames=new Map(),slots=new Set(),inspectors=new Map(),inspectorOpening=new Map();
 function changed(event){publish(event);}
 host.on('diagnostic',v=>log('external-host-diagnostic',v));
 host.on('unhandled',v=>log('external-host-unhandled',v));
 visuals.on('diagnostic',v=>log('external-visual-diagnostic',v));
 elgatoManagement?.engine.host.on('diagnostic',v=>log('elgato-host-diagnostic',v));
 router.on('frame',v=>{if(v.token!==page)return;frames.set(v.slot,v.frame);if(v.slot<13)serial++;changed({type:'frame',...v});});
 router.on('removed',v=>{if(v.token!==page)return;frames.delete(v.slot);if(v.slot<13)serial++;changed({type:'removed',...v});});
 async function reconcile(token,entries,options){
  if(closed)throw Error('External runtime closed');
  page=token;serial++;frames.clear();slots.clear();output.clear();
  for(const e of entries)slots.add(e.slot);
  const result=await router.reconcile(token,entries,options);
  return page===token?result:{stale:true};
 }
 // Existing device-host.sync remains the sole sender. Never update another
 // page with completed asynchronous raster work from an old token.
 async function compose(token,images){
  if(closed||token!==page||router.token!==token)return {stale:true};
  const generation=serial,snapshot=[...frames];
  const result=images.map(v=>({...v}));
  for(const [slot,frame] of snapshot){
   if(slot<0||slot>=13)continue; // encoder feedback uses the shared wide bitmap
   const index=result.findIndex(v=>v.index===slot);
   if(index<0)throw Error('Missing base key image '+slot);
   try{
    result[index]=await output.prepare(frame.hardware||frame,slot);
   }catch(error){
    // A single external image must never prevent the rest of the page reaching
    // the device. Keep this slot's pre-rendered base image and continue.
    const detail={slot,message:error?.message||String(error),name:error?.name||'Error'};
    log('external-compose-error',detail);
   }
   if(closed||token!==page||serial!==generation)return {stale:true};
  }
  if(closed||token!==page||serial!==generation)return {stale:true};
  return {token,images:result};
 }
 function input(event,token){
  const h=hardware(event);
  if(!h)return false;
  const handled=router.input(event,token);
  // Keep an assigned external control from falling through into a stale
  // built-in action while the plugin is starting or unavailable.
  return handled||slots.has(h.slot);
 }
 async function inspector(slot,instanceId){
  const m=router.active.get(slot);if(!m||router.token!==page||(instanceId&&m.context.actionid!==instanceId))throw Error('External action unavailable');
  const plugin=management.list().plugins.find(p=>p.uuid===m.plugin),action=plugin?.actions.find(a=>a.uuid===m.context.uuid);
  if(!plugin||!action)throw Error('External action unavailable');
  // One PI window per plugin action instance. Join concurrent opens of the
  // same mount; a later explicit reopen replaces the previous window as well
  // as its host-side HTTP/WebSocket handle.
  const key=JSON.stringify([plugin.format||'ulanzi',m.plugin,m.context.actionid]),token=page;
  const current=()=>!closed&&page===token&&router.token===token&&router.active.get(slot)===m;
  if(!current())throw Error('External action changed');
  const pending=inspectorOpening.get(key);
  if(pending){
   if(pending.mount===m&&pending.token===token)return pending.task;
   // A previous mount may still be loading. Never let it replace a newer PI.
   await pending.task.catch(()=>{});
   if(!current())throw Error('External action changed');
   return inspector(slot,instanceId);
  }
  const record={mount:m,token,task:null};
  const task=Promise.resolve().then(async()=>{
   if(!current())throw Error('External action changed');
   const previous=inspectors.get(key);
   if(previous&&!previous.isDestroyed())previous.destroy();
   if(inspectors.get(key)===previous)inspectors.delete(key);
   const win=plugin.format==='elgato'
    ?await elgatoManagement.openInspector({host:elgatoManagement.engine.host.lookup(m.plugin).host,instanceId:m.context.actionid,BrowserWindow,parent:parent(),show:showWindows,title:action.name})
    :await openInspectorWindow({host,uuid:m.plugin,context:m.context,BrowserWindow,parent:parent(),show:showWindows,controller:slot>=16?'Encoder':'Keypad',title:action.name});
   if(win.isDestroyed()||!current()){if(!win.isDestroyed())win.destroy();throw Error('External action changed');}
   inspectors.set(key,win);
   win.once('closed',()=>{if(inspectors.get(key)===win)inspectors.delete(key);});
   return true;
  });
  record.task=task.finally(()=>{if(inspectorOpening.get(key)===record)inspectorOpening.delete(key);});
  inspectorOpening.set(key,record);
  return record.task;
 }
 // Read the durable per-instance settings, including inactive or uninstalled plugins.
 function readSettings(entries){
  if(!Array.isArray(entries))throw Error('Invalid external settings request');
  return entries.map(e=>{
   if(typeof e?.pluginUUID!=='string'||!(e.format==='elgato'?/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/:/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+){3}$/).test(e.pluginUUID)||typeof e.actionUUID!=='string'||!e.actionUUID.startsWith(e.pluginUUID+'.')||!/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(e.actionUUID)||typeof e.instanceId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(e.instanceId))throw Error('Invalid external action identity');
   const format=e.format??'ulanzi';
   if(!['ulanzi','elgato'].includes(format)||format==='elgato'&&!elgatoManagement)throw Error('Invalid external plugin format');
   const store=format==='elgato'?elgatoManagement.engine.host.settings:host.settings;
   return store.getAction(e.pluginUUID,{uuid:e.actionUUID,actionid:e.instanceId},e.settings||{});
  });
 }
 function preview(slot,instanceId,gesture){
  const m=router.active.get(slot);if(!m||router.token!==page||m.context.actionid!==instanceId)throw Error('External action unavailable');
  if(slot>=16&&['left','right','hold-left','hold-right'].includes(gesture)){routeHost.input(m.plugin,m.context,'dialrotate',{rotateEvent:gesture});return true;}
  if(gesture!=='down')return false;
  routeHost.input(m.plugin,m.context,slot>=16?'dialdown':'keydown');if(slot<13)routeHost.input(m.plugin,m.context,'run');routeHost.input(m.plugin,m.context,slot>=16?'dialup':'keyup');return true;
 }
 return {
  list,install:folder=>management.install(folder),backups:()=>management.backups(),backup:uuid=>management.backup(uuid),restore:id=>management.restore(id),exportBackup:(id,exporter)=>management.exportBackup(id,exporter),
  trust:(uuid,trusted)=>trusted?management.setTrusted(uuid,true):router.stopOperation(uuid,()=>management.setTrusted(uuid,false)),remove:uuid=>router.stopOperation(uuid,()=>management.remove(uuid)),
  reconcile,compose,input,inspector,preview,readSettings,
  status:value=>router.status(value),displayed:token=>router.displayedPage(token),
  async close(){if(closed)return;closed=true;page=null;serial++;for(const win of inspectors.values())if(!win.isDestroyed())win.destroy();inspectors.clear();await router.close();mixed?.close();visuals.close();output.clear();raster.close();await Promise.all([host.close(),elgatoManagement?.engine.host.close()]);}
 };
}
module.exports={createExternalRuntime};
