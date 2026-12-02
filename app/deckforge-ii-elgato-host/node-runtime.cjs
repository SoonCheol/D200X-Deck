'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{spawnSync}=require('node:child_process');
const specs=require('./node-runtime.json');
// Resolve only the official, pinned runtime installed with II. Never search PATH,
// use Electron as a mismatched Node runtime, or silently substitute a major.
function bundledNodeRoot(appDirectory){
 // Native child processes cannot use an Electron virtual ASAR working directory.
 return path.basename(appDirectory).toLowerCase()==='app.asar'
  ?path.join(path.dirname(appDirectory),'app.asar.unpacked','elgato-node')
  :path.join(appDirectory,'elgato-node');
}
function createBundledNodeResolver(root){
 if(!path.isAbsolute(root))throw Error('Absolute bundled Node root required');
 const resolved=new Map();
 return major=>{
  const id=String(major),spec=Object.prototype.hasOwnProperty.call(specs,id)?specs[id]:null;
  if(!spec)throw Error('Unsupported declared Node version: '+id);
  if(resolved.has(id))return {...resolved.get(id)};
  const dir=path.join(root,id),node=path.join(dir,'node.exe'),license=path.join(dir,'LICENSE');
  for(const file of [root,dir,node,license]){
   const st=fs.lstatSync(file);if(st.isSymbolicLink()||((file===root||file===dir)?!st.isDirectory():!st.isFile()))throw Error('Invalid bundled Node path: '+file);
  }
  const digest=createHash('sha256').update(fs.readFileSync(node)).digest('hex');
  if(digest!==spec.exeSHA256)throw Error('Bundled Node executable checksum mismatch: '+id);
  const env={...process.env};delete env.NODE_OPTIONS;delete env.NODE_PATH;delete env.ELECTRON_RUN_AS_NODE;
  const result=spawnSync(node,['-p','JSON.stringify({version:process.version,arch:process.arch,platform:process.platform})'],{encoding:'utf8',windowsHide:true,timeout:15000,env,cwd:dir});
  if(result.error||result.status!==0)throw Error('Bundled Node launch failed: '+id+' ('+(result.error?.code||result.status)+') at '+node+' cwd='+dir);
  const actual=JSON.parse(result.stdout.trim());
  if(actual.version!=='v'+spec.version||actual.arch!=='x64'||actual.platform!=='win32')throw Error('Bundled Node identity mismatch: '+id);
  const record={node,nodeMajor:Number(id),version:spec.version,legacy:spec.legacy};
  resolved.set(id,record);return {...record};
 };
}
module.exports={createBundledNodeResolver,bundledNodeRoot};
