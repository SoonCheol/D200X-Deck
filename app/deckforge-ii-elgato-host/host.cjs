'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto'),{spawn}=require('node:child_process'),{EventEmitter}=require('node:events');
const {SettingsStore}=require('../deckforge-ii-plugin-host/settings.cjs');
const {createInspector}=require('../deckforge-ii-plugin-host/inspector.cjs');
const {inspectorImagePayload}=require('./frames.cjs');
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
function inspectNodePackage(folder,options){
 const st=fs.lstatSync(folder);
 if(!st.isDirectory()||st.isSymbolicLink()||!path.basename(folder).endsWith('.sdPlugin'))throw Error('Expected original .sdPlugin directory');
 const root=fs.realpathSync(folder),bytes=fs.readFileSync(packageFile(root,'manifest.json'));
 const raw=(bytes.subarray(0,6).toString('ascii')==='ELGATO'?require('./protected-manifest.cjs').readProtectedManifest(bytes,options):bytes.toString('utf8')).replace(/^\uFEFF/,'');
 let manifest;try{manifest=JSON.parse(raw);}catch{throw Error('Manifest not readable JSON; invalid or unsupported package');}
 if(!object(manifest)||!uuid.test(manifest.UUID||'')||!Array.isArray(manifest.Actions)||!manifest.Actions.length)throw Error('Invalid manifest');
 if(![2,3].includes(manifest.SDKVersion))throw Error('Unsupported SDK manifest version');
 if(!Array.isArray(manifest.OS)||!manifest.OS.some(o=>o.Platform==='windows'))throw Error('Windows not listed');
 const relative=manifest.CodePathWin??manifest.CodePath;
 const native=typeof relative==='string'&&/\.exe$/i.test(relative)&&manifest.Nodejs===undefined;
 const runtime=native?'native':'node',version=native?null:String(manifest.Nodejs?.Version||'');
 if(!native&&(!['20','24'].includes(version)||typeof relative!=='string'||!/\.(?:js|cjs|mjs)$/i.test(relative)))throw Error('Expected original Windows executable or declared Node 20/24 entry');
 const entry=packageFile(root,relative),actions=new Map();
 for(const a of manifest.Actions){
  if(!object(a)||!uuid.test(a.UUID||'')||!a.UUID.startsWith(manifest.UUID+'.')||actions.has(a.UUID)||!Array.isArray(a.States)||!a.States.length)throw Error('Invalid or duplicate action');
  actions.set(a.UUID,a);
 }
 return {root,entry,manifest,actions,version,runtime};
}
// Independent official WebSocket contract. No renderer, USB, installer or legacy
// host dependency. The caller supplies virtual device metadata and explicit trust.
class ElgatoNodeHost extends EventEmitter{
 constructor({WebSocketServer,settingsFile=null,settingsStore=null,registrationInfo,node=process.execPath,nodeMajor=Number(process.versions.node.split('.')[0]),connectTimeout=15000}){
  super();if(!WebSocketServer||!object(registrationInfo)||!Array.isArray(registrationInfo.devices))throw Error('Registration info required');
  this.WSS=WebSocketServer;this.info=clone(registrationInfo);this.node=node;this.nodeMajor=nodeMajor;this.connectTimeout=connectTimeout;
  this.settings=settingsStore||new SettingsStore(settingsFile);this.current=null;
 }
 async start(folder,{trusted=false}={}){
  if(!trusted)throw Error('Explicit plugin trust required');
  if(this.current)throw Error('Host already started');
  const meta=inspectNodePackage(folder);
  if(meta.runtime==='node'&&Number(meta.version)!==this.nodeMajor)throw Error('Declared Node runtime not available');
  const p={...meta,registration:randomUUID(),contexts:new Map(),inspectors:new Map(),server:null,child:null,socket:null,stopping:false};this.current=p;
  try{
   p.server=new this.WSS({host:'127.0.0.1',port:0,verifyClient:info=>!info.origin||p.inspectors.has(info.origin)});
   await new Promise((ok,fail)=>{p.server.once('listening',ok);p.server.once('error',fail);});
   p.server.on('error',e=>this.emit('diagnostic',e.message));
   const info={...clone(this.info),plugin:{uuid:p.manifest.UUID,version:p.manifest.Version}};p.info=info;
   await new Promise((ok,fail)=>{
    let done=false;const finish=error=>{if(done)return;done=true;clearTimeout(timer);error?fail(error):ok();};
    const timer=setTimeout(()=>finish(Error('Plugin registration timeout')),this.connectTimeout);
    p.cancelStart=()=>finish(Error('Plugin start cancelled'));
    p.server.on('connection',(ws,req)=>{
     if(req.headers.origin){this.inspectorSocket(p,ws,req.headers.origin);return;}
     ws.on('error',e=>this.emit('diagnostic',e.message));
     ws.on('message',raw=>{
      let m;try{m=JSON.parse(String(raw));if(!object(m))throw Error('Invalid message');}catch{ws.close(4400,'Invalid JSON');return;}
      if(p.socket!==ws){
       if(p.stopping||p.socket||m.event!=='registerPlugin'||m.uuid!==p.registration){ws.close(4403,'Unexpected registration');return;}
       p.socket=ws;finish();return;
      }
      try{this.receive(p,m);}catch(e){this.emit('diagnostic',e.message);}
     });
     ws.on('close',()=>{if(p.socket===ws){p.socket=null;if(!p.stopping){this.emit('diagnostic','Plugin disconnected');void this.stop('unexpected');}}});
    });
    const args=['-port',String(p.server.address().port),'-pluginUUID',p.registration,'-registerEvent','registerPlugin','-info',JSON.stringify(info)];
    p.child=p.runtime==='native'
     ?spawn(p.entry,args,{cwd:p.root,stdio:['ignore','ignore','ignore'],windowsHide:true})
     :spawn(this.node,['--enable-source-maps','--no-global-search-paths',p.entry,...args],{cwd:p.root,stdio:['ignore','ignore','ignore'],windowsHide:true});
    p.child.once('error',e=>{finish(e);if(!p.stopping)void this.stop('unexpected');});
    p.child.once('exit',(code,signal)=>{finish(Error('Plugin exited: '+code+' '+signal));if(!p.stopping)void this.stop('unexpected');});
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
  for(const i of p.inspectors.values())if(i.c===c)this.closeInspector(p,i);
  this.event(p,c,'willDisappear');p.contexts.delete(id);return true;
 }
 input(id,event,extra={}){
  const p=this.active(),c=p.contexts.get(id);if(!c)throw Error('Unknown action context');
  const allowed=c.controller==='Keypad'?['keyDown','keyUp']:['dialDown','dialUp','dialRotate'];
  if(!allowed.includes(event))throw Error('Invalid controller event');
  if(event==='dialRotate'&&(!Number.isInteger(extra.ticks)||!extra.ticks||typeof extra.pressed!=='boolean'))throw Error('Invalid dial rotation');
  this.event(p,c,event,event==='dialRotate'?{ticks:extra.ticks,pressed:extra.pressed}:{});
 }
 // Official PI registration is independent of the plugin registration token.
 async openInspector(id){
  const p=this.active(),c=p.contexts.get(id);if(!c)throw Error('Unknown action context');
  const a=p.actions.get(c.uuid),relative=a.PropertyInspectorPath??p.manifest.PropertyInspectorPath;
  if(typeof relative!=='string'||!relative||!/\.html?$/i.test(relative))throw Error('No original HTML property inspector');
  packageFile(p.root,relative);
  for(const i of p.inspectors.values())if(i.c===c)this.closeInspector(p,i);
  const handle=await createInspector({root:p.root,relative,query:{}});
  if(this.current!==p||p.stopping||p.contexts.get(id)!==c){handle.close();throw Error('Action changed while opening inspector');}
  const i={c,handle,registration:randomUUID(),socket:null};p.inspectors.set(handle.origin,i);
  const info={...clone(p.info)},actionInfo={action:c.uuid,context:c.actionid,device:c.device,payload:this.payload(c,'willAppear')};
  return {url:handle.url,origin:handle.origin,port:p.server.address().port,uuid:i.registration,registrationEvent:'registerPropertyInspector',info,actionInfo,close:()=>this.closeInspector(p,i)};
 }
 closeInspector(p,i){
  if(p.inspectors.get(i.handle.origin)!==i)return;
  p.inspectors.delete(i.handle.origin);
  if(i.socket&&!p.stopping&&p.socket?.readyState===1)this.send(p,{event:'propertyInspectorDidDisappear',action:i.c.uuid,context:i.c.actionid,device:i.c.device});
  i.handle.close();i.socket=null;this.emit('inspectorClosed',i.registration);
 }
 inspectorSocket(p,ws,origin){
  const i=p.inspectors.get(origin);
  if(!i||p.stopping||i.socket){ws.close(4403,'Unknown inspector');return;}
  ws.on('error',e=>this.emit('diagnostic',e.message));
  ws.on('message',raw=>{
   let m;try{m=JSON.parse(String(raw));if(!object(m))throw Error('Invalid message');}catch{ws.close(4400,'Invalid JSON');return;}
   if(i.socket!==ws){
    if(p.inspectors.get(origin)!==i||i.socket||p.stopping||m.event!=='registerPropertyInspector'||m.uuid!==i.registration){ws.close(4403,'Unexpected inspector registration');return;}
    i.socket=ws;i.handle.socket=ws;
    this.send(p,{event:'propertyInspectorDidAppear',action:i.c.uuid,context:i.c.actionid,device:i.c.device});
    return;
   }
   try{this.receiveInspector(p,i,m);}catch(e){this.emit('diagnostic',e.message);}
  });
  ws.on('close',()=>{if(i.socket===ws)this.closeInspector(p,i);});
 }
 sendInspector(i,m){if(i.socket?.readyState===1)i.socket.send(JSON.stringify(m));}
 sendInspectorSettings(i,id){
  const c=i.c;this.sendInspector(i,{event:'didReceiveSettings',action:c.uuid,context:c.actionid,device:c.device,payload:this.payload(c,'didReceiveSettings'),...(typeof id==='string'?{id}:{})});
 }
 globalMessage(p,id){return {event:'didReceiveGlobalSettings',payload:{settings:this.settings.getGlobal(p.manifest.UUID)},...(typeof id==='string'?{id}:{})};}
 receiveInspector(p,i,m){
  const c=i.c;
  if(p.contexts.get(c.actionid)!==c||p.inspectors.get(i.handle.origin)!==i)throw Error('Inactive inspector context');
  if(['getGlobalSettings','setGlobalSettings'].includes(m.event)){
   if(m.context!==i.registration&&m.context!==p.registration)throw Error('Unknown inspector registration');
   if(m.event==='getGlobalSettings')this.sendInspector(i,this.globalMessage(p,m.id));
   else{
    this.settings.setGlobal(p.manifest.UUID,m.payload);this.send(p,this.globalMessage(p));
    for(const pi of p.inspectors.values())this.sendInspector(pi,this.globalMessage(p));
   }
   return;
  }
  // Official PI clients may send the registered PI UUID instead of the action context.
  // Both refer only to this authenticated socket's mounted action.
  if((m.context!==c.actionid&&m.context!==i.registration)||m.action!==c.uuid)throw Error('Inspector action context mismatch');
  if(m.event==='getSettings'){this.sendInspectorSettings(i,m.id);return;}
  if(m.event==='setSettings'){
   this.settings.setAction(p.manifest.UUID,c,m.payload);c.settings=clone(m.payload);
   this.event(p,c,'didReceiveSettings');this.sendInspectorSettings(i);
   this.emit('settings',{context:c.actionid,settings:clone(c.settings)});return;
  }
  if(m.event==='sendToPlugin'){this.send(p,{event:'sendToPlugin',action:c.uuid,context:c.actionid,payload:m.payload});return;}
  this.emit('diagnostic','Unsupported official inspector event '+String(m.event));
 }
 receive(p,m){
  if(m.event==='logMessage')return;
  // Diagnostic-only trace: record what the original plugin sends without logging
  // image bytes, settings values, credentials, or arbitrary PI payload contents.
  const describe=value=>{
   if(typeof value==='string')return {type:'string',length:value.length,prefix:value.slice(0,96),dataUri:/^data:/i.test(value)};
   if(Array.isArray(value))return {type:'array',length:value.length,items:value.slice(0,8).map(describe)};
   if(value&&typeof value==='object'){
    const out={type:'object',keys:Object.keys(value).slice(0,40)};
    for(const key of ['image','base64','path','url','src','icons','state','target','clear','layout'])if(Object.prototype.hasOwnProperty.call(value,key))out[key]=describe(value[key]);
    return out;
   }
   return {type:typeof value};
  };
  if(['setImage','setTitle','setState','setFeedback','setFeedbackLayout','sendToPropertyInspector'].includes(m.event)){
   const context=p.contexts.get(m.context);
   this.emit('diagnostic',JSON.stringify({kind:'elgato-payload-received',event:m.event,action:context?.uuid||m.action||null,context:m.context||null,controller:context?.controller||null,payload:describe(m.payload)}));
  }
  if(['getGlobalSettings','setGlobalSettings'].includes(m.event)){
   if(m.context!==p.registration)throw Error('Unknown plugin registration');
   if(m.event==='setGlobalSettings'){this.settings.setGlobal(p.manifest.UUID,m.payload);for(const i of p.inspectors.values())this.sendInspector(i,this.globalMessage(p));}
   else this.send(p,this.globalMessage(p,m.id));
   return;
  }
  const c=p.contexts.get(m.context);
  if(!c){this.emit('diagnostic','Unknown action context for '+String(m.event));return;}
  if(m.event==='getSettings'){this.event(p,c,'didReceiveSettings',{},m.id);return;}
  if(m.event==='setSettings'){this.settings.setAction(p.manifest.UUID,c,m.payload);c.settings=clone(m.payload);for(const i of p.inspectors.values())if(i.c===c)this.sendInspectorSettings(i);this.emit('settings',{context:c.actionid,settings:clone(c.settings)});return;}
  if(m.event==='sendToPropertyInspector'){const targets=[...p.inspectors.values()].filter(i=>i.c===c);if(targets.length){const payload=inspectorImagePayload(p.root,p.manifest.UUID,m.payload);for(const i of targets)this.sendInspector(i,{event:m.event,action:c.uuid,context:c.actionid,payload});}return;}
  if(m.event==='setState'){
   if(!Number.isInteger(m.payload?.state)||m.payload.state<0||m.payload.state>=c.states)throw Error('Invalid action state');
   c.state=m.payload.state;
  }
  if(['setTitle','setImage','setState','setFeedback','setFeedbackLayout','showAlert','showOk'].includes(m.event)){
   this.emit('visual',{context:c.actionid,event:m.event,payload:clone(m.payload||{})});return;
  }
  this.emit('diagnostic','Unsupported official event '+String(m.event));
 }
 async stop(reason='requested'){
  const p=this.current;if(!p)return;
  if(p.stopPromise)return p.stopPromise;
  p.stopping=true;p.cancelStart?.();
  p.stopPromise=(async()=>{
   try{
    for(const i of p.inspectors.values())this.closeInspector(p,i);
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
   }finally{p.contexts.clear();if(this.current===p){this.current=null;this.emit('stopped',p.manifest.UUID,reason);}}
  })();return p.stopPromise;
 }
}
module.exports={ElgatoNodeHost,inspectNodePackage};
