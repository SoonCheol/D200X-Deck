'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
function value(v){if(!v||typeof v!=='object'||Array.isArray(v))throw Error('Settings must be an object');return JSON.parse(JSON.stringify(v));}
const key=(plugin,c)=>JSON.stringify([plugin,c.uuid,c.actionid]);
class SettingsStore{
 constructor(file=null){
  this.file=file;this.actions=new Map();this.globals=new Map();
  if(file){
   if(!path.isAbsolute(file))throw Error('Absolute settings path required');
   let raw;try{const st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink())throw Error('Invalid settings file');raw=fs.readFileSync(file,'utf8');}catch(e){if(e.code!=='ENOENT')throw e;}
   if(raw!==undefined){const v=JSON.parse(raw);if(v.version!==1||!Array.isArray(v.actions)||!Array.isArray(v.globals))throw Error('Invalid settings data');this.actions=new Map(v.actions.map(([k,s])=>[k,value(s)]));this.globals=new Map(v.globals.map(([k,s])=>[k,value(s)]));}
  }
 }
 getAction(p,c,fallback={}){return value(this.actions.get(key(p,c))??fallback);}
 getGlobal(p){return value(this.globals.get(p)??{});}
 _commit(actions,globals){
  if(this.file){
   fs.mkdirSync(path.dirname(this.file),{recursive:true});
   const tmp=this.file+'.'+randomUUID()+'.tmp';
   try{fs.writeFileSync(tmp,JSON.stringify({version:1,actions:[...actions],globals:[...globals]}),{flag:'wx',mode:0o600});fs.renameSync(tmp,this.file);}
   finally{fs.rmSync(tmp,{force:true});}
  }
  this.actions=actions;this.globals=globals;
 }
 setAction(p,c,s){const next=new Map(this.actions);next.set(key(p,c),value(s));this._commit(next,this.globals);}
 setGlobal(p,s){const next=new Map(this.globals);next.set(p,value(s));this._commit(this.actions,next);}
 // Use only when an action instance is permanently deleted, not on page deactivation.
 forgetAction(p,c){const next=new Map(this.actions);next.delete(key(p,c));this._commit(next,this.globals);}
}
module.exports={SettingsStore};
