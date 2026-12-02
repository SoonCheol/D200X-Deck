'use strict';
const fs=require('node:fs'),path=require('node:path');
const {EventEmitter}=require('node:events');
const {spawn}=require('node:child_process');
const {SettingsStore}=require('./settings.cjs');
const {createInspector}=require('./inspector.cjs');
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
 const runtime=(manifest.Type===undefined||manifest.Type==='JavaScript')&&typeof manifest.CodePath==='string'?
  (/\.(?:js|cjs|mjs)$/i.test(manifest.CodePath)?'node':/\.html?$/i.test(manifest.CodePath)?'html':null):null;
 const supported=runtime!==null;
 return {root,uuid,manifest,actions,supported,runtime,entry:supported?localFile(root,manifest.CodePath):null};
}
function identity(c){
 if(!c||['uuid','key','actionid'].some(k=>typeof c[k]!=='string'||!c[k]||c[k].includes('___')))throw Error('Invalid action context');
 return {uuid:c.uuid,key:c.key,actionid:c.actionid};
}
const inputEvents=new Set(['run','keydown','keyup','dialdown','dialup','dialrotate']);
const directions=new Set(['left','right','hold-left','hold-right']);
const visualEvents=new Set(['setState','setImage','setTitle','setFeedbackLayout','setFeedback','showAlert']);
class UlanziHost extends EventEmitter{
 constructor({WebSocketServer,node=process.execPath,language='en',connectTimeout=10000,settingsFile=null,system=null,BrowserWindow=null}={}){
  super();if(!WebSocketServer)throw Error('WebSocketServer required');
  this.WSS=WebSocketServer;this.node=node;this.language=language;this.connectTimeout=connectTimeout;
  this.plugins=new Map();this.closed=false;this.settings=new SettingsStore(settingsFile);this.system=system;this.BrowserWindow=BrowserWindow;
 }
 inspect(folder){return inspectPlugin(folder);}
 _report(plugin,message){this.emit('diagnostic',{plugin:plugin.uuid,message});}
 _send(p,m){if(!p.socket||p.socket.readyState!==1)throw Error('Plugin not connected');p.socket.send(JSON.stringify(m));}
 async start(folder,{trusted=false}={}){
  if(this.closed)throw Error('Host closed');
  if(!trusted)throw Error('Explicit plugin trust required');
  const meta=inspectPlugin(folder);if(!meta.supported)throw Error('Unsupported entry type');
  if(meta.runtime==='html'&&!this.BrowserWindow)throw Error('HTML runtime not connected');
  if(this.plugins.has(meta.uuid))throw Error('Plugin already started');
  const p={...meta,contexts:new Map(),inspectors:new Map(),socket:null,child:null,mainPage:null,mainWindow:null,server:null,stopping:false,stopPromise:null};
  this.plugins.set(p.uuid,p);
  try{
   p.server=new this.WSS({host:'127.0.0.1',port:0,verifyClient:info=>(p.runtime==='node'&&!info.origin)||(p.runtime==='html'&&!!p.mainPage&&!p.mainPage.closed&&p.mainPage.origin===info.origin)||[...p.inspectors.values()].some(i=>i.origin===info.origin&&!i.closed)});
   await new Promise((ok,fail)=>{p.server.once('listening',ok);p.server.once('error',fail);});
   p.server.on('error',e=>this._report(p,e.message));
   if(p.stopping||this.closed)throw Error('Start cancelled');
   await new Promise((ok,fail)=>{
    let settled=false;
    const finish=e=>{if(settled)return;settled=true;clearTimeout(timer);p.cancelStart=null;e?fail(e):ok();};
    const timer=setTimeout(()=>finish(Error('Plugin registration timeout')),this.connectTimeout);
    p.cancelStart=()=>finish(Error('Start cancelled'));
    p.server.on('connection',(ws,req)=>{
     if(req.headers.origin&&req.headers.origin!==p.mainPage?.origin){this._inspectorSocket(p,ws,req.headers.origin);return;}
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
     ws.on('close',()=>{if(p.socket===ws){p.socket=null;if(!p.stopping){this._report(p,'Plugin disconnected');void this.stop(p.uuid,'unexpected');}}});
    });
    if(p.runtime==='html'){
     p.mainLaunch=this._launchHTML(p);
     void p.mainLaunch.catch(finish);
     return;
    }
    try{
     const env={...process.env};
     if(process.versions.electron&&this.node===process.execPath)env.ELECTRON_RUN_AS_NODE='1';
     p.child=spawn(this.node,[p.entry,'127.0.0.1',String(p.server.address().port),this.language],{cwd:p.root,env,stdio:'ignore',windowsHide:true});
     p.child.once('error',e=>{finish(e);this._report(p,e.message);if(!p.stopping)void this.stop(p.uuid,'unexpected');});
     p.child.once('exit',(code,signal)=>{finish(Error('Plugin exited before registration'));this.emit('exit',{plugin:p.uuid,code,signal});if(!p.stopping)void this.stop(p.uuid,'unexpected');});
    }catch(e){finish(e);}
   });
   if(p.mainLaunch)await p.mainLaunch;
   if(p.stopping)throw Error('Start cancelled');return {uuid:p.uuid,port:p.server.address().port,pid:p.child?.pid??null,runtime:p.runtime};
  }catch(e){await this.stop(p.uuid);throw e;}
 }
 async _launchHTML(p){
  const handle=await createInspector({root:p.root,relative:p.manifest.CodePath,query:{address:'127.0.0.1',port:String(p.server.address().port),language:this.language,uuid:p.uuid}});
  if(p.stopping||this.closed){handle.close();throw Error('Start cancelled');}
  p.mainPage=handle;
  try{
   // Check the same entry through the package HTTP server before creating a renderer.
   const response=await fetch(handle.url,{signal:AbortSignal.timeout(this.connectTimeout)});
   if(!response.ok)throw Error('HTML main entry HTTP '+response.status);
   await response.arrayBuffer();
   if(p.stopping)throw Error('Start cancelled');
   const win=new this.BrowserWindow({show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,backgroundThrottling:false,partition:'ulanzi-main-'+require('node:crypto').randomUUID()}});
   p.mainWindow=win;
   win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
   win.webContents.on('did-fail-load',(_e,code,description,_url,isMainFrame)=>{if(isMainFrame)this._report(p,'HTML main load: '+code+' '+description);});
   win.webContents.on('console-message',(_e,details)=>{if(details&&typeof details==='object'&&details.level==='error')this._report(p,'HTML main console: '+details.message);});
   const origin=handle.origin;
   win.webContents.on('will-navigate',(e,url)=>{if(new URL(url).origin!==origin)e.preventDefault();});
   win.webContents.on('will-redirect',(e,url)=>{if(new URL(url).origin!==origin)e.preventDefault();});
   win.webContents.on('render-process-gone',(_e,details)=>{this._report(p,'HTML main renderer gone: '+details.reason);if(!p.stopping)void this.stop(p.uuid,'unexpected');});
   win.once('closed',()=>{handle.close();if(!p.stopping)void this.stop(p.uuid,'unexpected');});
   await win.loadURL(handle.url);
   if(p.stopping)throw Error('Start cancelled');
  }catch(e){
   // start() owns cleanup. Destroying the window here used to trigger stop()
   // and reject the registration promise with Start cancelled before the real error.
   this._report(p,'HTML main startup: '+String(e.message||e));throw e;
  }
 }
 _plugin(uuid){const p=this.plugins.get(uuid);if(!p||p.stopping||!p.socket)throw Error('Plugin not connected');return p;}
 _context(p,c){const target=p.contexts.get(contextKey(identity(c)));if(!target)throw Error('Unknown action context');return target;}
 mount(uuid,c,settings={}){
  const p=this._plugin(uuid),id=identity(c);if(!p.actions.has(id.uuid))throw Error('Unknown plugin action');
  const key=contextKey(id);if(p.contexts.has(key))throw Error('Context already mounted');
  const target={...id,active:true,settings:this.settings.getAction(p.uuid,id,settings)};p.contexts.set(key,target);
  this.emit('context-mounted',{plugin:p.uuid,context:id,root:p.root,action:p.actions.get(id.uuid)});
  this._send(p,{cmd:'add',...id,param:target.settings});
  this._send(p,{cmd:'paramfromapp',...id,param:target.settings});
  this._send(p,{cmd:'setactive',...id,active:true});return id;
 }
 active(uuid,c,active){
  const p=this._plugin(uuid),t=this._context(p,c);if(typeof active!=='boolean')throw Error('Invalid active flag');
  t.active=active;this.emit('context-active',{plugin:p.uuid,context:identity(t),active});this._send(p,{cmd:'setactive',...identity(t),active});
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
  this._send(p,{cmd:'clear',param:[id]});const k=contextKey(id);p.inspectors.get(k)?.close();p.inspectors.delete(k);p.contexts.delete(k);this.emit('context-cleared',{plugin:p.uuid,context:id});
 }

 async openInspector(uuid,c,{controller='Keypad',device='D200X'}={}){
  const p=this._plugin(uuid),t=this._context(p,c),k=contextKey(t);
  const a=p.actions.get(t.uuid);
  if(!(a.Controllers||['Keypad']).includes(controller))throw Error('Unsupported controller');
  if(!a.PropertyInspectorPath)throw Error('No property inspector');
  p.inspectors.get(k)?.close();p.inspectors.delete(k);
  const i=await createInspector({root:p.root,relative:a.PropertyInspectorPath,context:identity(t),port:p.server.address().port,language:this.language,controller,device});
  if(p.stopping||p.contexts.get(k)!==t){i.close();throw Error('Inspector context removed');}
  p.inspectors.get(k)?.close();p.inspectors.set(k,i);
  return {url:i.url,close:()=>{if(p.inspectors.get(k)===i)p.inspectors.delete(k);i.close();}};
 }
 _inspectorSocket(p,ws,origin){
  const i=[...p.inspectors.values()].find(i=>i.origin===origin&&!i.closed);
  if(!i||i.socket){ws.close(4403,'Inspector unavailable');return;}
  ws.on('error',e=>this._report(p,e.message));
  ws.on('message',raw=>{
   let m;
   try{
    m=JSON.parse(String(raw));if(!m||typeof m!=='object'||Array.isArray(m))throw Error('Invalid inspector message');
    if(i.socket!==ws){
     if(i.socket||m.cmd!=='connected'||contextKey(identity(m))!==contextKey(i.context)){ws.close(4403,'Unexpected inspector registration');return;}
     const t=this._context(p,i.context);i.socket=ws;
     this._sendSocket(ws,{cmd:'paramfromapp',...identity(t),param:t.settings});
     this._send(p,{cmd:'paramfromapp',...identity(t),param:t.settings});return;
    }
    if(m.code!==undefined)return;
    if(!this._settingsMessage(p,m,ws,i)&&!this._systemMessage(p,m,ws,i))this.emit('unhandled',{plugin:p.uuid,cmd:m.cmd,source:'inspector'});
   }catch(e){this._report(p,e.message);if(i.socket===ws&&['setSettings','paramfromplugin','setGlobalSettings'].includes(m?.cmd))this.emit('inspector-save-result',{origin:i.origin,ok:false,message:e.message});}
  });
  ws.on('close',()=>{if(i.socket===ws)i.socket=null;});
 }
 _sendSocket(socket,m){if(socket?.readyState===1)socket.send(JSON.stringify(m));}
 _settingsMessage(p,m,source,inspector){
  const actionCommands=['getSettings','setSettings','paramfromplugin','sendToPlugin','sendToPropertyInspector'];
  const globalCommands=['getGlobalSettings','setGlobalSettings'];
  if(!actionCommands.includes(m.cmd)&&!globalCommands.includes(m.cmd))return false;
  let id,t;
  const mainGlobal=globalCommands.includes(m.cmd)&&!inspector&&m.uuid===p.uuid&&!m.key&&!m.actionid;
  if(mainGlobal)id={uuid:p.uuid,key:'',actionid:''};
  else{
   t=this._context(p,m);id=identity(t);
   if(inspector&&contextKey(id)!==contextKey(inspector.context))throw Error('Inspector context mismatch');
  }
  const other=inspector?p.socket:p.inspectors.get(contextKey(id))?.socket;
  const ack=()=>this._sendSocket(source,{...m,code:0,cmdType:'NOTIFY'});
  if(m.cmd==='getSettings'){this._sendSocket(source,{cmd:'didReceiveSettings',...id,settings:t.settings});return true;}
  if(m.cmd==='getGlobalSettings'){this._sendSocket(source,{cmd:'didReceiveGlobalSettings',...id,settings:this.settings.getGlobal(p.uuid)});return true;}
  if(m.cmd==='setSettings'||m.cmd==='paramfromplugin'){
   const value=m.cmd==='setSettings'?m.settings:m.param;
   if(m.cmd==='setSettings'&&!t.active){this._sendSocket(source,{...m,code:1,cmdType:'NOTIFY'});if(inspector)this.emit('inspector-save-result',{origin:inspector.origin,ok:false,message:'Action is inactive'});return true;}
   this.settings.setAction(p.uuid,id,value);t.settings=structuredClone(value);
   const result=m.cmd==='setSettings'?{cmd:'didReceiveSettings',...id,settings:t.settings}:{cmd:'paramfromplugin',...id,param:t.settings};
   ack();this._sendSocket(other,result);if(m.cmd==='setSettings')this._sendSocket(source,result);this.emit('settings',{plugin:p.uuid,context:id,settings:structuredClone(t.settings)});if(inspector)this.emit('inspector-save-result',{origin:inspector.origin,ok:true});return true;
  }
  if(m.cmd==='setGlobalSettings'){
   this.settings.setGlobal(p.uuid,m.settings);ack();
   this._send(p,{cmd:'didReceiveGlobalSettings',...(inspector?{uuid:p.uuid,key:'',actionid:''}:id),settings:m.settings});
   for(const i of p.inspectors.values())this._sendSocket(i.socket,{cmd:'didReceiveGlobalSettings',...i.context,settings:m.settings});
   if(inspector)this.emit('inspector-save-result',{origin:inspector.origin,ok:true});return true;
  }
  if((m.cmd==='sendToPlugin'&&!inspector)||(m.cmd==='sendToPropertyInspector'&&inspector))throw Error('Invalid message direction');
  ack();this._sendSocket(other,{cmd:m.cmd,...id,payload:m.payload});return true;
 }
 _systemMessage(p,m,socket,inspector){
  if(!this.system?.supports(m.cmd))return false;
  if(inspector){
   if(contextKey(identity(m))!==contextKey(inspector.context))throw Error('Inspector context mismatch');
   this._context(p,m);
  }else if(m.uuid!==p.uuid){this._context(p,m);}
  const current=()=>!p.stopping&&this.plugins.get(p.uuid)===p&&(inspector?inspector.socket===socket:p.socket===socket);
  void Promise.resolve().then(async()=>{
   if(!current())return;
   const result=await this.system.execute({plugin:p.uuid,root:p.root,message:m,current});
   if(!current())return;
   if(m.cmd==='selectdialog'){
    if(result?.path)this._sendSocket(socket,{cmd:'selectdialog',uuid:m.uuid,key:m.key,actionid:m.actionid,type:m.type,filter:m.filter||'',path:result.path,code:0,cmdType:'REQUEST'});
   }else this._sendSocket(socket,{...m,code:0,cmdType:'NOTIFY'});
  }).catch(e=>{
   this._report(p,String(e.message||e));
   if(current())this._sendSocket(socket,{...m,code:1,cmdType:'NOTIFY'});
  });
  return true;
 }
 _receive(p,m){
  if(this._settingsMessage(p,m,p.socket)||this._systemMessage(p,m,p.socket))return;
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
 async stop(uuid,reason='requested'){
  const p=this.plugins.get(uuid);if(!p)return;
  if(p.stopPromise)return p.stopPromise;
  p.stopping=true;p.cancelStart?.();
  p.stopPromise=(async()=>{
   try{await this.system?.closePlugin?.(p.uuid);}catch(e){this._report(p,e.message);}
   for(const inspector of p.inspectors.values())inspector.close();p.inspectors.clear();
   for(const ws of p.server?.clients||[])ws.terminate();
   p.mainPage?.close();if(p.mainWindow&&!p.mainWindow.isDestroyed())p.mainWindow.destroy();
   const child=p.child;
   if(child&&child.exitCode===null&&child.signalCode===null){
    await new Promise(resolve=>{
     const timer=setTimeout(()=>{try{child.kill('SIGKILL');}catch{}resolve();},2000);
     const done=()=>{clearTimeout(timer);resolve();};child.once('close',done);
     try{child.kill();}catch{done();}
    });
   }
   if(p.server)await new Promise(resolve=>p.server.close(()=>resolve()));
   p.contexts.clear();if(this.plugins.get(uuid)===p)this.plugins.delete(uuid);this.emit('plugin-stopped',p.uuid,reason);
  })();return p.stopPromise;
 }
 async close(){this.closed=true;await Promise.all([...this.plugins.keys()].map(uuid=>this.stop(uuid)));}
}
module.exports={UlanziHost,inspectPlugin};
