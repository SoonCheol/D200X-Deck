'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto'),{spawn}=require('node:child_process'),{EventEmitter}=require('node:events');
const {SettingsStore}=require('../deckforge-ii-plugin-host/settings.cjs');
const uuid=/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const clone=v=>JSON.parse(JSON.stringify(v));
function packageFile(root,relative){
 if(typeof relative!=='string'||!relative||relative.includes('\\')||relative.split('/').some(p=>!p||p==='.'||p==='..'||/[:\x00-\x1f]/.test(p))||path.isAbsolute(relative))throw Error('Invalid package path');
 let file=root;
 for(const part of relative.split('/')){
  file=path.join(file,part);
  if(fs.lstatSync(file).isSymbolicLink())throw Error('Package links unsupported');
 }
 if(!fs.statSync(file).isFile())throw Error('Missing package file');
 const real=fs.realpathSync(file),rel=path.relative(root,real);
 if(path.isAbsolute(rel)||rel.startsWith('..'+path.sep)||rel==='..')throw Error('Package path escapes root');
 return real;
}
function inspectNodePackage(folder){
 const st=fs.lstatSync(folder);
 if(!st.isDirectory()||st.isSymbolicLink()||!path.basename(folder).endsWith('.sdPlugin'))throw Error('Expected original .sdPlugin directory');
 const root=fs.realpathSync(folder),raw=fs.readFileSync(packageFile(root,'manifest.json'),'utf8').replace(/^\uFEFF/,'');
 let manifest;try{manifest=JSON.parse(raw);}catch{throw Error('Manifest not readable JSON; protected or invalid packages are unsupported');}
 if(!object(manifest)||!uuid.test(manifest.UUID||'')||!Array.isArray(manifest.Actions)||!manifest.Actions.length)throw Error('Invalid manifest');
 if(![2,3].includes(manifest.SDKVersion))throw Error('Unsupported SDK manifest version');
 if(!Array.isArray(manifest.OS)||!manifest.OS.some(o=>o.Platform==='windows'))throw Error('Windows not listed');
 const version=String(manifest.Nodejs?.Version||'');
 if(!['20','24'].includes(version))throw Error('Declared Node 20 or 24 required for this phase');
 const relative=manifest.CodePathWin??manifest.CodePath;
 if(typeof relative!=='string'||!/\.(?:js|cjs|mjs)$/i.test(relative))throw Error('Only original Node entry supported in this phase');
 const entry=packageFile(root,relative),actions=new Map();
 for(const a of manifest.Actions){
  if(!object(a)||!uuid.test(a.UUID||'')||!a.UUID.startsWith(manifest.UUID+'.')||actions.has(a.UUID)||!Array.isArray(a.States)||!a.States.length)throw Error('Invalid or duplicate action');
  actions.set(a.UUID,a);
 }
 return {root,entry,manifest,actions,version};
}
// Independent official WebSocket contract. No renderer, USB, installer or legacy
// host dependency. The caller supplies virtual device metadata and explicit trust.
class ElgatoNodeHost extends EventEmitter{
 constructor({WebSocketServer,settingsFile=null,registrationInfo,node=process.execPath,nodeMajor=Number(process.versions.node.split('.')[0]),connectTimeout=15000}){
  super();if(!WebSocketServer||!object(registrationInfo)||!Array.isArray(registrationInfo.devices))throw Error('Registration info required');
  this.WSS=WebSocketServer;this.info=clone(registrationInfo);this.node=node;this.nodeMajor=nodeMajor;this.connectTimeout=connectTimeout;
  this.settings=new SettingsStore(settingsFile);this.current=null;
 }
 async start(folder,{trusted=false}={}){
  if(!trusted)throw Error('Explicit plugin trust required');
  if(this.current)throw Error('Host already started');
  const meta=inspectNodePackage(folder);
  if(Number(meta.version)!==this.nodeMajor)throw Error('Declared Node runtime not available');
  const p={...meta,registration:randomUUID(),contexts:new Map(),server:null,child:null,socket:null,stopping:false};this.current=p;
  try{
   p.server=new this.WSS({host:'127.0.0.1',port:0,verifyClient:info=>!info.origin});
   await new Promise((ok,fail)=>{p.server.once('listening',ok);p.server.once('error',fail);});
   p.server.on('error',e=>this.emit('diagnostic',e.message));
   const info={...clone(this.info),plugin:{uuid:p.manifest.UUID,version:p.manifest.Version}};
   await new Promise((ok,fail)=>{
    let done=false;const finish=error=>{if(done)return;done=true;clearTimeout(timer);error?fail(error):ok();};
    const timer=setTimeout(()=>finish(Error('Plugin registration timeout')),this.connectTimeout);
    p.cancelStart=()=>finish(Error('Plugin start cancelled'));
    p.server.on('connection',ws=>{
     ws.on('error',e=>this.emit('diagnostic',e.message));
     ws.on('message',raw=>{
      let m;try{m=JSON.parse(String(raw));if(!object(m))throw Error('Invalid message');}catch{ws.close(4400,'Invalid JSON');return;}
      if(p.socket!==ws){
       if(p.stopping||p.socket||m.event!=='registerPlugin'||m.uuid!==p.registration){ws.close(4403,'Unexpected registration');return;}
       p.socket=ws;finish();return;
      }
      try{this.receive(p,m);}catch(e){this.emit('diagnostic',e.message);}
     });
     ws.on('close',()=>{if(p.socket===ws){p.socket=null;if(!p.stopping){this.emit('diagnostic','Plugin disconnected');void this.stop();}}});
    });
    p.child=spawn(this.node,['--enable-source-maps','--no-global-search-paths',p.entry,'-port',String(p.server.address().port),'-pluginUUID',p.registration,'-registerEvent','registerPlugin','-info',JSON.stringify(info)],{cwd:p.root,stdio:['ignore','ignore','ignore'],windowsHide:true});
    p.child.once('error',e=>{finish(e);if(!p.stopping)void this.stop();});
    p.child.once('exit',(code,signal)=>{finish(Error('Plugin exited: '+code+' '+signal));if(!p.stopping)void this.stop();});
   });
   p.cancelStart=null;
   if(p.stopping)throw Error('Plugin start cancelled');
   return {uuid:p.manifest.UUID,pid:p.child.pid};
  }catch(e){if(this.current===p)await this.stop();throw e;}
 }
 active(){
  const p=this.current;if(!p||p.stopping||p.socket?.readyState!==1)throw Error('Plugin not connected');return p;
 }
 send(p,m){if(p.socket?.readyState!==1)throw Error('Plugin not connected');p.socket.send(JSON.stringify(m));}
 payload(c,event,extra={}){
  const base={controller:c.controller,coordinates:clone(c.coordinates),settings:clone(c.settings),resources:{}};
  if(['dialDown','dialUp','dialRotate'].includes(event))return {...base,...extra};
  return {...base,isInMultiAction:false,...(c.states>1?{state:c.state}:{}),...extra};
 }
 event(p,c,event,extra={},id){
  this.send(p,{event,action:c.uuid,context:c.actionid,device:c.device,payload:this.payload(c,event,extra),...(typeof id==='string'?{id}:{})});
 }
 mount({actionUUID,instanceId,device,controller='Keypad',coordinates,settings={}}){
  const p=this.active(),a=p.actions.get(actionUUID);
  if(!a||typeof instanceId!=='string'||!instanceId||p.contexts.has(instanceId)||!this.info.devices.some(d=>d.id===device)||!['Keypad','Encoder'].includes(controller)||!(a.Controllers||['Keypad']).includes(controller)||!object(coordinates)||![coordinates.column,coordinates.row].every(n=>Number.isInteger(n)&&n>=0))throw Error('Invalid action context');
  const c={uuid:actionUUID,actionid:instanceId,device,controller,coordinates:clone(coordinates),states:a.States.length,state:0,settings:this.settings.getAction(p.manifest.UUID,{uuid:actionUUID,actionid:instanceId},settings)};
  p.contexts.set(instanceId,c);this.event(p,c,'willAppear');return instanceId;
 }
 unmount(id){
  const p=this.active(),c=p.contexts.get(id);if(!c)return false;
  this.event(p,c,'willDisappear');p.contexts.delete(id);return true;
 }
 input(id,event,extra={}){
  const p=this.active(),c=p.contexts.get(id);if(!c)throw Error('Unknown action context');
  const allowed=c.controller==='Keypad'?['keyDown','keyUp']:['dialDown','dialUp','dialRotate'];
  if(!allowed.includes(event))throw Error('Invalid controller event');
  if(event==='dialRotate'&&(!Number.isInteger(extra.ticks)||!extra.ticks||typeof extra.pressed!=='boolean'))throw Error('Invalid dial rotation');
  this.event(p,c,event,event==='dialRotate'?{ticks:extra.ticks,pressed:extra.pressed}:{});
 }
 receive(p,m){
  if(m.event==='logMessage')return;
  if(['getGlobalSettings','setGlobalSettings'].includes(m.event)){
   if(m.context!==p.registration)throw Error('Unknown plugin registration');
   if(m.event==='setGlobalSettings')this.settings.setGlobal(p.manifest.UUID,m.payload);
   else this.send(p,{event:'didReceiveGlobalSettings',payload:{settings:this.settings.getGlobal(p.manifest.UUID)},...(typeof m.id==='string'?{id:m.id}:{})});
   return;
  }
  const c=p.contexts.get(m.context);
  if(!c){this.emit('diagnostic','Unknown action context for '+String(m.event));return;}
  if(m.event==='getSettings'){this.event(p,c,'didReceiveSettings',{},m.id);return;}
  if(m.event==='setSettings'){this.settings.setAction(p.manifest.UUID,c,m.payload);c.settings=clone(m.payload);this.emit('settings',{context:c.actionid,settings:clone(c.settings)});return;}
  if(m.event==='setState'){
   if(!Number.isInteger(m.payload?.state)||m.payload.state<0||m.payload.state>=c.states)throw Error('Invalid action state');
   c.state=m.payload.state;
  }
  if(['setTitle','setImage','setState','setFeedback','setFeedbackLayout','showAlert','showOk'].includes(m.event)){
   this.emit('visual',{context:c.actionid,event:m.event,payload:clone(m.payload||{})});return;
  }
  this.emit('diagnostic','Unsupported official event '+String(m.event));
 }
 async stop(){
  const p=this.current;if(!p)return;
  if(p.stopPromise)return p.stopPromise;
  p.stopping=true;p.cancelStart?.();
  p.stopPromise=(async()=>{
   try{
    for(const ws of p.server?.clients||[])ws.terminate();
    if(p.child?.pid&&p.child.exitCode===null&&p.child.signalCode===null){
     const child=p.child;
     await new Promise(resolve=>{
      const timer=setTimeout(()=>{child.kill('SIGKILL');resolve();},3000);
      child.once('exit',()=>{clearTimeout(timer);resolve();});
      try{child.kill();}catch{clearTimeout(timer);resolve();}
     });
    }
    if(p.server)await new Promise(resolve=>p.server.close(()=>resolve()));
   }finally{p.contexts.clear();if(this.current===p)this.current=null;}
  })();return p.stopPromise;
 }
}
module.exports={ElgatoNodeHost,inspectNodePackage};
