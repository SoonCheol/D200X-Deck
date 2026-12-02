'use strict';
const fs=require('node:fs'),path=require('node:path'),{EventEmitter}=require('node:events');
const key=c=>JSON.stringify([c.uuid,c.key,c.actionid]);
const identity=c=>({uuid:c.uuid,key:c.key,actionid:c.actionid});
function resolveImage(root,ref){
 if(typeof ref!=='string'||!ref)throw Error('Missing image path');
 // SDK / and ./ both designate the plugin root, not the drive root.
 const rel=ref.replace(/^\//,'');
 if(path.isAbsolute(rel)||/^[A-Za-z]:/.test(rel)||rel.includes('\0'))throw Error('Image path outside plugin');
 const file=fs.realpathSync(path.resolve(root,rel)),r=path.relative(root,file);
 if(!r||path.isAbsolute(r)||r==='..'||r.startsWith('..'+path.sep)||!fs.statSync(file).isFile())throw Error('Image path outside plugin');
 return file;
}
function bytesImage(bytes){
 const b=Buffer.from(bytes);let mime;
 if(['GIF87a','GIF89a'].includes(b.toString('ascii',0,6)))mime='gif';
 else if(b.subarray(0,8).toString('hex')==='89504e470d0a1a0a')mime='png';
 else if(b.subarray(0,3).toString('hex')==='ffd8ff')mime='jpeg';
 else if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')mime='webp';
 else if(/^(?:\uFEFF)?\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg(?:\s|\/?>)/i.test(b.toString('utf8',0,4096)))mime='svg+xml';
 else throw Error('Unsupported image format');
 return {data:'data:image/'+mime+';base64,'+b.toString('base64'),format:mime};
}
function dataImage(s){
 if(typeof s!=='string')throw Error('Missing image data');
 const m=/^data:image\/(png|gif|jpeg|webp|svg\+xml);base64,([\s\S]+)$/i.exec(s);
 const raw=(m?m[2]:s).replace(/\s/g,'');
 if(!raw||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw)||raw.length%4===1)throw Error('Invalid image Base64');
 const b=Buffer.from(raw,'base64');if(b.toString('base64').replace(/=+$/,'')!==raw.replace(/=+$/,''))throw Error('Invalid image Base64');
 const image=bytesImage(b);if(m&&m[1].toLowerCase()!==image.format)throw Error('Image MIME mismatch');return image;
}
const fileImage=(root,ref)=>bytesImage(fs.readFileSync(resolveImage(root,ref)));
function manifestImage(t,index){
 const states=t.action.States||[];
 if(!Number.isInteger(index)||index<0||(states.length&&index>=states.length))throw Error('Invalid manifest state index');
 const ref=states[index]?.Image||t.action.Icon;
 return ref?fileImage(t.root,ref):null;
}
function activeImage(t,index){return t.defaults.get(index)||manifestImage(t,index);}
function snapshot(t){return {plugin:t.plugin,context:t.context,active:t.active,state:t.state,image:t.image?.data??null,format:t.image?.format??null,title:t.title,showTitle:t.showTitle,layout:t.layout,feedback:structuredClone(t.feedback)};}
class VisualStore extends EventEmitter{
 constructor({host,parseState}){
  super();if(!host||typeof parseState!=='function')throw Error('Host and shared SDK parser required');
  this.host=host;this.parseState=parseState;this.items=new Map();
  const listeners={
   'context-mounted':v=>this.mount(v),
   'context-active':v=>{const t=this.items.get(key(v.context));if(t&&t.plugin===v.plugin){t.active=v.active;t.last=null;if(t.active)this.publish(t);}},
   'context-cleared':v=>{const k=key(v.context);if(this.items.get(k)?.plugin===v.plugin)this.items.delete(k);},
   'plugin-stopped':uuid=>{for(const [k,t] of this.items)if(t.plugin===uuid)this.items.delete(k);},
   visual:v=>this.receive(v)
  };
  this.listeners=Object.entries(listeners);for(const [event,fn] of this.listeners)host.on(event,fn);
 }
 diagnostic(plugin,context,error){this.emit('diagnostic',{plugin,context,message:error.message});}
 mount({plugin,context,root,action}){
  const t={plugin,context:identity(context),root,action,active:true,state:action.state??0,image:null,title:'',showTitle:false,layout:action.Encoder?.layout||null,feedback:{},defaults:new Map(),temporary:false,last:null};
  try{t.image=manifestImage(t,t.state);}catch(e){this.diagnostic(plugin,context,e);}
  this.items.set(key(context),t);this.publish(t);
 }
 get(context){const t=this.items.get(key(context));return t?snapshot(t):null;}
 publish(t){
  if(!t.active)return;
  const next=snapshot(t),prev=t.last;
  if(prev&&prev.image===next.image&&prev.state===next.state&&prev.title===next.title&&prev.showTitle===next.showTitle&&prev.layout===next.layout&&JSON.stringify(prev.feedback)===JSON.stringify(next.feedback))return;
  t.last=next;this.emit('frame',structuredClone(next));
 }
 receive({plugin,message:m}){
  const entries=m.cmd==='state'?m.param?.statelist||[]:[['setState','setImage','setTitle'].includes(m.cmd)?m.param:m];
  for(const v of entries){
   if(!v)continue;const t=this.items.get(key(v));if(!t||t.plugin!==plugin)continue;
   try{this.apply(t,m.cmd,v);this.publish(t);}catch(e){this.diagnostic(plugin,t.context,e);}
  }
 }
 apply(t,cmd,v){
  if(cmd==='state'){
   const {state:s}=this.parseState(v);let image,nextState=t.state;
   if(s.type===0){nextState=s.state;image=activeImage(t,nextState);}
   else if(s.type===1||s.type===3)image=dataImage(s.data||s.gifdata);
   else image=fileImage(t.root,s.path||s.gifpath);
   if(image&&(s.type===4&&image.format!=='gif'||s.type===2&&image.format==='gif'))throw Error('Legacy image format mismatch');
   t.image=image;t.state=nextState;t.temporary=s.type!==0;t.title=s.textData;t.showTitle=s.showtext;return;
  }
  if(cmd==='setTitle'){
   if(typeof v.text!=='string')throw Error('Invalid title');
   t.title=v.text;t.showTitle=!!v.text;return;
  }
  if(cmd==='setState'){
   const image=activeImage(t,v.state);t.state=v.state;t.image=image;t.temporary=false;return;
  }
  if(cmd==='setImage'){
   if(v.clear===true){const image=manifestImage(t,t.state);t.defaults.clear();t.temporary=false;t.image=image;return;}
   const icons=Array.isArray(v.icons)?v.icons:[v.icons];
   if(!icons.length||icons.some(x=>!x||typeof x!=='object'))throw Error('Invalid image list');
   const defaults=new Map(t.defaults);let image=t.image,temp=t.temporary;
   for(const icon of icons){
    const source=icon.source||'path',index=icon.state??t.state;
    if(!Number.isInteger(index)||index<0||((t.action.States||[]).length&&index>=t.action.States.length))throw Error('Invalid image state');
    const resolved=source==='path'?fileImage(t.root,icon.path):source==='base64'?dataImage(icon.base64):source==='clear'?null:null;
    if(!['path','base64','clear'].includes(source))throw Error('Unverified setImage source: '+source);
    if(v.isDefault===true){
     if(resolved)defaults.set(index,resolved);else defaults.delete(index);
     if(index===t.state&&!temp)image=defaults.get(index)||manifestImage(t,index);
    }else if(index===t.state){image=resolved||defaults.get(index)||manifestImage(t,index);temp=!!resolved;}
   }
   t.defaults=defaults;t.image=image;t.temporary=temp;return;
  }
  if(cmd==='setFeedbackLayout'){
   if(typeof v.layout!=='string'||!v.layout.startsWith('$UA'))throw Error('Unsupported encoder layout');
   t.layout=v.layout;t.feedback={};return;
  }
  if(cmd==='setFeedback'){
   if(!v.layout||typeof v.layout!=='object'||Array.isArray(v.layout))throw Error('Invalid encoder feedback');
   const feedback={...t.feedback};
   for(const [name,element] of Object.entries(v.layout)){
    if(!element||typeof element!=='object'||Array.isArray(element))throw Error('Invalid feedback element');
    const item=structuredClone(element);
    if(name==='icon'&&typeof item.value==='string'&&item.value)item.image=fileImage(t.root,item.value).data;
    Object.defineProperty(feedback,name,{value:{...feedback[name],...item},enumerable:true,writable:true,configurable:true});
   }
   t.feedback=feedback;return;
  }
  if(cmd==='showAlert'){this.emit('alert',{plugin:t.plugin,context:t.context});return;}
 }
 close(){for(const [event,fn] of this.listeners)this.host.off(event,fn);this.items.clear();}
}
module.exports={VisualStore,resolveImage,fileImage,dataImage};
