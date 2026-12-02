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
 constructor(root,action,userTitle=''){
  this.root=root;this.action=action;this.state=0;
  this.defaults=(action.States||[]).map(s=>({image:manifestImage(root,s.Image||action.Icon),title:userTitle||s.Title||''}));
  if(!this.defaults.length)throw Error('Action state missing');
  this.software=this.defaults.map(v=>({...v}));this.hardware=this.defaults.map(v=>({...v}));
 }
 apply(event,payload={}){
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
  return {...frame(this.software[this.state]),hardware:frame(this.hardware[this.state])};
 }
}
module.exports={ElgatoFrames,manifestImage};
