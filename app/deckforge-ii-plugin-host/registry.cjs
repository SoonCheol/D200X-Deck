'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const {inspectPlugin}=require('./host.cjs');
const {fileImage}=require('./visuals.cjs');
const sameId=(a,b)=>a.toLowerCase()===b.toLowerCase();
function within(root,file){
 const rel=path.relative(root,file);return rel===''||(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep));
}
function ordinaryDir(p){
 const st=fs.lstatSync(p);if(st.isSymbolicLink()||!st.isDirectory())throw Error('Expected ordinary directory: '+p);
 return fs.realpathSync(p);
}
function fileHash(file){
 const fd=fs.openSync(file,'r'),hash=createHash('sha256'),buf=Buffer.alloc(256*1024);
 try{let n;while((n=fs.readSync(fd,buf,0,buf.length,null))>0)hash.update(buf.subarray(0,n));return hash.digest('hex');}
 finally{fs.closeSync(fd);}
}
function copyTree(src,dst){
 const st=fs.lstatSync(src);
 if(st.isSymbolicLink())throw Error('Symbolic link in plugin package');
 if(st.isDirectory()){
  fs.mkdirSync(dst);
  for(const n of fs.readdirSync(src))copyTree(path.join(src,n),path.join(dst,n));
 }else if(st.isFile()){
  const expected=fileHash(src);
  fs.copyFileSync(src,dst,fs.constants.COPYFILE_EXCL);
  if(fileHash(dst)!==expected||fileHash(src)!==expected)throw Error('Plugin copy integrity check failed');
 }else throw Error('Unsupported package file type');
}
function actionMatches(a,{device='D200X',controller}={}){
 const controllers=a.Controllers===undefined?['Keypad']:a.Controllers;
 if(!Array.isArray(controllers)||!controllers.some(c=>c==='Keypad'||c==='Encoder'))return false;
 if(controller!==undefined&&!controllers.includes(controller))return false;
 const devices=a.Devices;
 if(devices===undefined)return true;
 if(!Array.isArray(devices)||devices.some(v=>typeof v!=='string'))return false;
 const included=devices.filter(v=>!v.startsWith('~'));
 return !devices.includes('~'+device)&&(!included.length||included.includes(device));
}
class PluginRegistry{
 constructor({userData,host,format='ulanzi',inspect=inspectPlugin,imageReader=fileImage}){
  if(typeof userData!=='string'||!path.isAbsolute(userData)||!host)throw Error('Absolute II userData and host required');
  fs.mkdirSync(userData,{recursive:true});this.userData=ordinaryDir(userData);this.host=host;
  if(!['ulanzi','elgato'].includes(format)||typeof inspect!=='function')throw Error('Invalid plugin format');
  const prefix=format==='elgato'?'Elgato':'Ulanzi';
  this.suffix=format==='elgato'?'.sdPlugin':'.ulanziPlugin';this.inspect=inspect;this.format=format;this.imageReader=imageReader;
  this.root=this._directory(prefix+'Plugins');
  this.staging=this._directory(prefix+'PluginStaging');
  this.removed=this._directory(prefix+'PluginRemoved');
  this.trustFile=path.join(this.userData,format+'-plugin-trust.json');
  this.busy=new Set();
 }
 _directory(name){
  const p=path.join(this.userData,name);fs.mkdirSync(p,{recursive:true});
  const real=ordinaryDir(p);if(!within(this.userData,real))throw Error('Managed path escapes II userData');return real;
 }
 _trust(){
  let st;try{st=fs.lstatSync(this.trustFile);}catch(e){if(e.code==='ENOENT')return [];throw e;}
  if(!st.isFile()||st.isSymbolicLink())throw Error('Invalid trust file');
  const value=JSON.parse(fs.readFileSync(this.trustFile,'utf8'));
  if(!Array.isArray(value)||value.some(v=>typeof v!=='string'))throw Error('Invalid trust data');
  return value;
 }
 _writeTrust(uuid,trusted){
  const next=this._trust().filter(v=>!sameId(v,uuid));if(trusted)next.push(uuid);
  const tmp=path.join(this.userData,'.'+this.format+'-trust-'+randomUUID()+'.tmp');
  try{fs.writeFileSync(tmp,JSON.stringify(next,null,2),{flag:'wx'});fs.renameSync(tmp,this.trustFile);}
  finally{fs.rmSync(tmp,{force:true});}
 }
 scan(){
  const found=[],errors=[],groups=new Map();
  for(const item of fs.readdirSync(this.root,{withFileTypes:true})){
   if(!item.name.endsWith(this.suffix))continue;
   try{
    const folder=ordinaryDir(path.join(this.root,item.name));
    if(!within(this.root,folder))throw Error('Managed package escapes root');
    const p=this.inspect(folder),id=p.uuid.toLowerCase();
    if(!groups.has(id))groups.set(id,[]);groups.get(id).push(p);
   }catch(e){errors.push({folder:item.name,message:e.message});}
  }
  for(const list of groups.values()){
   if(list.length===1)found.push(list[0]);
   else for(const p of list)errors.push({folder:path.basename(p.root),message:'Duplicate plugin UUID: '+p.uuid});
  }
  return {found,errors};
 }
 _lookup(uuid){
  if(typeof uuid!=='string')throw Error('Invalid plugin UUID');
  const p=this.scan().found.find(p=>sameId(p.uuid,uuid));if(!p)throw Error('Plugin not installed or invalid');return p;
 }
 list(options={}){
  const {found,errors}=this.scan(),trust=this._trust();
  const plugins=found.map(p=>{
   const iconData=ref=>{if(!options.includeIcons||!ref)return null;try{return this.imageReader(p.root,ref)?.data??null;}catch{return null;}};
   const m=p.manifest,windows=!Array.isArray(m.OS)||!m.OS.length||m.OS.some(o=>o.Platform==='windows');
   return {uuid:p.uuid,name:m.Name||p.uuid,version:m.Version||'',author:m.Author||'',description:m.Description||'',category:m.Category||m.Name||p.uuid,icon:m.Icon||null,categoryIcon:m.CategoryIcon||null,softwareMinVersion:m.Software?.MinVersion||m.Software?.MinimumVersion||null,
    os:m.OS||[],trusted:trust.some(v=>sameId(v,p.uuid)),running:this.host.plugins.has(p.uuid),supported:p.supported&&windows,runtime:p.runtime,
    reason:!windows?'Windows not listed':!p.supported?'Runtime not yet supported':null,
    actions:[...p.actions.values()].filter(a=>actionMatches(a,options)).map(a=>({uuid:a.UUID,name:a.Name||a.UUID,icon:a.Icon||null,iconData:iconData(a.Icon||a.States?.[0]?.Image),tooltip:a.Tooltip||'',controllers:a.Controllers||['Keypad'],devices:a.Devices||[],states:a.States||[],state:a.state??0,propertyInspector:a.PropertyInspectorPath||(this.format==='elgato'?m.PropertyInspectorPath:null)||null,encoder:a.Encoder||null,disableAutomaticStates:a.DisableAutomaticStates===true,supportedInMultiActions:a.SupportedInMultiActions!==false}))};
  }).sort((a,b)=>a.name.localeCompare(b.name));
  return {plugins,errors};
 }
 install(folder){
  const src=ordinaryDir(folder);
  if(within(this.userData,src)||within(src,this.userData))throw Error('Import must be outside II managed data');
  return this._installCopy(src);
 }
 _installCopy(src){
  const meta=this.inspect(src),id=meta.uuid.toLowerCase();
  if(this.busy.has(id))throw Error('Plugin operation in progress');
  const existing=this.scan();
  if(existing.found.some(p=>sameId(p.uuid,meta.uuid))||existing.errors.some(e=>e.message==='Duplicate plugin UUID: '+meta.uuid))throw Error('Plugin already installed');
  const name=path.basename(src),dst=path.join(this.root,name);
  if(fs.readdirSync(this.root).some(n=>sameId(n,name)))throw Error('Plugin folder already installed');
  this.busy.add(id);
  const work=fs.mkdtempSync(path.join(this.staging,'import-')),copy=path.join(work,name);
  try{
   copyTree(src,copy);
   const check=this.inspect(copy);
   if(check.uuid!==meta.uuid)throw Error('Plugin UUID changed during import');
   this._writeTrust(meta.uuid,false);
   fs.renameSync(copy,dst);
   return {uuid:meta.uuid,folder:name,version:check.manifest.Version||'',trusted:false};
  }finally{this.busy.delete(id);fs.rmSync(work,{recursive:true,force:true});}
 }
 // Backups are original package trees, not executable installations. Only
 // registry-generated IDs are accepted; no renderer-supplied filesystem paths.
 _backupSource(id){
  if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw Error('Invalid backup ID');
  const dir=ordinaryDir(path.join(this.removed,id));
  if(!within(this.removed,dir))throw Error('Backup path escapes managed directory');
  const names=fs.readdirSync(dir);if(names.length!==1||!names[0].endsWith(this.suffix))throw Error('Invalid backup package');
  const src=ordinaryDir(path.join(dir,names[0]));if(!within(dir,src))throw Error('Invalid backup package path');
  return {dir,src,plugin:this.inspect(src)};
 }
 backups(){
  const backups=[],errors=[];
  for(const id of fs.readdirSync(this.removed)){
   try{
    const {dir,plugin}=this._backupSource(id),m=plugin.manifest;
    backups.push({id,uuid:plugin.uuid,name:m.Name||plugin.uuid,version:m.Version||'',author:m.Author||'',createdAt:fs.statSync(dir).mtime.toISOString()});
   }catch(e){errors.push({id,message:e.message});}
  }
  return {backups:backups.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),errors};
 }
 backup(uuid){
  const p=this._lookup(uuid),id=p.uuid.toLowerCase();
  if(this.busy.has(id))throw Error('Plugin operation in progress');
  this.busy.add(id);
  const backupId=randomUUID(),dest=path.join(this.removed,backupId),work=fs.mkdtempSync(path.join(this.staging,'backup-'));
  try{
   const copy=path.join(work,path.basename(p.root));copyTree(p.root,copy);
   if(this.inspect(copy).uuid!==p.uuid)throw Error('Backup UUID mismatch');
   fs.renameSync(work,dest);
   return {id:backupId,uuid:p.uuid,version:p.manifest.Version||''};
  }finally{this.busy.delete(id);fs.rmSync(work,{recursive:true,force:true});}
 }
 exportBackup(id,exporter){
  const {src}=this._backupSource(id);
  return exporter(src);
 }
 restore(id){
  const {src}=this._backupSource(id);
  // Keep the backup intact and force a new explicit execution approval.
  return this._installCopy(src);
 }
 async setTrusted(uuid,trusted){
  if(typeof trusted!=='boolean')throw Error('Invalid trust flag');
  const p=this._lookup(uuid),id=p.uuid.toLowerCase();
  if(this.busy.has(id))throw Error('Plugin operation in progress');
  this.busy.add(id);
  try{this._writeTrust(p.uuid,trusted);if(!trusted)await this.host.stop(p.uuid);return trusted;}
  finally{this.busy.delete(id);}
 }
 async start(uuid){
  const p=this._lookup(uuid),id=p.uuid.toLowerCase();
  if(this.busy.has(id))throw Error('Plugin operation in progress');
  if(!this._trust().some(v=>sameId(v,p.uuid)))throw Error('Plugin trust required');
  if(Array.isArray(p.manifest.OS)&&p.manifest.OS.length&&!p.manifest.OS.some(o=>o.Platform==='windows'))throw Error('Windows not listed');
  this.busy.add(id);
  try{return await this.host.start(p.root,{trusted:true});}
  finally{this.busy.delete(id);}
 }
 async remove(uuid){
  const p=this._lookup(uuid),id=p.uuid.toLowerCase();
  if(this.busy.has(id))throw Error('Plugin operation in progress');
  this.busy.add(id);
  try{
   await this.host.stop(p.uuid);
   this._writeTrust(p.uuid,false);
   const backup=path.join(this.removed,randomUUID());
   fs.mkdirSync(backup);
   const dst=path.join(backup,path.basename(p.root));
   try{fs.renameSync(p.root,dst);}catch(e){fs.rmdirSync(backup);throw e;}
   return {uuid:p.uuid,backup:dst};
  }finally{this.busy.delete(id);}
 }
}
module.exports={PluginRegistry,actionMatches};
