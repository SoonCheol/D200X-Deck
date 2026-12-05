'use strict';
const {GIFEncoder,quantize,applyPalette}=require('gifenc');
const {randomUUID}=require('node:crypto');
const SIDE=196,SIZE=SIDE*SIDE*4;
function rgba(v){if(!(v instanceof Uint8Array)||v.byteLength!==SIZE)throw Error('invalid RGBA');return v;}
// Compare the actual palette indices, not source RGBA, so the displayed
// pixels are exactly the same as the previous full-frame GIF encoder.
function changedRect(prev,next){
 let x0=SIDE,y0=SIDE,x1=-1,y1=-1;
 for(let y=0;y<SIDE;y++)for(let x=0;x<SIDE;x++){
  const i=y*SIDE+x;if(prev[i]===next[i])continue;
  if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
 }
 if(x1<0)return {x:0,y:0,w:1,h:1};
 return {x:x0,y:y0,w:x1-x0+1,h:y1-y0+1};
}
function crop(indices,{x,y,w,h}){
 const pixels=new Uint8Array(w*h);
 for(let j=0;j<h;j++)pixels.set(indices.subarray((y+j)*SIDE+x,(y+j)*SIDE+x+w),j*w);
 return pixels;
}
function createMarqueeEncoder(log=()=>{}){
 let job=null;
 function start(base,sample,count,meta={}){
  if(!Number.isSafeInteger(count)||count<2)throw Error('invalid frame count');
  const colors=new Uint8Array(SIZE*2);colors.set(rgba(base));colors.set(rgba(sample),SIZE);
  const type=typeof meta?.type==='string'?meta.type.slice(0,80):'';
  const slot=Number.isInteger(meta?.slot)&&meta.slot>=1&&meta.slot<=13?meta.slot:null;
  const haState=['on','off','unknown'].includes(meta?.haState)?meta.haState:null;
  // Trial: share the existing HA opaque-delta encoder with multi-repository GitHub only.
  const diagnostic=/^marquee-test-0[1-9]$/.test(type)?meta?.diagnosticMode:null;
  const delta=type==='ha-toggle'||type==='github-multi'||diagnostic==='delta';
  const paletteSize=diagnostic==='light'||(type==='github-multi'&&meta?.paletteSize===64)?64:256;
  const id=randomUUID();job={id,count,written:0,palette:quantize(colors,paletteSize,{format:'rgb565'}),gif:GIFEncoder(),at:Date.now(),delta,prev:null,patches:[],encodedPixels:0,type,slot,haState};
  return id;
 }
 function abort(id){if(job?.id===id){job=null;return true;}return false;}
 function append(id,frames){
  if(job?.id!==id||!Array.isArray(frames)||!frames.length||frames.length>8||job.written+frames.length>job.count)throw Error('invalid GIF chunk');
  try{
   for(const frame of frames){
    const next=applyPalette(rgba(frame),job.palette,'rgb565'),first=job.written===0;
    // Full opaque first frame and opaque rectangular updates with disposal 1.
    // No transparency, palette reduction or frame skipping; first frame
    // restores the whole screen at the beginning of every loop.
    const rect=job.delta&&!first?changedRect(job.prev,next):{x:0,y:0,w:SIDE,h:SIDE};
    const full=rect.w===SIDE&&rect.h===SIDE;
    if(job.delta&&!first&&!full){
     // gifenc 1.0.3 writes an 8-byte GCE then image descriptor with origin 0,0.
     // Patch the two origin fields on the finalized copy, after verifying
     // the descriptor, rather than depending on the mutable stream buffer.
     job.patches.push({at:job.gif.bytesView().length+8,...rect});
    }
    job.gif.writeFrame(full?next:crop(next,rect),rect.w,rect.h,{...(first?{palette:job.palette,repeat:0}:{}),delay:100,dispose:1});
    if(job.delta)job.prev=next;
    job.encodedPixels+=rect.w*rect.h;job.written++;
   }
   return job.written;
  }catch(e){abort(id);throw e;}
 }
 function finish(id){
  if(job?.id!==id||job.written!==job.count)throw Error('incomplete GIF');
  const done=job;job=null;done.gif.finish();const bytes=Buffer.from(done.gif.bytes());
  for(const {at,x,y,w,h} of done.patches){
   if(at<8||at+10>bytes.length||bytes[at-8]!==0x21||bytes[at-7]!==0xf9||bytes[at-6]!==4||bytes[at-1]!==0||bytes[at]!==0x2c||bytes.readUInt16LE(at+1)!==0||bytes.readUInt16LE(at+3)!==0||bytes.readUInt16LE(at+5)!==w||bytes.readUInt16LE(at+7)!==h)throw Error('Unexpected GIF image descriptor');
   bytes.writeUInt16LE(x,at+1);bytes.writeUInt16LE(y,at+3);
  }
  log('marquee-gif',{slot:done.slot,actionType:done.type,haState:done.haState,encoding:done.delta?'opaque-delta':'full',colors:done.palette.length,frames:done.count,delay:100,bytes:bytes.length,deltaFrames:done.patches.length,encodedPixels:done.encodedPixels,fullPixels:done.count*SIDE*SIDE,ms:Date.now()-done.at});
  return bytes.toString('base64');
 }
 return {start,append,finish,abort,clear:()=>{job=null;}};
}
module.exports={createMarqueeEncoder,changedRect};
