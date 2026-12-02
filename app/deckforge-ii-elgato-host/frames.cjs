'use strict';
const {fileImage,dataImage}=require('../deckforge-ii-plugin-host/visuals.cjs');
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
class ElgatoFrames{
 constructor(root,action,userTitle='',controller='Keypad'){
  this.root=root;this.action=action;this.state=0;this.controller=controller;this.layout=action.Encoder?.layout||'$A1';this.feedback=Object.create(null);
  this.defaults=(action.States||[]).map(s=>({image:manifestImage(root,s.Image||action.Icon),title:userTitle||s.Title||''}));
  if(!this.defaults.length)throw Error('Action state missing');
  this.software=this.defaults.map(v=>({...v}));this.hardware=this.defaults.map(v=>({...v}));
 }
 apply(event,payload={}){
  if(event==='setFeedbackLayout'||event==='setFeedback'){
   if(this.controller!=='Encoder')return false;
   if(event==='setFeedbackLayout'){
    if(typeof payload.layout!=='string'||!payload.layout)throw Error('Invalid encoder layout');
    this.layout=payload.layout;this.feedback=Object.create(null);return true;
   }
   // D200X has one shared wide screen, not a Stream Deck touch strip.
   // Retain official field values; project title/value/icon only in this phase.
   if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('Invalid encoder feedback');
   for(const [key,entry] of Object.entries(payload)){
    if(!['title','value','icon','indicator'].includes(key))continue;
    const previous=this.feedback[key]||{};
    const update=entry&&typeof entry==='object'&&!Array.isArray(entry)?entry:{value:entry};
    const next={...previous};
    if(typeof update.enabled==='boolean')next.enabled=update.enabled;
    if(Object.prototype.hasOwnProperty.call(update,'value')){
     if(key==='icon')next.value=typeof update.value==='string'&&update.value?manifestImage(this.root,update.value.startsWith('data:')?null:update.value)?.data??(update.value.startsWith('data:')?dataImage(update.value).data:null):null;
     else if(typeof update.value==='string'||typeof update.value==='number'&&Number.isFinite(update.value))next.value=update.value;
    }
    this.feedback[key]=next;
   }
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
   const field=k=>this.feedback[k]?.enabled===false?undefined:this.feedback[k]?.value;
   const title=field('title')??software.title??'',value=field('value')??field('indicator');
   const text=[String(title),value===undefined?'':String(value)].filter(Boolean).join(' · ');
   const icon=field('icon')??software.image;
   return {...software,hardware,layout:'$UA1',originalLayout:this.layout,feedback:{title:{text},icon:{image:icon}}};
  }
  return {...software,hardware};
 }
}
module.exports={ElgatoFrames,manifestImage};
