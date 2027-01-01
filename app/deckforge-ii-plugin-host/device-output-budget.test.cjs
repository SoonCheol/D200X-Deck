'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createDeviceOutput,gifInfo}=require('./device-output.cjs');
const {STANDARD_GIF_LIMIT:LIMIT}=require('../deckforge-ii-icon-lab/gif-budget-ii.js');
// Valid one-frame GIF, padded with GIF comment blocks to an exact byte size.
function gif(size,width=196){
 const base=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==','base64');
 base.writeUInt16LE(width,6);base.writeUInt16LE(196,8);
 if(!size)return base;
 const remaining=size-base.length-3,blocks=[];
 let left=remaining;
 while(left>0){const n=Math.min(255,left-1);if(n<1)throw Error('Invalid padded size');blocks.push(Buffer.from([n]),Buffer.alloc(n,65));left-=n+1;}
 return Buffer.concat([base.subarray(0,-1),Buffer.from([0x21,0xfe]),...blocks,Buffer.from([0,0x3b])]);
}
const png=Buffer.alloc(24);Buffer.from('89504e470d0a1a0a','hex').copy(png);png.writeUInt32BE(196,16);png.writeUInt32BE(196,20);
function frame(bytes,title=''){return {active:true,image:'data:image/gif;base64,'+bytes.toString('base64'),showTitle:!!title,title};}
function harness(encoded){
 const events=[],staticCalls=[];let writes=0,decodes=0;
 const output=createDeviceOutput({renderStatic:async args=>{staticCalls.push(args);return png.toString('base64');},decodeGif:async(args,consume)=>{decodes++;for(let i=0;i<args.frameCount;i++)consume(new Uint8Array(196*196*4));},encoder:{GIFEncoder:()=>({writeFrame(){writes++;},finish(){},bytes(){return encoded;}}),quantize:()=>[],applyPalette:()=>new Uint8Array(196*196)},log:(event,data)=>events.push({event,...data})});
 return {output,events,staticCalls,counts:()=>({writes,decodes})};
}
test('original GIF preserves exact bytes through inclusive device budget',async()=>{
 const h=harness();
 for(const n of [LIMIT-1,LIMIT]){const bytes=gif(n),value=await h.output.prepare(frame(bytes),0);assert.equal(gifInfo(bytes).width,196);assert.equal(value.format,'gif');assert.deepEqual(Buffer.from(value.png,'base64'),bytes);}
 assert.equal(h.staticCalls.length,0);assert.deepEqual(h.counts(),{writes:0,decodes:0});
});
test('oversized original falls back only for its slot and caches result',async()=>{
 const h=harness(),source=gif(LIMIT+1),bad=frame(source);
 const result=await h.output.prepare(bad,0);assert.equal(result.format,'png');assert.equal(await h.output.prepare(bad,0),result);
 assert.equal(h.staticCalls.length,1);assert.equal(h.staticCalls[0].image,bad.image);assert.equal(h.events.filter(e=>e.event==='external-gif-budget-fallback').length,1);
 assert.deepEqual(h.events[0],{event:'external-gif-budget-fallback',index:0,sourceBytes:LIMIT+1,outputBytes:LIMIT+1,limit:LIMIT,stage:'original'});
 const other=gif(LIMIT);assert.deepEqual(Buffer.from((await h.output.prepare(frame(other),1)).png,'base64'),other);
 assert.deepEqual(h.counts(),{writes:0,decodes:0});
});
test('composed GIF exact boundary and oversized output preserve source and title',async()=>{
 const input=frame(gif(undefined,128),'Title');
 for(const n of [LIMIT,LIMIT+1]){const h=harness(gif(n));const value=await h.output.prepare(input,2);
 assert.equal(value.format,n===LIMIT?'gif':'png');assert.deepEqual(h.counts(),{writes:1,decodes:1});
 if(n===LIMIT){assert.equal(h.staticCalls.length,0);assert.equal(Buffer.from(value.png,'base64').length,n);}
 else{assert.equal(h.staticCalls.length,1);assert.equal(h.staticCalls[0].image,input.image);assert.equal(h.staticCalls[0].title,'Title');assert.equal(h.events.at(-1).stage,'composed');assert.equal(h.events.at(-1).outputBytes,n);}
 }
});
