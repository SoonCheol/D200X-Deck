'use strict';
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
function params(url,value){
 if(value==null)return url;
 if(typeof value!=='object'||Array.isArray(value))throw Error('URL params must be an object');
 for(const [key,v] of Object.entries(value)){
  if(v==null)continue;
  if(!['string','number','boolean'].includes(typeof v))throw Error('Unsupported URL parameter');
  url.searchParams.append(key,String(v));
 }
 return url;
}
function localPath(root,ref){
 if(typeof ref!=='string'||!ref||ref.includes('\0'))throw Error('Invalid local URL');
 // Official SDK uses plugin-relative resources. Absolute OS paths are not
 // interpreted as plugin resources; additional local-file semantics need verification.
 const rel=ref.replace(/^\//,'');
 if(path.isAbsolute(rel)||/^[A-Za-z]:/.test(rel)||rel.includes('?')||rel.includes('#'))throw Error('Invalid local resource');
 const file=fs.realpathSync(path.resolve(root,rel)),r=path.relative(root,file);
 if(!r||path.isAbsolute(r)||r==='..'||r.startsWith('..'+path.sep)||!fs.statSync(file).isFile())throw Error('Local resource outside plugin');
 return file;
}
function createSystemBridge({hotkeys,sendHotkey,openExternal,openLocal,toast,log,selectDialog,openView,closePlugin}={}){
 const callbacks={hotkey:sendHotkey,openurl:openExternal,toast,logMessage:log,selectdialog:selectDialog,openview:openView};
 const supports=cmd=>Object.hasOwn(callbacks,cmd)&&typeof callbacks[cmd]==='function';
 async function execute({plugin,root,message:m,current=()=>true}){
  if(!supports(m.cmd))throw Error('System API not connected');
  if(!current())throw Error('Plugin stopped');
  let result;
  switch(m.cmd){
   case 'hotkey':{
    const key=hotkeys?.canonical(m.keylist);if(!key)throw Error('Unsupported Windows hotkey');
    result=await sendHotkey(key);break;
   }
   case 'openurl':{
    if(typeof m.url!=='string'||!m.url)throw Error('Missing URL');
    if(m.local===true){
     if(typeof openLocal!=='function')throw Error('Local URL handler not connected');
     const file=localPath(root,m.url),url=params(pathToFileURL(file),m.param);
     result=await openLocal(file,url.href);
    }else{
     const url=params(new URL(m.url),m.param);
     if(!['http:','https:'].includes(url.protocol))throw Error('Unsupported external URL scheme');
     result=await openExternal(url.href);
    }
    break;
   }
   case 'selectdialog':{
    if(!['file','folder'].includes(m.type))throw Error('Invalid dialog type');
    const filter=m.filter??'';
    if(typeof filter!=='string')throw Error('Invalid dialog filter');
    const selected=await selectDialog({plugin,type:m.type,filter,current});
    if(selected==null)return null;
    if(typeof selected!=='string'||!path.isAbsolute(selected))throw Error('Invalid selected path');
    return {path:selected.replace(/\\/g,'/')};
   }
   case 'openview':{
    const file=localPath(root,m.url);
    if(!/\.html?$/i.test(file))throw Error('Popup must be HTML');
    const size=(value,fallback)=>{if(value===undefined)return fallback;const n=Number(value);if(!Number.isSafeInteger(n)||n<=0)throw Error('Invalid popup size');return n;};
    const coordinate=value=>{if(value===undefined)return undefined;const n=Number(value);if(!Number.isSafeInteger(n))throw Error('Invalid popup coordinate');return n;};
    const url=params(pathToFileURL(file),m.param);
    result=await openView({plugin,root,relative:path.relative(root,file),query:Object.fromEntries(url.searchParams),width:size(m.width,200),height:size(m.height,200),x:coordinate(m.x),y:coordinate(m.y),current});break;
   }
   case 'toast':
    if(typeof m.msg!=='string')throw Error('Invalid toast');
    result=await toast({plugin,message:m.msg});break;
   case 'logMessage':
    if(typeof m.message!=='string'||!['info','debug','warn','error'].includes(m.level||'info'))throw Error('Invalid log message');
    result=await log({plugin,message:m.message,level:m.level||'info'});break;
  }
  if(result===false)throw Error('System operation failed');
  return result;
 }
 return {supports,execute,closePlugin};
}
module.exports={createSystemBridge};
