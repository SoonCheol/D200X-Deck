'use strict';
const {EventEmitter}=require('node:events');
const {actionMatches}=require('./registry.cjs');
const contextId=c=>JSON.stringify([c.uuid,c.key,c.actionid]);
function hardware(event){
 const index=Number(event?.index);
 if(!Number.isInteger(index))return null;
 if(index>=17&&index<=19){
  const gesture=({0:'up',1:'down',2:'left',3:'right',4:'hold-left',5:'hold-right'})[Number(event.state)];
  return gesture?{slot:index-1,gesture,controller:'Encoder'}:null;
 }
 if(Number(event?.kind)!==1)return null;
 const slot=index>=0&&index<13?index:index===15?14:index===16?15:null;
 if(slot===null||typeof event.pressed!=='boolean')return null;
 return {slot,gesture:event.pressed?'down':'up',controller:'Keypad'};
}
const controllerFor=slot=>slot>=16?'Encoder':'Keypad';
function keyFor(slot){return slot<13?(slot%5)+'_'+Math.floor(slot/5):slot>=16?'encoder_'+(slot-16):'side_'+(slot-14);}
class PageRouter extends EventEmitter{
 constructor({host,registry,visuals,autoRecover=false,recoveryDelayMs=750}){
  super();this.host=host;this.registry=registry;this.visuals=visuals;
  this.mounted=new Map();this.active=new Map();this.held=new Map();this.blocked=new Set();
  this.token=null;this.displayed=null;this.revision=0;this.paused=false;this.online=false;this.closed=false;this.tail=Promise.resolve();
  this.autoRecover=autoRecover;this.recoveryDelayMs=recoveryDelayMs;this.recoveries=new Map();this.recoveryHistory=new Map();
  this.frameListener=f=>{const m=this.mounted.get(contextId(f.context));if(m&&m.plugin===f.plugin&&this.active.get(m.slot)===m&&this.token!==null)this.emit('frame',{token:this.token,slot:m.slot,frame:f});};
  this.stopListener=(uuid,reason)=>{
   const targets=[];
   for(const [id,m] of this.mounted)if(m.plugin===uuid){this.mounted.delete(id);if(this.active.get(m.slot)===m){targets.push(m);this.active.delete(m.slot);if(this.held.has(m.slot))this.blocked.add(m.slot);this.held.delete(m.slot);this.emit('removed',{token:this.token,slot:m.slot});}}
   if(reason==='unexpected'&&this.autoRecover&&this.token!==null&&targets.length&&!this.closed&&!this.recoveries.has(uuid))this._queueRecovery(uuid,targets);
   else if(reason!=='unexpected')this.cancelRecovery(uuid);
  };
  visuals.on('frame',this.frameListener);host.on('plugin-stopped',this.stopListener);
 }
 cancelRecovery(uuid){
  for(const [id,t] of this.recoveries)if(uuid===undefined||uuid===id){clearTimeout(t.timer);this.recoveries.delete(id);}
 }
 // Management and recovery share the existing serialization boundary. A
 // pending launch must finish before intentional stop/revoke/delete.
 stopOperation(uuid,operation){
  this.cancelRecovery(uuid);
  const task=this.tail.then(()=>{this.cancelRecovery(uuid);return operation();});
  this.tail=task.catch(()=>{});return task;
 }
 _queueRecovery(uuid,targets){
  const ticket={revision:this.revision,token:this.token,targets,timer:null};
  this.recoveries.set(uuid,ticket);
  ticket.timer=setTimeout(()=>{
   const task=this.tail.then(()=>this._recover(uuid,ticket));
   this.tail=task.catch(error=>{this.cancelRecovery(uuid);this.emit('recovery',{uuid,status:'failed',message:String(error.message||error)});});
  },this.recoveryDelayMs);
 }
 async _recover(uuid,ticket){
  const current=()=>!this.closed&&this.recoveries.get(uuid)===ticket&&this.revision===ticket.revision&&this.token===ticket.token;
  if(!current())return;
  const eligible=()=>this.registry.list().plugins.some(p=>p.uuid===uuid&&p.trusted&&p.supported);
  if(!eligible()){this.cancelRecovery(uuid);return;}
  // Two automatic starts in a rolling minute. Explicit page reconciliation
  // remains available; a failing plugin cannot monopolize the shared host.
  const now=Date.now(),history=(this.recoveryHistory.get(uuid)||[]).filter(t=>now-t<60000);
  if(history.length>=2){this.cancelRecovery(uuid);this.emit('recovery',{uuid,status:'exhausted'});return;}
  history.push(now);this.recoveryHistory.set(uuid,history);
  try{
   if(!this.host.plugins.has(uuid))await this.registry.start(uuid);
  }catch(error){
   if(current()){this.cancelRecovery(uuid);this.emit('recovery',{uuid,status:'failed',message:String(error.message||error)});if(eligible())this._queueRecovery(uuid,ticket.targets);}
   return;
  }
  if(!current())return;
  if(!eligible()){this.cancelRecovery(uuid);return;}
  const errors=[];
  for(const m of ticket.targets){
   if(!current())return;
   if(this.active.has(m.slot))continue;
   const id=contextId(m.context);
   if(this.mounted.has(id))continue;
   this.mounted.set(id,m);
   try{this.host.mount(uuid,m.context,m.settings);this.active.set(m.slot,m);}
   catch(error){this.mounted.delete(id);errors.push({slot:m.slot,message:String(error.message||error)});continue;}
   const frame=this.visuals.get(m.context);if(frame)this.emit('frame',{token:this.token,slot:m.slot,frame});
  }
  if(current()){this.cancelRecovery(uuid);this.emit('recovery',{uuid,status:errors.length?'partial':'restored',errors});}
 }
 _cancelInput(){for(const slot of this.held.keys())this.blocked.add(slot);this.held.clear();}
 status({connected,paused=false,inputSuspended=false}){
  if(!connected||paused||inputSuspended)this._cancelInput();
  // Transport drops complete suppressed press/release pairs across restore.
  if(!connected||inputSuspended){this.displayed=null;this.blocked.clear();}
  this.online=connected===true;this.paused=paused===true||inputSuspended===true;
 }
 displayedPage(token){if(token===this.token)this.displayed=token;}
 reconcile(token,entries,{deleted=[]}={}){
  if(this.closed)return Promise.reject(Error('Router closed'));
  if(typeof token!=='string'||!token||!Array.isArray(entries)||!Array.isArray(deleted))return Promise.reject(Error('Invalid page descriptor'));
  const list=entries.map(e=>{
   if(!Number.isInteger(e?.slot)||!(e.slot>=0&&e.slot<13||e.slot>=14&&e.slot<=18)||typeof e.pluginUUID!=='string'||typeof e.actionUUID!=='string'||typeof e.instanceId!=='string'||!e.instanceId||e.instanceId.includes('___'))throw Error('Invalid plugin assignment');
   if(e.format!==undefined&&!['ulanzi','elgato'].includes(e.format))throw Error('Invalid plugin format');
   return {slot:e.slot,plugin:e.pluginUUID,format:e.format,context:{uuid:e.actionUUID,key:keyFor(e.slot),actionid:e.instanceId},settings:structuredClone(e.settings||{})};
  });
  const slots=new Set(),ids=new Set();
  for(const m of list){if(slots.has(m.slot)||ids.has(m.context.actionid))return Promise.reject(Error('Duplicate plugin assignment'));slots.add(m.slot);ids.add(m.context.actionid);}
  this.cancelRecovery();
  const revision=++this.revision;
  // Block input immediately during reconciliation. A superseded async start cannot activate an old page.
  this._cancelInput();this.token=null;this.displayed=null;
  const task=this.tail.then(async()=>{
   if(this.closed||revision!==this.revision)return {stale:true};
   const next=new Map(),errors=[];
   for(const m of list){
    if(this.closed||revision!==this.revision)return {stale:true};
    try{
     const installed=this.registry.scan().found.find(p=>p.uuid===m.plugin);
     if(m.format&&m.format!==(installed?.format||'ulanzi'))throw Error('Plugin format mismatch');
     if(installed?.format==='elgato'&&m.slot>=13&&m.slot<16)throw Error('Stream Deck side keys not yet integrated');
     const action=installed?.actions.get(m.context.uuid);
     if(!action||!actionMatches(action,{device:'D200X',controller:controllerFor(m.slot)}))throw Error('Action unavailable for controller');
     if(!this.host.plugins.has(m.plugin))await this.registry.start(m.plugin);
     if(this.closed||revision!==this.revision)return {stale:true};
     const id=contextId(m.context);
     let old=this.mounted.get(id);
     if(old&&old.plugin!==m.plugin)throw Error('Context owner mismatch');
     // Moving an instance to another physical slot retires its old context; settings remain keyed by stable ID.
     for(const [priorId,prior] of this.mounted)if(prior.context.actionid===m.context.actionid&&priorId!==id){
      this.host.clear(prior.plugin,prior.context);this.mounted.delete(priorId);
     }
     if(!old){old=m;this.mounted.set(id,old);try{this.host.mount(m.plugin,m.context,m.settings);}catch(e){this.mounted.delete(id);throw e;}}
     else this.host.active(old.plugin,old.context,true);
     next.set(m.slot,old);
    }catch(e){errors.push({slot:m.slot,message:String(e.message||e)});}
   }
   for(const [id,m] of this.mounted){
    if(deleted.includes(m.context.actionid)&&!ids.has(m.context.actionid)){
     this.host.clear(m.plugin,m.context);this.mounted.delete(id);
     this.host.settings.forgetAction(m.plugin,m.context);
    }else if(next.get(m.slot)!==m){this.host.active(m.plugin,m.context,false);}
   }
   if(this.closed||revision!==this.revision)return {stale:true};
   for(const [slot,m] of next)if(this.mounted.get(contextId(m.context))!==m)next.delete(slot);
   this.active=next;this.token=token;
   for(const [slot,m] of next){const frame=this.visuals.get(m.context);if(frame)this.emit('frame',{token,slot,frame});}
   return {token,slots:[...next.keys()],errors};
  });
  this.tail=task.catch(()=>{});return task;
 }
 input(event,token){
  const h=hardware(event);if(!h)return false;
  const m=this.active.get(h.slot);
  // Consume releases from a previous page or paused press without executing the new assignment.
  if(h.gesture==='up'&&this.blocked.has(h.slot)){this.blocked.delete(h.slot);return !!m;}
  if(!m)return false;
  if(!this.online||this.paused||!token||token!==this.token||token!==this.displayed)return true;
  if(h.gesture==='down'){
   if(this.blocked.has(h.slot)||this.held.has(h.slot))return true;
   this.held.set(h.slot,m);
   this.host.input(m.plugin,m.context,h.controller==='Encoder'?'dialdown':'keydown');
   if(h.controller==='Keypad')this.host.input(m.plugin,m.context,'run');
  }else if(h.gesture==='up'){
   if(this.held.get(h.slot)!==m)return true;
   this.held.delete(h.slot);this.host.input(m.plugin,m.context,h.controller==='Encoder'?'dialup':'keyup');
  }else{
   // Held rotations are physical events in their own right. Do not synthesize a missing dialdown.
   if(!this.blocked.has(h.slot))this.host.input(m.plugin,m.context,'dialrotate',{rotateEvent:h.gesture});
  }
  return true;
 }
 async close(){
  this.closed=true;this.cancelRecovery();this.revision++;this._cancelInput();this.token=null;this.displayed=null;await this.tail;
  this.visuals.off('frame',this.frameListener);this.host.off('plugin-stopped',this.stopListener);
  this.active.clear();this.mounted.clear();
 }
}
module.exports={PageRouter,hardware,keyFor};
