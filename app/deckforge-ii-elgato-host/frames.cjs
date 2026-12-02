'use strict';
const {fileImage,dataImage}=require('../deckforge-ii-plugin-host/visuals.cjs');
const fs=require('node:fs'),path=require('node:path');
function manifestImage(root,ref){
 if(!ref)return null;
 if(typeof ref!=='string')throw Error('Invalid manifest image');
 const candidates=/\.(?:png|gif|svg|jpe?g|webp)$/i.test(ref)?[ref]:[ref+'.svg',ref+'@2x.png',ref+'@2x.gif',ref+'.png',ref+'.gif'];
 let failure;
 for(const candidate of candidates){try{return fileImage(root,candidate);}catch(e){if(e.code!=='ENOENT')throw e;failure=e;}}
 throw failure||Error('Manifest image missing');
}
function displayImage(root,ref){
 if(typeof ref!=='string'||!ref)throw Error('Invalid image');
 if(ref.startsWith('data:'))return dataImage(ref);
 return fileImage(root,ref);
}
// Parse the original package's layout, never execute it or resolve outside its root.
function readLayout(root,layout){
 if(typeof layout!=='string'||!layout)throw Error('Invalid encoder layout');
 if(layout.startsWith('$'))return null;
 if(!/\.json$/i.test(layout)||path.isAbsolute(layout)||/^[A-Za-z]:/.test(layout)||layout.includes('\0'))throw Error('Invalid encoder layout path');
 const base=fs.realpathSync(root),file=fs.realpathSync(path.resolve(base,layout)),relative=path.relative(base,file);
 if(!relative||path.isAbsolute(relative)||relative==='..'||relative.startsWith('..'+path.sep)||!fs.statSync(file).isFile())throw Error('Encoder layout path outside plugin');
 const doc=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
 if(!doc||!Array.isArray(doc.items))throw Error('Invalid encoder layout items');
 const fields=new Map();
 for(const item of doc.items){
  if(!item||typeof item.key!=='string'||!item.key||fields.has(item.key))throw Error('Invalid or duplicate encoder layout key');
  fields.set(item.key,{type:item.type,enabled:item.enabled!==false,...(Object.prototype.hasOwnProperty.call(item,'value')?{value:item.value}:{})});
 }
 return fields;
}
function fieldType(key,definition){
 if(definition)return definition.type==='pixmap'?'image':definition.type==='text'?'text':['bar','gbar','indicator'].includes(definition.type)?'number':null;
 if(/^icon\d*$/.test(key))return 'image';
 if(/^indicator\d*$/.test(key))return 'number';
 if(key==='title'||key==='value')return 'text';
 return null;
}
function normalizeValue(root,type,value){
 if(type==='image'){
  if(typeof value!=='string'||!value)return null;
  return (value.startsWith('data:')?dataImage(value):manifestImage(root,value))?.data??null;
 }
 return typeof value==='string'||typeof value==='number'&&Number.isFinite(value)?value:undefined;
}
class ElgatoFrames{
 constructor(root,action,userTitle='',controller='Keypad',onDiagnostic=()=>{}){
  this.onDiagnostic=onDiagnostic;
  this.root=root;this.action=action;this.state=0;this.controller=controller;this.layout=action.Encoder?.layout||'$A1';this.feedback=new Map();this.fields=null;
  if(controller==='Encoder')this.selectLayout(this.layout);
  this.defaults=(action.States||[]).map(s=>({image:manifestImage(root,s.Image||action.Icon),title:userTitle||s.Title||''}));
  if(!this.defaults.length)throw Error('Action state missing');
  this.software=this.defaults.map(v=>({...v}));this.hardware=this.defaults.map(v=>({...v}));
 }
 selectLayout(layout){
  const fields=readLayout(this.root,layout),feedback=new Map();
  if(fields)for(const [key,def] of fields){
   const type=fieldType(key,def);
   if(type)feedback.set(key,{type,enabled:def.enabled,value:normalizeValue(this.root,type,def.value)});
  }
  this.layout=layout;this.fields=fields;this.feedback=feedback;
 }
 apply(event,payload={}){
  if(event==='setFeedbackLayout'||event==='setFeedback'){
   if(this.controller!=='Encoder')return false;
   if(event==='setFeedbackLayout'){
    this.selectLayout(payload.layout);return true;
   }
   // Preserve supported field values by declared key and type. The existing
   // D200X wide compositor projects them rather than pretending to be a touch strip.
   if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('Invalid encoder feedback');
   const nextFields=new Map(this.feedback);
   for(const [key,entry] of Object.entries(payload)){
    if(this.fields&&!this.fields.has(key))continue;
    const type=fieldType(key,this.fields?.get(key));if(!type)continue;
    const previous=nextFields.get(key)||{type,enabled:true};
    const update=entry&&typeof entry==='object'&&!Array.isArray(entry)?entry:{value:entry};
    const next={...previous};
    if(typeof update.enabled==='boolean')next.enabled=update.enabled;
    if(Object.prototype.hasOwnProperty.call(update,'value')){
     try{next.value=normalizeValue(this.root,type,update.value);}
     catch(error){
      if(type!=='image')throw error;
      // A missing or invalid image cannot suppress independent text/gauge fields.
      // Keep the previous valid image (or the action default) and report the error.
      this.onDiagnostic('Encoder feedback image '+key+': '+error.message);
     }
    }
    nextFields.set(key,next);
   }
   this.feedback=nextFields;
   return true;
  }
  if(event==='setState'){
   if(!Number.isInteger(payload.state)||payload.state<0||payload.state>=this.defaults.length)throw Error('Invalid state');
   this.state=payload.state;return true;
  }
  if(!['setImage','setTitle'].includes(event))return false;
  const target=payload.target??0;
  if(![0,1,2].includes(target))throw Error('Invalid official target');
  const indexes=payload.state===undefined?this.defaults.map((_,i)=>i):[payload.state];
  if(indexes.some(i=>!Number.isInteger(i)||i<0||i>=this.defaults.length))throw Error('Invalid state target');
  const field=event==='setImage'?'image':'title',value=payload[field];
  if(value!==undefined&&typeof value!=='string')throw Error('Invalid '+field);
  const resolved=field==='image'&&value!==undefined?displayImage(this.root,value):value;
  const outputs=target===0?[this.software,this.hardware]:target===1?[this.hardware]:[this.software];
  for(const frames of outputs)for(const i of indexes)frames[i][field]=value===undefined?this.defaults[i][field]:resolved;
  return true;
 }
 snapshot(){
  const frame=v=>({active:true,state:this.state,image:v.image?.data??null,format:v.image?.format??null,title:v.title,showTitle:!!v.title,layout:null,feedback:{}});
  const software=frame(this.software[this.state]),hardware=frame(this.hardware[this.state]);
  if(this.controller==='Encoder'){
   const active=[...this.feedback].filter(([,v])=>v.enabled!==false&&v.value!==undefined&&v.value!==null&&v.value!=='');
   const title=active.filter(([k,v])=>v.type==='text'&&k!=='value').map(([,v])=>String(v.value));
   const values=active.filter(([k,v])=>v.type==='number'||k==='value').map(([,v])=>String(v.value));
   // Keep an explicit value and its matching gauge from printing twice.
   const text=[...(title.length?title:[software.title||'']),...new Set(values)].filter(Boolean).join(' · ');
   const images=active.filter(([,v])=>v.type==='image');
   const icon=(images.find(([k])=>k==='icon')||images[0])?.[1].value??software.image;
   return {...software,hardware,layout:'$UA1',originalLayout:this.layout,feedback:{title:{text},icon:{image:icon}}};
  }
  return {...software,hardware};
 }
}
module.exports={ElgatoFrames,manifestImage};
