'use strict';
// Official SDK statelist fields; file/manifest resolution belongs to a registered host.
function contextKey(v){
 if(!v||typeof v.uuid!=='string'||!v.uuid||typeof v.key!=='string'||!v.key||typeof v.actionid!=='string'||!v.actionid)throw Error('invalid SDK context');
 return JSON.stringify([v.uuid,v.key,v.actionid]);
}
function imageData(value,gif){
 if(typeof value!=='string')throw Error('missing SDK image');
 const match=/^data:image\/(png|gif|jpeg|webp);base64,([\s\S]*)$/i.exec(value);
 const payload=(match?match[2]:value).replace(/\s/g,'');
 if(!payload||!/^[A-Za-z0-9+/]+={0,2}$/.test(payload)||payload.length%4===1)throw Error('invalid image Base64');
 const bytes=Buffer.from(payload,'base64'),canonical=bytes.toString('base64');
 if(canonical.replace(/=+$/,'')!==payload.replace(/=+$/,''))throw Error('invalid image Base64');
 let mime;
 if(['GIF87a','GIF89a'].includes(bytes.toString('ascii',0,6)))mime='gif';
 else if(bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a')mime='png';
 else if(bytes.subarray(0,3).toString('hex')==='ffd8ff')mime='jpeg';
 else if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')mime='webp';
 if(!mime||(gif?mime!=='gif':mime==='gif')||(match&&match[1].toLowerCase()!==mime))throw Error('SDK image format mismatch');
 return 'data:image/'+mime+';base64,'+canonical;
}
function parseState(v){
 const context=contextKey(v),type=v.type,state={uuid:v.uuid,key:v.key,actionid:v.actionid,type,textData:typeof v.textData==='string'?v.textData:'',showtext:v.showtext===true};
 if(type===0){if(!Number.isInteger(v.state)||v.state<0)throw Error('invalid manifest state');state.state=v.state;}
 else if(type===1)state.data=imageData(v.data,false);
 else if(type===3)state.gifdata=imageData(v.gifdata,true);
 else if(type===2||type===4){const f=type===2?'path':'gifpath';if(typeof v[f]!=='string'||!v[f])throw Error('missing SDK image path');state[f]=v[f];}
 else throw Error('unsupported SDK state type: '+type);
 return {context,state};
}
function dispatchState(message,{lookup,apply,onError=()=>{}}){
 if(message?.cmd!=='state'||message.code!==undefined||!Array.isArray(message.param?.statelist))return 0;
 let count=0;
 for(const item of message.param.statelist){
  let context;
  try{context=contextKey(item);const target=lookup(context);if(!target)continue;apply(target,parseState(item).state,context);count++;}
  catch(error){onError(error,context);}
 }
 return count;
}
module.exports={contextKey,parseState,dispatchState};
