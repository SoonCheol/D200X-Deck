'use strict';
const {EventEmitter}=require('node:events');
// Internal adapter only: a common page router, independent manufacturer protocols.
// The existing registries remain responsible for original bytes, trust and backup.
function createMixedRouting({ulanzi,elgato}){
 const engines=[{...ulanzi,format:'ulanzi'},{...elgato,format:'elgato'}];
 for(const e of engines)if(!e.host||!e.registry||!e.visuals)throw Error('Mixed engine incomplete');
 const owner=new Map(),contextOwners=new Map(),host=new EventEmitter(),visuals=new EventEmitter();
 const key=c=>JSON.stringify([c.uuid,c.key,c.actionid]);
 const norm=id=>String(id).toLowerCase();
 const listeners=[];
 function bind(emitter,event,fn){emitter.on(event,fn);listeners.push([emitter,event,fn]);}
 function inventory(){
  const groups=new Map(),errors=[];
  for(const e of engines){
   const scan=e.registry.scan();
   for(const p of scan.found){const id=norm(p.uuid),rows=groups.get(id)||[];rows.push({e,p});groups.set(id,rows);}
   errors.push(...scan.errors.map(v=>({...v,format:e.format})));
  }
  const found=[],routes=new Map();
  for(const rows of groups.values()){
   if(rows.length!==1){for(const {e,p} of rows)errors.push({format:e.format,folder:p.root,message:'Cross-format plugin UUID collision: '+p.uuid});continue;}
   const {e,p}=rows[0];found.push({...p,format:e.format});routes.set(norm(p.uuid),e);
  }
  return {found,errors,routes};
 }
 function installed(id){const e=inventory().routes.get(norm(id));if(!e)throw Error('Plugin unavailable or cross-format UUID collision');return e;}
 function remembered(id){return owner.get(norm(id))||installed(id);}
 function backupOwner(id){
  const rows=engines.flatMap(engine=>engine.registry.backups().backups.filter(row=>row.id===id).map(row=>({engine,row})));
  if(rows.length!==1)throw Error('Backup unavailable or ambiguous');
  return rows[0];
 }
 function checkOther(engine,uuid){
  const scan=engines.find(x=>x!==engine).registry.scan();
  if(scan.found.some(p=>norm(p.uuid)===norm(uuid))||scan.errors.some(v=>norm(v.message)===norm('Duplicate plugin UUID: '+uuid)))throw Error('Cross-format plugin UUID collision');
 }
 const registry={
  scan(){const {found,errors}=inventory();return {found,errors};},
  list(options={}){
   const {routes,errors}=inventory();
   const plugins=engines.flatMap(e=>e.registry.list(options).plugins.filter(p=>routes.get(norm(p.uuid))===e).map(p=>({...p,format:e.format})));
   return {plugins:plugins.sort((a,b)=>a.name.localeCompare(b.name)),errors};
  },
  install(folder){
   const e=engines.find(x=>folder.endsWith(x.registry.suffix));
   if(!e)throw Error('Unsupported original package folder');
   const meta=e.registry.inspect(folder);checkOther(e,meta.uuid);
   return {...e.registry.install(folder),format:e.format};
  },
  async start(id){
   const e=installed(id),prior=owner.get(norm(id));
   if(prior&&prior!==e)throw Error('Plugin format ownership changed');
   owner.set(norm(id),e);return e.registry.start(id);
  },
  setTrusted(id,value){return installed(id).registry.setTrusted(id,value);},
  remove(id){return installed(id).registry.remove(id);},
  backups(){const backups=[],errors=[];for(const e of engines){const value=e.registry.backups();backups.push(...value.backups.map(v=>({...v,format:e.format})));errors.push(...value.errors.map(v=>({...v,format:e.format})));}return {backups:backups.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),errors};},
  backup(id){const e=installed(id);return {...e.registry.backup(id),format:e.format};},
  restore(id){const {engine,row}=backupOwner(id);checkOther(engine,row.uuid);return {...engine.registry.restore(id),format:engine.format};},
  exportBackup(id,exporter){return backupOwner(id).engine.registry.exportBackup(id,exporter);}
 };
 host.plugins={has(id){const e=inventory().routes.get(norm(id));return !!e&&e.host.plugins.has(id);}};
 host.settings={forgetAction(id,c){return remembered(id).host.settings.forgetAction(id,c);}};
 host.mount=(id,c,settings)=>{
  const e=installed(id),k=key(c);
  if(contextOwners.has(k))throw Error('Duplicate mixed context');
  const prior=owner.get(norm(id));if(prior&&prior!==e)throw Error('Plugin format ownership changed');
  owner.set(norm(id),e);contextOwners.set(k,{e,id});
  try{return e.host.mount(id,c,settings);}catch(error){contextOwners.delete(k);throw error;}
 };
 function mounted(id,c){const row=contextOwners.get(key(c));if(!row||row.id!==id)throw Error('Mixed context ownership mismatch');return row.e;}
 host.active=(id,c,value)=>mounted(id,c).host.active(id,c,value);
 host.input=(id,c,event,extra)=>mounted(id,c).host.input(id,c,event,extra);
 host.clear=(id,c)=>{const e=mounted(id,c);const result=e.host.clear(id,c);contextOwners.delete(key(c));return result;};
 visuals.get=c=>{const row=contextOwners.get(key(c));return row?row.e.visuals.get(c):null;};
 for(const e of engines){
  bind(e.visuals,'frame',v=>{const row=contextOwners.get(key(v.context));if(row?.e===e&&row.id===v.plugin)visuals.emit('frame',v);});
  bind(e.host,'plugin-stopped',(id,reason)=>{
   for(const [k,row] of contextOwners)if(row.e===e&&row.id===id)contextOwners.delete(k);
   if(owner.get(norm(id))===e)host.emit('plugin-stopped',id,reason);
  });
 }
 return {host,registry,visuals,close(){for(const [emitter,event,fn] of listeners)emitter.off(event,fn);contextOwners.clear();owner.clear();visuals.removeAllListeners();host.removeAllListeners();}};
}
module.exports={createMixedRouting};
