'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=path.join(__dirname,'d200x-wire-ii.cjs');
const staged=process.env.DF_II_WIRE_STAGE?path.resolve(process.env.DF_II_WIRE_STAGE,'d200x-wire-ii.cjs'):source;
const {PACKET_SIZE,HEADER_SIZE,HEAD_PAYLOAD,MAGIC,COMMAND,RESPONSE,packet,report,transfer,cleanBoundaries,brightness,sleep,input,interfacePath}=require(staged);
function payload(bytes){return bytes.subarray(8,8+bytes.readUInt32LE(4));}
function both(bytes,expected){assert.deepEqual(input(bytes),expected);assert.deepEqual(input(report(bytes)),expected);}
test('constants and little-endian length / big-endian command',()=>{
 assert.deepEqual([PACKET_SIZE,HEADER_SIZE,HEAD_PAYLOAD,MAGIC],[1024,8,1016,0x7c7c]);
 assert.deepEqual(COMMAND,{PAGE:1,INPUT_ENABLE:2,INFO:3,WIDE:6,BRIGHTNESS:10,LABEL_STYLE:11,KEY:13,SLEEP:26});
 assert.deepEqual(RESPONSE,{KEY:0x0101,DIAL:0x0102,INFO:0x0303,BRIGHTNESS:0x030a});
 const b=packet(0x1234,Buffer.from([0x55]),0x12345678);assert.equal(b.length,1024);assert.equal(b.subarray(0,9).toString('hex'),'7c7c12347856341255');assert.ok(b.subarray(9).every(v=>v===0));
});
test('control commands and Windows report ID',()=>{
 for(const [command,hex] of [[COMMAND.INFO,'7c7c000300000000'],[COMMAND.INPUT_ENABLE,'7c7c000200000000']]){const b=packet(command);assert.equal(b.subarray(0,8).toString('hex'),hex);const r=report(b);assert.equal(r.length,1025);assert.equal(r[0],0);assert.deepEqual(r.subarray(1),b);}
 for(const [command,body] of [[COMMAND.WIDE,'2|0|0|00:00:00|0'],[COMMAND.LABEL_STYLE,'{"size":12}']])assert.equal(payload(packet(command,Buffer.from(body))).toString(),body);
});
test('invalid packet and report arguments',()=>{
 for(const cmd of [-1,65536,1.5,'1',NaN])assert.throws(()=>packet(cmd));
 for(const b of [null,'x',new Uint8Array(1),Buffer.alloc(1017)])assert.throws(()=>packet(1,b));
 for(const n of [-1,0,1.5,0x100000000])assert.throws(()=>packet(1,Buffer.from([1]),n));
 assert.equal(packet(1,Buffer.alloc(0),0xffffffff).readUInt32LE(4),0xffffffff);
 for(const b of [null,Buffer.alloc(1023),Buffer.alloc(1025)])assert.throws(()=>report(b));
});
test('PAGE and KEY transfers preserve bytes and zero padding across exact boundaries',()=>{
 for(const cmd of [COMMAND.PAGE,COMMAND.KEY])for(const n of [1,1015,1016,1017,2039,2040,2041,65535,65536,65537,299999,300000,300001]){
  const b=Buffer.alloc(n);for(let i=0;i<n;i++)b[i]=(i*131+17)&255;const before=Buffer.from(b),frames=transfer(cmd,b);
  assert.equal(frames.length,Math.ceil((n+8)/1024));assert.equal(frames[0].readUInt16BE(2),cmd);assert.equal(frames[0].readUInt32LE(4),n);assert.ok(frames.every(f=>f.length===1024));
  const rebuilt=Buffer.concat([frames[0].subarray(8),...frames.slice(1)]);assert.deepEqual(rebuilt.subarray(0,n),before);assert.ok(rebuilt.subarray(n).every(v=>v===0));assert.deepEqual(b,before);
 }
});
test('diagnostic boundary checks never reject or mutate transfers',()=>{
 const b=Buffer.alloc(4000,1);assert.equal(cleanBoundaries(b),true);
 for(const at of [1016,2040,3064])for(const value of [0,0x7c]){b[at]=value;assert.equal(cleanBoundaries(b),false);for(const cmd of [COMMAND.PAGE,COMMAND.KEY]){const f=transfer(cmd,b);assert.deepEqual(Buffer.concat([f[0].subarray(8),...f.slice(1)]).subarray(0,b.length),b);}b[at]=1;}
 b[1015]=0;b[1017]=0x7c;assert.equal(cleanBoundaries(b),true);assert.equal(cleanBoundaries(Buffer.alloc(1016)),true);assert.equal(cleanBoundaries(Buffer.alloc(0)),false);assert.equal(cleanBoundaries('x'),false);
});
test('reject empty, wrong command or non-buffer transfers',()=>{for(const args of [[COMMAND.PAGE,Buffer.alloc(0)],[COMMAND.KEY,'x'],[COMMAND.INFO,Buffer.alloc(1)]])assert.throws(()=>transfer(...args));});
test('brightness ASCII all 101 values and invalid inputs',()=>{for(let n=0;n<=100;n++){const b=brightness(n);assert.equal(b.readUInt16BE(2),COMMAND.BRIGHTNESS);assert.equal(payload(b).toString(),String(n));}for(const n of [-1,101,1.5,'50',NaN,Infinity])assert.throws(()=>brightness(n));});
test('sleep ASCII zero, seconds and strict validation',()=>{for(const n of [0,1,60,3600,86400]){const b=sleep(n);assert.equal(b.readUInt16BE(2),COMMAND.SLEEP);assert.equal(payload(b).toString(),String(n));}for(const n of [-1,0.5,'60',Infinity,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>sleep(n));});
test('LCD and side keys preserve physical index and raw fields for both report forms',()=>{
 for(const cmd of [RESPONSE.KEY,RESPONSE.DIAL])for(const index of [...Array.from({length:14},(_,i)=>i),15,16])for(const state of [0,1])for(const kind of [0,1,2,255]){const flags=0x7c;both(packet(cmd,Buffer.from([kind,index,flags,state])),{type:'key',event:{kind,index,flags,state,pressed:state===1}});}
});
test('all knob states preserve physical index, pressed and held gestures',()=>{
 const gestures=['up','down','left','right','hold-left','hold-right'];for(const cmd of [RESPONSE.KEY,RESPONSE.DIAL])for(const index of [17,18,19])for(let state=0;state<6;state++){const kind=2,flags=9;both(packet(cmd,Buffer.from([kind,index,flags,state])),{type:'key',event:{kind,index,flags,state,pressed:state===1,knob:true,gesture:gestures[state]}});}
});
test('malformed frames, reserved index, invalid states and report ID fail closed',()=>{
 for(const b of [null,[],Buffer.alloc(8),Buffer.alloc(1023),Buffer.alloc(1024),Buffer.alloc(1026),packet(0x9999),packet(RESPONSE.KEY,Buffer.from([1,14,1,1])),packet(RESPONSE.KEY,Buffer.from([1,20,1,1])),packet(RESPONSE.KEY,Buffer.from([1,0,1,2])),packet(RESPONSE.DIAL,Buffer.from([2,17,1,6])),packet(RESPONSE.KEY,Buffer.from([1,0,1]))])assert.equal(input(b),null);
 const bad=packet(RESPONSE.KEY,Buffer.from([1,0,1,1]));bad.writeUInt32LE(1017,4);assert.equal(input(bad),null);const wrong=report(packet(RESPONSE.KEY,Buffer.from([1,0,1,1])));wrong[0]=1;assert.equal(input(wrong),null);
});
test('INFO null-terminated UTF-8 JSON object and malformed response',()=>{const info={name:'장치',serial:'TEST'},text=JSON.stringify(info);both(packet(RESPONSE.INFO,Buffer.from(text+'\0\0')),{type:'info',text,info});for(const s of ['','not json','null','[]','1'])both(packet(RESPONSE.INFO,Buffer.from(s)),null);});
test('brightness response preserves raw byte without guessing BCD conversion',()=>{for(const n of [0,50,100,0xff])both(packet(RESPONSE.BRIGHTNESS,Buffer.from([n])),{type:'brightness',value:n});both(packet(RESPONSE.BRIGHTNESS),null);});
test('HID interface selection permits exact consumer or interface zero; rejects ambiguity',()=>{
 const d={vendorId:0x2207,productId:0x0019,path:'consumer',usagePage:12,usage:1},fallback={vendorId:d.vendorId,productId:d.productId,path:'interface-zero',interface:0},keyboard={...d,path:'keyboard',usagePage:1,usage:6,interface:0},mouse={...keyboard,path:'mouse',usage:2};
 assert.equal(interfacePath([keyboard,mouse,d,{...d}]),d.path);assert.equal(interfacePath([keyboard,fallback]),fallback.path);
 for(const list of [null,[],[keyboard,mouse],[{...d,vendorId:0}],[{...d,productId:0}],[{...d,path:''}],[{...d,usage:2}],[d,{...d,path:'second'}],[d,fallback]])assert.throws(()=>interfacePath(list));
});
test('staged codec byte identity',()=>{assert.deepEqual(fs.readFileSync(staged),fs.readFileSync(source));});

test('valid short reports with and without zero ID keep payload and typed input',()=>{
 const body=Buffer.from([2,17,0x7c,5]);
 const full=packet(RESPONSE.DIAL,body),short=full.subarray(0,12);
 const expected={type:'key',event:{kind:2,index:17,flags:0x7c,state:5,pressed:false,knob:true,gesture:'hold-right'}};
 for(const b of [short,Buffer.concat([Buffer.from([0]),short]),full,report(full)])assert.deepEqual(input(b),expected);
 assert.equal(input(short.subarray(0,11)),null);
});
