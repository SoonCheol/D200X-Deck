'use strict';
const {GIFEncoder,quantize,applyPalette}=require('gifenc');
const {randomUUID}=require('node:crypto');
const SIZE=196*196*4;
function rgba(v){if(!(v instanceof Uint8Array)||v.byteLength!==SIZE)throw Error('invalid RGBA');return v;}
function createMarqueeEncoder(log=()=>{}){
 let job=null;
 function start(base,sample,count){
  if(!Number.isSafeInteger(count)||count<2)throw Error('invalid frame count');
  const colors=new Uint8Array(SIZE*2);colors.set(rgba(base));colors.set(rgba(sample),SIZE);
  const id=randomUUID();job={id,count,written:0,palette:quantize(colors,256,{format:'rgb565'}),gif:GIFEncoder(),at:Date.now()};
  return id;
 }
 function abort(id){if(job?.id===id){job=null;return true;}return false;}
 function append(id,frames){
  if(job?.id!==id||!Array.isArray(frames)||!frames.length||frames.length>8||job.written+frames.length>job.count)throw Error('invalid GIF chunk');
  try{for(const frame of frames){job.gif.writeFrame(applyPalette(rgba(frame),job.palette,'rgb565'),196,196,{...(job.written===0?{palette:job.palette,repeat:0}:{}),delay:100,dispose:1});job.written++;}return job.written;}catch(e){abort(id);throw e;}
 }
 function finish(id){if(job?.id!==id||job.written!==job.count)throw Error('incomplete GIF');const done=job;job=null;done.gif.finish();const bytes=Buffer.from(done.gif.bytes());log('marquee-gif',{frames:done.count,delay:100,bytes:bytes.length,ms:Date.now()-done.at});return bytes.toString('base64');}
 return {start,append,finish,abort,clear:()=>{job=null;}};
}
module.exports={createMarqueeEncoder};
