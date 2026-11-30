'use strict';
const fs=require('node:fs'),path=require('node:path');
const {EventEmitter}=require('node:events');
const {spawn}=require('node:child_process');
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const contextKey=c=>JSON.stringify([c.uuid,c.key,c.actionid]);
const idParts=/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/;
function inside(root,file){
 const rel=path.relative(root,file);return rel!==''&&rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel);
}
function localFile(root,relative){
 if(typeof relative!=='string'||!relative||path.isAbsolute(relative))throw Error('Invalid plugin relative path');
 const resolved=path.resolve(root,relative);
 if(!inside(root,resolved))throw Error('Plugin path escapes root');
 const file=fs.realpathSync(resolved);
 if(!inside(root,file)||!fs.statSync(file).isFile())throw Error('Invalid plugin file');
 return file;
}
function inspectPlugin(folder){
 const root=fs.realpathSync(folder);
 if(!fs.statSync(root).isDirectory()||!path.basename(root).endsWith('.ulanziPlugin'))throw Error('Expected .ulanziPlugin directory');
 const manifest=JSON.parse(fs.readFileSync(localFile(root,'manifest.json'),'utf8').replace(/^\uFEFF/,''));
 const uuid=manifest.UUID;
 if(typeof uuid!=='string'||!idParts.test(uuid)||uuid.split('.').length!==4)throw Error('Invalid main UUID');
 if(!Array.isArray(manifest.Actions))throw Error('Missing actions');
 const actions=new Map();
 for(const a of manifest.Actions){
  if(typeof a?.UUID!=='string'||!idParts.test(a.UUID)||!a.UUID.startsWith(uuid+'.')||actions.has(a.UUID))throw Error('Invalid or duplicate action UUID');
  actions.set(a.UUID,a);
 }
 const supported=(manifest.Type===undefined||manifest.Type==='JavaScript')&&typeof manifest.CodePath==='string'&&/\.(?:js|cjs|mjs)$/i.test(manifest.CodePath);
 return {root,uuid,manifest,actions,supported,entry:supported?localFile(root,manifest.CodePath):null};
}
function identity(c){
 if(!c||['uuid','key','actionid'].some(k=>typeof c[k]!=='string'||!c[k]||c[k].includes('___')))throw Error('Invalid action context');
 return {uuid:c.uuid,key:c.key,actionid:c.actionid};
}
const inputEvents=new Set(['run','keydown','keyup','dialdown','dialup','dialrotate']);
const directions=new Set(['left','right','hold-left','hold-right']);
const visualEvents=new Set(['setState','setImage','setTitle','setFeedbackLayout','setFeedback','showAlert']);
class UlanziHost extends EventEmitter{
 constructor({WebSocketServer,node=process.execPath,language='en',connectTimeout=10000}={}){
  super();if(!WebSocketServer)throw Error('WebSocketServer required');
  this.WSS=WebSocketServer;this.node=node;this.language=language;this.connectTimeout=connectTimeout;
  this.plugins=new Map();this.closed=false;
 }
 inspect(folder){return inspectPlugin(folder);}
 _report(plugin,message){this.emit('diagnostic',{plugin:plugin.uuid,message});}
 _send(p,m){if(!p.socket||p.socket.readyState!==1)throw Error('Plugin not connected');p.socket.send(JSON.stringify(m));}
 async start(folder,{trusted=false}={}){
  if(this.closed)throw Error('Host closed');
  if(!trusted)throw Error('Explicit plugin trust required');
  const meta=inspectPlugin(folder);if(!meta.supported)throw Error('Unsupported entry type in Node host phase');
  if(this.plugins.has(meta.uuid))throw Error('Plugin already started');
  const p={...meta,contexts:new Map(),socket:null,child:null,server:null,stopping:false,stopPromise:null};
  this.plugins.set(p.uuid,p);
  try{
   p.server=new this.WSS({host:'127.0.0.1',port:0,verifyClient:info=>!info.origin});
   await new Promise((ok,fail)=>{p.server.once('listening',ok);p.server.once('error',fail);});
   p.server.on('error',e=>this._report(p,e.message));
   if(p.stopping||this.closed)throw Error('Start cancelled');
   await new Promise((ok,fail)=>{
    let settled=false;
    const finish=e=>{if(settled)return;settled=true;clearTimeout(timer);p.cancelStart=null;e?fail(e):ok();};
    const timer=setTimeout(()=>finish(Error('Plugin registration timeout')),this.connectTimeout);
    p.cancelStart=()=>finish(Error('Start cancelled'));
    p.server.on('connection',ws=>{
     ws.on('error',e=>this._report(p,e.message));
     if(p.stopping||p.socket){ws.close(4409,'Unavailable');return;}
     ws.on('message',raw=>{
      let m;try{m=JSON.parse(String(raw));}catch{ws.close(4400,'Invalid JSON');return;}
      if(!m||typeof m!=='object'||Array.isArray(m)){ws.close(4400,'Invalid message');return;}
      if(p.socket!==ws){
       if(p.socket||m.cmd!=='connected'||m.uuid!==p.uuid||m.actionid){ws.close(4403,'Unexpected registration');return;}
       p.socket=ws;finish();this.emit('connected',p.uuid);return;
      }
      if(m.code!==undefined)return; // SDK acknowledgements are not plugin commands.
      try{this._receive(p,m);}catch(e){this._report(p,e.message);}
     });
     ws.on('close',()=>{if(p.socket===ws){p.socket=null;if(!p.stopping){this._report(p,'Plugin disconnected');void this.stop(p.uuid);}}});
    });
    try{
     const env={...process.env};
     if(process.versions.electron&&this.node===process.execPath)env.ELECTRON_RUN_AS_NODE='1';
     p.child=spawn(this.node,[p.entry,'127.0.0.1',String(p.server.address().port),this.language],{cwd:p.root,env,stdio:'ignore',windowsHide:true});
     p.child.once('error',e=>{finish(e);this._report(p,e.message);if(!p.stopping)void this.stop(p.uuid);});
     p.child.once('exit',(code,signal)=>{finish(Error('Plugin exited before registration'));this.emit('exit',{plugin:p.uuid,code,signal});if(!p.stopping)void this.stop(p.uuid);});
    }catch(e){finish(e);}
   });
   if(p.stopping)throw Error('Start cancelled');return {uuid:p.uuid,port:p.server.address().port,pid:p.child.pid};
  }catch(e){await this.stop(p.uuid);throw e;}
 }
 _plugin(uuid){const p=this.plugins.get(uuid);if(!p||p.stopping||!p.socket)throw Error('Plugin not connected');return p;}
 _context(p,c){const target=p.contexts.get(contextKey(identity(c)));if(!target)throw Error('Unknown action context');return target;}
 mount(uuid,c,settings={}){
  const p=this._plugin(uuid),id=identity(c);if(!p.actions.has(id.uuid))throw Error('Unknown plugin action');
  const key=contextKey(id);if(p.contexts.has(key))throw Error('Context already mounted');
  const target={...id,active:true,settings:structuredClone(settings)};p.contexts.set(key,target);
  this._send(p,{cmd:'add',...id,param:target.settings});
  this._send(p,{cmd:'paramfromapp',...id,param:target.settings});
  this._send(p,{cmd:'setactive',...id,active:true});return id;
 }
 active(uuid,c,active){
  const p=this._plugin(uuid),t=this._context(p,c);if(typeof active!=='boolean')throw Error('Invalid active flag');
  t.active=active;this._send(p,{cmd:'setactive',...identity(t),active});
 }
 input(uuid,c,cmd,extra={}){
  const p=this._plugin(uuid),t=this._context(p,c);
  if(!inputEvents.has(cmd))throw Error('Unsupported input event');
  if(!t.active)return false;
  const a=p.actions.get(t.uuid),controllers=a.Controllers||['Keypad'];
  if(cmd.startsWith('dial')&&!controllers.includes('Encoder'))throw Error('Not an encoder action');
  if((cmd==='keydown'||cmd==='keyup')&&!controllers.includes('Keypad'))throw Error('Not a keypad action');
  const payload=cmd==='dialrotate'?{rotateEvent:extra.rotateEvent}:{};
  if(cmd==='dialrotate'&&!directions.has(payload.rotateEvent))throw Error('Invalid rotate event');
  this._send(p,{cmd,...identity(t),param:t.settings,...payload});return true;
 }
 clear(uuid,c){
  const p=this._plugin(uuid),t=this._context(p,c),id=identity(t);
  this._send(p,{cmd:'clear',param:[id]});p.contexts.delete(contextKey(id));
 }
 _receive(p,m){
  // Preserve official payload. Only route to contexts registered for this process.
  if(m.cmd==='state'){
   if(!Array.isArray(m.param?.statelist))throw Error('Invalid statelist');
   const accepted=[];
   for(const v of m.param.statelist){try{this._context(p,v);accepted.push(v);}catch(e){this._report(p,e.message);}}
   if(accepted.length){this.emit('visual',{plugin:p.uuid,message:{...m,param:{...m.param,statelist:accepted}}});this._send(p,{...m,cmdType:'NOTIFY',code:0});}
   return;
  }
  if(visualEvents.has(m.cmd)){
   const c=['setState','setImage','setTitle'].includes(m.cmd)?m.param:m;
   this._context(p,c);this.emit('visual',{plugin:p.uuid,message:m});return;
  }
  // No unimplemented request may report success or execute an OS action.
  this.emit('unhandled',{plugin:p.uuid,cmd:m.cmd});
 }
 async stop(uuid){
  const p=this.plugins.get(uuid);if(!p)return;
  if(p.stopPromise)return p.stopPromise;
  p.stopping=true;p.cancelStart?.();
  p.stopPromise=(async()=>{
   for(const ws of p.server?.clients||[])ws.terminate();
   const child=p.child;
   if(child&&child.exitCode===null&&child.signalCode===null){
    await new Promise(resolve=>{
     const timer=setTimeout(()=>{try{child.kill('SIGKILL');}catch{}resolve();},2000);
     const done=()=>{clearTimeout(timer);resolve();};child.once('close',done);
     try{child.kill();}catch{done();}
    });
   }
   if(p.server)await new Promise(resolve=>p.server.close(()=>resolve()));
   p.contexts.clear();if(this.plugins.get(uuid)===p)this.plugins.delete(uuid);
  })();return p.stopPromise;
 }
 async close(){this.closed=true;await Promise.all([...this.plugins.keys()].map(uuid=>this.stop(uuid)));}
}
module.exports={UlanziHost,inspectPlugin};
