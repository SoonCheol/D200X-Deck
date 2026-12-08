'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const Module=require('node:module'),{EventEmitter}=require('node:events');
const stage=process.env.DF_II_WIRE_STAGE?path.resolve(process.env.DF_II_WIRE_STAGE):null;
const root=stage||__dirname;
const W=require(path.join(root,'d200x-wire-ii.cjs'));
const A=require(path.join(root,'d200x-wire-adapter-ii.cjs'));
const P=require('../lib/protocol.js');
function oldReports(command,body){return P.splitReports(P.encodeFrame(command>>8,command&255,body));}
function fixture(n){const b=Buffer.alloc(n);for(let i=0;i<n;i++)b[i]=(i*131+17)&255;return b;}
const keyboard={vendorId:0x2207,productId:0x19,path:'keyboard',interface:1,usagePage:1,usage:6};
const consumer={...keyboard,path:'consumer',interface:0,usagePage:12,usage:1};
test('source/staged reports exactly match legacy bytes for PAGE, KEY and controls',()=>{
 for(const cmd of [W.COMMAND.PAGE,W.COMMAND.KEY])for(const n of [0,1,1015,1016,1017,2039,2040,2041,65535,65536,65537,299999,300000,300001,1048577]){
  const b=fixture(n);
  for(const marker of [0,0x7c,0xff]){for(let at=1016;at<n;at+=1024)b[at]=marker;assert.deepEqual(A.reports(cmd>>8,cmd&255,b),oldReports(cmd,b));}
 }
 const cases=[[3,Buffer.alloc(0)],[6,Buffer.from('2|0|0|00:00:00|0')],[6,P.clockPayload(new Date(2026,0,1,12,34,56))],[6,Buffer.from('0|1|2|12:34:56|3|24H|')],[11,Buffer.from('{"size":12}')],[11,fixture(2041)]];
 for(let n=0;n<=100;n++)cases.push([10,Buffer.from(String(n))]);
 for(const n of [0,1,30,60,300,600,86400])cases.push([26,Buffer.from(String(n))]);
 for(const [cmd,body] of cases)assert.deepEqual(A.reports(cmd>>8,cmd&255,body),oldReports(cmd,body));
});
test('raw receive compatibility with full, short, empty, unknown and invalid frames',()=>{
 for(const cmd of [0x0101,0x0102,0x0303,0x030a,0x9999])for(const n of [0,1,3,4,10,1016]){
  const b=W.packet(cmd,fixture(n)),short=b.subarray(0,8+n);
  for(const raw of [short,b,Buffer.concat([Buffer.from([0]),short]),W.report(b)])assert.deepEqual(A.decodeFrame(raw),P.decodeReport(raw[0]===0?raw.subarray(1):raw)||P.decodeReport(raw));
  if(n)assert.equal(A.decodeFrame(short.subarray(0,short.length-1)),null);
 }
 for(const b of [Buffer.alloc(0),Buffer.alloc(7),Buffer.alloc(1024),Buffer.from([1,2,3,4,5,6,7,8])])assert.equal(A.decodeFrame(b),null);
});
test('selector matches measured Windows keyboard and consumer layout; fails closed',()=>{
 assert.equal(A.selectDevice([keyboard,consumer]),consumer);
 assert.equal(A.selectDevice([]),null);
 assert.throws(()=>A.selectDevice([keyboard]));
 assert.throws(()=>A.selectDevice([consumer,{...consumer,path:'second'}]));
});
if(stage){
 const source=fs.readFileSync(path.join(stage,'lib/deck.js'),'utf8');
 test('actual staged Deck uses II bridge and unchanged source session',()=>{
  assert.match(source,/IIWire\.reports\(cmd, proto, payload\)/);
  assert.match(source,/IIWire\.decodeFrame\(data\)/);
  assert.equal((source.match(/IIWire\.selectDevice\(devices\)/g)||[]).length,2);
  assert.doesNotMatch(source,/P\.splitReports\(P\.encodeFrame|P\.decodeReport\(/);
  assert.deepEqual(fs.readFileSync(path.join(stage,'d200x-wire-adapter-ii.cjs')),fs.readFileSync(path.join(__dirname,'d200x-wire-adapter-ii.cjs')));
  assert.deepEqual(fs.readFileSync(path.join(stage,'editor/transport.cjs')),fs.readFileSync(path.join(__dirname,'../deckforge-editor/transport.cjs')));
 });
 let devices=[keyboard,consumer],opened=[],history=[],failAt=-1,scans=0;
 class MockHID extends EventEmitter{
  constructor(p){super();assert.equal(p,'consumer');this.path=p;this.closed=false;opened.push(this);}
  write(b){assert.ok(!this.closed);assert.ok(Buffer.isBuffer(b));assert.equal(b.length,1025);if(failAt===history.length){failAt=-1;throw Error('mock write failure');}history.push(Buffer.from(b));return b.length;}
  close(){this.closed=true;}
 }
 const originalLoad=Module._load;let Deck,D200XTransport;
 try{
  Module._load=function(request,parent,isMain){
   if(request==='node-hid'&&parent?.filename===path.join(stage,'lib/deck.js'))return {HID:MockHID,devices:()=>{scans++;return devices;},devicesAsync:async()=>{scans++;return devices;}};
   if(request==='jszip'&&parent?.filename===path.join(stage,'lib/page.js'))return class UnusedZip{constructor(){throw Error('Unexpected real ZIP builder');}};
   return originalLoad.apply(this,arguments);
  };
  ({Deck}=require(path.join(stage,'lib/deck.js')));
  ({D200XTransport}=require(path.join(stage,'editor/transport.cjs')));
 }finally{Module._load=originalLoad;}
 function reset(){devices=[keyboard,consumer];opened=[];history=[];failAt=-1;scans=0;}
 function deckBlank(){const d=new Deck();d._wideMode='blank';d._clockMs=0;d.on('error',()=>{});return d;}
 function deliver(d,cmd,body,short=true,id=true){let b=W.packet(cmd,body);if(short)b=b.subarray(0,8+body.length);if(id)b=Buffer.concat([Buffer.from([0]),b]);d.device.emit('data',b);}
 function codes(){return history.filter(b=>b[1]===0x7c&&b[2]===0x7c).map(b=>b.readUInt16BE(3));}
 test('actual staged Deck sends via mock HID and preserves receive event shapes',async()=>{
  reset();const d=deckBlank();const keys=[],brightness=[],frames=[];d.on('key',v=>keys.push(v));d.on('brightness',v=>brightness.push(v));d.on('frame',v=>frames.push(v));
  try{
   assert.equal(Deck.find().path,'consumer');assert.equal(await d.connectAsync(),true);
   assert.deepEqual(codes(),[6,11,3]);assert.equal(opened.length,1);
   history=[];const large=fixture(300001);d.pushPage(large);d.pushKey(large);d.setBrightness(20);d.setSleepTime(1);
   const expected=[...oldReports(1,large),...oldReports(13,large),...oldReports(10,Buffer.from('20')),...oldReports(26,Buffer.from('1')),...oldReports(6,Buffer.from('2|0|0|00:00:00|0'))];
   assert.deepEqual(history,expected);
   for(const cmd of [0x0101,0x0102])for(const index of [0,13,14,15,16,17,18,19,20])for(let state=0;state<(index>=17&&index<=19?6:2);state++){
    const kind=2,flags=0x7c;deliver(d,cmd,Buffer.from([kind,index,flags,state]),true,state%2===0);
    const expected={kind,index,flags,state,pressed:state===1};if(index>=17&&index<=19){expected.knob=true;expected.gesture=['up','down','left','right','hold-left','hold-right'][state];}
    assert.deepEqual(keys.at(-1),expected);
   }
   deliver(d,0x0303,Buffer.from('{"name":"D200X"}\0'));deliver(d,0x0303,Buffer.from('{"serial":"test"}'));
   assert.equal(d.info.name,'D200X');assert.equal(d.info.serial,'test');assert.equal(d.info.path,'consumer');
   for(const n of [0,20,100,255])deliver(d,0x030a,Buffer.from([n]));
   assert.deepEqual(brightness,[0,20,100,255]);
   deliver(d,0x1234,Buffer.from([1,2,3]));assert.deepEqual(frames,[{cmd:0x12,proto:0x34,payload:Buffer.from([1,2,3])}]);
   const before=keys.length;d.device.emit('data',Buffer.from([0,0x7c,0x7c,1,1,4,0,0,0,1]));assert.equal(keys.length,before);
  }finally{d.disconnect();}
  assert.ok(opened.every(h=>h.closed));assert.ok(!codes().includes(2));
 });
 async function until(pred){for(let i=0;i<100;i++){if(pred())return;await new Promise(r=>setImmediate(r));}assert.fail('transport did not settle');}
 function images(){return Array.from({length:14},(_,index)=>({index,png:Buffer.from([index,0]),format:'png'}));}
 test('actual staged Transport preserves wide PAGE, large KEY, keepalive, sleep and wake gates',async()=>{
  reset();let now=100000;const d=deckBlank(),events=[],page=fixture(2041),key=fixture(300001);
  const t=new D200XTransport({deck:d,directImages:true,guardWakeInput:true,now:()=>now,buildPage:async()=>page,buildKeyUpdate:async()=>key});t.on('key',v=>events.push(v));
  const trace=[];require(path.join(stage,'sleep-trace-ii.cjs')).installSleepTrace(t,(kind,fields)=>trace.push({kind,...fields}),1);
  try{
   await t.connect();const a=images();history=[];t.schedule(a,'blank',false,'a');await until(()=>!t.inFlight&&!t.pending);
   assert.deepEqual(history,[...oldReports(6,Buffer.from('2|0|0|00:00:00|0')),...oldReports(1,page),...oldReports(6,Buffer.from('2|0|0|00:00:00|0'))]);assert.equal(t.inputSuspended,false);
   const b=a.map(v=>v.index===0?{...v,png:Buffer.from([0,1])}:v);history=[];t.schedule(b,'blank',false,'a');await until(()=>!t.inFlight&&!t.pending);assert.deepEqual(history,oldReports(13,key));
   const c=b.map(v=>v.index===13?{...v,png:Buffer.from([13,1])}:v);history=[];t.schedule(c,'blank',false,'a');await until(()=>!t.inFlight&&!t.pending);assert.deepEqual(codes(),[6,1,6]);
   assert.throws(()=>t.setSafeBrightness(19));assert.equal(t.setSafeBrightness(20),20);history=[];now+=4999;t.tick();assert.equal(history.length,0);now++;t.tick();assert.deepEqual(codes(),[10,6]);
   t.sleepDisplay();assert.equal(t.sleeping,true);assert.equal(t.inputSuspended,true);history=[];now+=5000;t.tick();assert.equal(history.length,0);
   d.device.emit('data',Buffer.from([0,0x7c,0x7c,1,1,4,0,0,0,1]));
   assert.equal(t.sleeping,true);assert.ok(trace.some(x=>x.event==='rx'&&x.decoded===false));
   const latest=c.map(v=>v.index===2?{...v,png:Buffer.from([2,9])}:v);t.schedule(latest,'blank',false,'latest');
   deliver(d,0x0101,Buffer.from([1,0,0,1]));assert.equal(events.length,0);
   await until(()=>!t.inFlight&&!t.pending);assert.equal(t.currentImages,latest);assert.equal(t.inputSuspended,false);assert.ok(codes().includes(1));assert.equal(t.sleeping,false);
   deliver(d,0x0101,Buffer.from([1,0,0,0]));assert.equal(events.length,0);deliver(d,0x0101,Buffer.from([1,0,0,1]));deliver(d,0x0101,Buffer.from([1,0,0,0]));assert.equal(events.length,2);
   history=[];d.setSleepTime(1);assert.equal(codes()[0],26);
   assert.ok(trace.some(x=>x.event==='tx-frame'&&x.proto===26&&x.secondsText==='1'&&x.head===history[0].subarray(0,16).toString('hex')));
   assert.ok(trace.some(x=>x.event==='tx-frame'&&x.proto===26&&x.secondsText==='0'));
   assert.ok(trace.some(x=>x.event==='deck-key'&&x.sleeping&&x.pressed));
   assert.ok(trace.some(x=>x.event==='wakeDisplay:before'&&x.sleeping));
   assert.ok(trace.some(x=>x.event==='completedSync:after'&&!x.inputSuspended));
   assert.ok(trace.some(x=>x.event==='transport-key'&&x.pressed));
   assert.ok(trace.every(x=>x.kind==='usb-sleep-trace'));
  }finally{t.stop();}
  assert.ok(opened.every(h=>h.closed));
 });
 test('actual staged Transport drops failed write and restores latest PAGE on four-second reconnect',async()=>{
  reset();let now=100000;const d=deckBlank(),page=fixture(2041),key=fixture(300001);
  const t=new D200XTransport({deck:d,directImages:true,guardWakeInput:true,now:()=>now,buildPage:async()=>page,buildKeyUpdate:async()=>key});
  try{
   await t.connect();const a=images();t.schedule(a,'blank',false,'a');await until(()=>!t.inFlight&&!t.pending);
   const b=a.map(v=>v.index===0?{...v,png:Buffer.from([0,2])}:v);
   failAt=history.length+1;t.schedule(b,'blank',false,'a');await until(()=>!t.inFlight);
   assert.equal(d.connected,false);assert.equal(opened[0].closed,true);assert.equal(t.pending,b);assert.equal(t.inputSuspended,true);
   now+=3999;t.tick();assert.equal(scans,1);history=[];now++;t.tick();await until(()=>d.connected&&!t.inFlight&&!t.pending&&!t.connecting);
   assert.equal(scans,2);assert.equal(opened.length,2);assert.equal(t.currentImages,b);assert.ok(codes().includes(1));assert.equal(t.inputSuspended,false);assert.ok(!codes().includes(13));
  }finally{t.stop();}
 });
}
