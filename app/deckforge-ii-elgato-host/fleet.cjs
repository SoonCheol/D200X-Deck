'use strict';
const {EventEmitter}=require('node:events');
const {SettingsStore}=require('../deckforge-ii-plugin-host/settings.cjs');
const {ElgatoNodeHost,inspectNodePackage}=require('./host.cjs');
const {ElgatoFrames}=require('./frames.cjs');
const key=c=>JSON.stringify([c.uuid,c.key,c.actionid]);
// Reuse the editor's internal page-router contract, not the Ulanzi wire protocol.
class ElgatoFleet extends EventEmitter{
 constructor({WebSocketServer,settingsFile,registrationInfo,node,nodeMajor,connectTimeout,resolveNode}){
  super();this.options={WebSocketServer,registrationInfo,node,nodeMajor,connectTimeout};this.resolveNode=resolveNode;
  this.settings=new SettingsStore(settingsFile);this.plugins=new Map();this.starting=new Map();this.contexts=new Map();this.closed=false;
  this.visuals=new EventEmitter();
  this.visuals.get=c=>{const m=this.contexts.get(key(c));return m?.visible?this.snapshot(m):null;};
 }
 async start(folder,{trusted=false}={}){
  if(this.closed)throw Error('Fleet closed');
  if(!trusted)throw Error('Explicit plugin trust required');
  const meta=inspectNodePackage(folder),id=meta.manifest.UUID;
  if(this.plugins.has(id))return {uuid:id,pid:this.plugins.get(id).host.current.child.pid};
  if(this.starting.has(id))return this.starting.get(id);
  const runtime=meta.runtime==='node'&&this.resolveNode?this.resolveNode(meta.version):{};
  const host=new ElgatoNodeHost({...this.options,...runtime,settingsStore:this.settings}),record={host,meta};
  host.on('diagnostic',message=>this.emit('diagnostic',{plugin:id,message}));
  host.on('stopped',(_uuid,reason)=>{
   if(this.plugins.get(id)!==record)return;
   this.plugins.delete(id);
   for(const [k,m] of this.contexts)if(m.plugin===id)this.contexts.delete(k);
   this.emit('plugin-stopped',id,reason);
  });
  host.on('visual',v=>{
   const m=[...this.contexts.values()].find(m=>m.plugin===id&&m.context.actionid===v.context&&m.visible);
   if(!m)return;
   try{if(m.frames.apply(v.event,v.payload))this.publish(m);else this.emit('diagnostic',{plugin:id,message:'Unmapped visual '+v.event});}
   catch(e){this.emit('diagnostic',{plugin:id,message:e.message});}
  });
  const start=(async()=>{
   try{
    const result=await host.start(folder,{trusted:true});
    if(this.closed||!host.current){await host.stop();throw Error('Fleet closed or plugin stopped');}
    this.plugins.set(id,record);return result;
   }finally{this.starting.delete(id);}
  })();
  this.starting.set(id,start);return start;
 }
 lookup(plugin){const p=this.plugins.get(plugin);if(!p)throw Error('Plugin unavailable');return p;}
 snapshot(m){return {plugin:m.plugin,context:{...m.context},...m.frames.snapshot()};}
 publish(m){if(m.visible)this.visuals.emit('frame',this.snapshot(m));}
 mount(plugin,context,settings={}){
  const p=this.lookup(plugin),k=key(context),action=p.meta.actions.get(context.uuid);
  const dial=/^encoder_([0-2])$/.exec(context.key),controller=dial?'Encoder':'Keypad';
  if(!action||!dial&&!/^([0-4])_([0-2])$/.test(context.key)||!(action.Controllers||['Keypad']).includes(controller))throw Error('Unsupported physical control');
  if(this.contexts.has(k)||[...this.contexts.values()].some(m=>m.context.actionid===context.actionid))throw Error('Duplicate action context');
  const [column,row]=dial?[Number(dial[1]),0]:context.key.split('_').map(Number),device=this.options.registrationInfo.devices[0]?.id;
  const m={plugin,context:{...context},settings,coordinates:{column,row},device,controller,frames:new ElgatoFrames(p.meta.root,action,'',controller,message=>this.emit('diagnostic',{plugin,message})),visible:true};
  this.contexts.set(k,m);
  try{p.host.mount({actionUUID:context.uuid,instanceId:context.actionid,device,controller:m.controller,coordinates:m.coordinates,settings});}
  catch(e){this.contexts.delete(k);throw e;}
  this.publish(m);
 }
 active(plugin,context,on){
  const m=this.contexts.get(key(context));if(!m||m.plugin!==plugin)throw Error('Unknown context');
  if(m.visible===on)return;
  const p=this.lookup(plugin);
  if(on){
   p.host.mount({actionUUID:context.uuid,instanceId:context.actionid,device:m.device,controller:m.controller,coordinates:m.coordinates,settings:m.settings});
   m.visible=true;this.publish(m);
  }else{m.visible=false;p.host.unmount(context.actionid);}
 }
 clear(plugin,context){
  const m=this.contexts.get(key(context));if(!m||m.plugin!==plugin)return;
  if(m.visible)this.lookup(plugin).host.unmount(context.actionid);
  this.contexts.delete(key(context));
 }
 input(plugin,context,event,extra={}){
  const m=this.contexts.get(key(context));if(!m?.visible||m.plugin!==plugin)return false;
  if(event==='run')return true; // Ulanzi-only event: do not send it to Elgato.
  const type={keydown:'keyDown',keyup:'keyUp',dialdown:'dialDown',dialup:'dialUp',dialrotate:'dialRotate'}[event];
  if(!type)return false;
  if(m.controller==='Encoder'?!type.startsWith('dial'):!type.startsWith('key'))return false;
  let payload={};
  if(type==='dialRotate'){
   const rotation=extra.rotateEvent;
   if(!['left','right','hold-left','hold-right'].includes(rotation))return false;
   payload={ticks:rotation.endsWith('left')?-1:1,pressed:rotation.startsWith('hold-')};
  }
  this.lookup(plugin).host.input(context.actionid,type,payload);return true;
 }
 async stop(plugin){
  const starting=this.starting.get(plugin);if(starting)try{await starting;}catch{}
  const p=this.plugins.get(plugin);if(p)await p.host.stop();
 }
 async close(){
  this.closed=true;await Promise.allSettled([...this.starting.values()]);await Promise.all([...this.plugins.keys()].map(id=>this.stop(id)));this.contexts.clear();this.visuals.removeAllListeners();
 }
}
module.exports={ElgatoFleet};
