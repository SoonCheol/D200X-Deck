'use strict';
const {createHash}=require('node:crypto');
const SIDE=196;
// Device GIF budget, matching gif-budget-ii.js (decoded bytes, not Base64).
const STANDARD_GIF_LIMIT=300000;
function gifInfo(buf){
 if(buf.length<14||!/^GIF8[79]a$/.test(buf.subarray(0,6).toString()))throw Error('Invalid GIF header');
 const width=buf.readUInt16LE(6),height=buf.readUInt16LE(8);
 if(!width||!height)throw Error('Invalid GIF dimensions');
 let pos=13,delay=0,repeat=-1,ended=false;const delays=[];
 const take=n=>{if(pos+n>buf.length)throw Error('Truncated GIF');const b=buf.subarray(pos,pos+n);pos+=n;return b;};
 const byte=()=>take(1)[0];
 const table=packed=>{if(packed&128)take(3*(2**((packed&7)+1)));};
 const blocks=visit=>{for(;;){const n=byte();if(!n)break;const b=take(n);visit?.(b);}};
 table(buf[10]);
 while(pos<buf.length){
  const tag=byte();
  if(tag===0x3b){ended=true;break;}
  if(tag===0x21){
   const type=byte();
   if(type===0xf9){if(byte()!==4)throw Error('Invalid GIF control');const b=take(4);delay=b.readUInt16LE(1)*10;if(byte()!==0)throw Error('Invalid GIF control terminator');}
   else if(type===0xff){const n=byte(),app=take(n).toString('ascii');let first=true;blocks(b=>{if(first&&['NETSCAPE2.0','ANIMEXTS1.0'].includes(app)&&b.length===3&&b[0]===1)repeat=b.readUInt16LE(1);first=false;});}
   else {blocks();if(type===0x01)delay=0;}
  }else if(tag===0x2c){const d=take(9);table(d[8]);byte();blocks();delays.push(delay);delay=0;}
  else throw Error('Invalid GIF block');
 }
 if(!ended||!delays.length||pos!==buf.length)throw Error('Invalid GIF termination');
 return {width,height,delays,repeat};
}
function splitData(uri){
 const m=/^data:image\/(png|gif|jpeg|webp|svg\+xml);base64,([A-Za-z0-9+/]+={0,2})$/.exec(uri||'');
 if(!m)throw Error('Invalid normalized image');
 return {format:m[1],bytes:Buffer.from(m[2],'base64'),base64:m[2]};
}
function createDeviceOutput({renderStatic,decodeGif,encoder,log=()=>{}}){
 if(typeof renderStatic!=='function'||typeof decodeGif!=='function'||!encoder)throw Error('Shared raster callbacks and GIF encoder required');
 const {GIFEncoder,quantize,applyPalette}=encoder;
 // Cache only the last output of each slot; no frame-count or duration cap.
 const latest=new Map(),inflight=new Map();let generation=0;
 async function convert(frame,index){
  const title=frame.showTitle?frame.title||'':'',image=frame.image||null;
  if(image){
   const data=splitData(image);
   if(data.format==='gif'){
    const info=gifInfo(data.bytes);
    if(info.width===SIDE&&info.height===SIDE&&!title){
     if(data.bytes.length<=STANDARD_GIF_LIMIT)return {index,png:data.base64,format:'gif'};
     log('external-gif-budget-fallback',{index,sourceBytes:data.bytes.length,outputBytes:data.bytes.length,limit:STANDARD_GIF_LIMIT,stage:'original'});
    }else{
    const gif=GIFEncoder();let count=0;
    await decodeGif({image,title,width:SIDE,height:SIDE,frameCount:info.delays.length},rgba=>{
     if(!(rgba instanceof Uint8Array)||rgba.length!==SIDE*SIDE*4||count>=info.delays.length)throw Error('Invalid decoded GIF frame');
     const palette=quantize(rgba,256,{format:'rgb565'});
     gif.writeFrame(applyPalette(rgba,palette,'rgb565'),SIDE,SIDE,{palette,delay:info.delays[count],...(count===0?{repeat:info.repeat}:{}),dispose:1});count++;
    });
    if(count!==info.delays.length)throw Error('GIF frame count mismatch');
    gif.finish();const out=Buffer.from(gif.bytes()),check=gifInfo(out);
    if(check.repeat!==info.repeat||JSON.stringify(check.delays)!==JSON.stringify(info.delays))throw Error('GIF timing or repetition changed');
    log('external-gif-resize',{index,from:[info.width,info.height],frames:count,sourceBytes:data.bytes.length,outputBytes:out.length});
    if(out.length<=STANDARD_GIF_LIMIT)return {index,png:out.toString('base64'),format:'gif'};
    log('external-gif-budget-fallback',{index,sourceBytes:data.bytes.length,outputBytes:out.length,limit:STANDARD_GIF_LIMIT,stage:'composed'});
    }
   }
  }
  const png=await renderStatic({image,title,width:SIDE,height:SIDE});
  const data=Buffer.from(png,'base64');
  if(data.length<24||data.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||data.readUInt32BE(16)!==SIDE||data.readUInt32BE(20)!==SIDE)throw Error('Invalid static raster size');
  return {index,png,format:'png'};
 }
 async function prepare(frame,index){
  if(!frame||frame.active!==true||!Number.isInteger(index)||index<0||index>=13)throw Error('Expected active ordinary key frame');
  const signature=createHash('sha256').update(JSON.stringify([frame.image,frame.showTitle?frame.title:''])).digest('hex');
  if(latest.get(index)?.signature===signature)return latest.get(index).value;
  const k=index+':'+signature,existing=inflight.get(k);if(existing)return existing;
  const epoch=generation;
  const task=convert(frame,index).then(value=>{if(epoch===generation)latest.set(index,{signature,value});return value;}).finally(()=>{if(inflight.get(k)===task)inflight.delete(k);});
  inflight.set(k,task);return task;
 }
 return {prepare,clear(){generation++;latest.clear();inflight.clear();}};
}
module.exports={createDeviceOutput,gifInfo};
