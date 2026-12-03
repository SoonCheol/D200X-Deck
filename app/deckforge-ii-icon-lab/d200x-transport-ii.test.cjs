'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {Deck}=require('./d200x-hid-ii.cjs'),{D200XTransport}=require('./d200x-transport-ii.cjs'),W=require('./d200x-wire-ii.cjs');
const iface={vendorId:0x2207,productId:0x0019,usagePage:12,usage:1,path:'hid-test'};
const turn=()=>new Promise(r=>setImmediate(r));
class Handle extends EventEmitter{
 constructor(){super();this.writes=[];this.closed=0;this.active=0;this.max=0;this.bad=false;}
 async write(a){this.active++;this.max=Math.max(this.active,this.max);await turn();this.writes.push(Buffer.from(a));this.active--;return this.bad?1:a.length;}
 async close(){this.closed++;}
}
function fixture(){
 const h=new Handle();let opens=0;
 const deck=new Deck({platform:'win32',hid:{devicesAsync:async()=>[iface],HIDAsync:{open:async p=>{assert.equal(p,iface.path);opens++;return h;}}}});
 return {h,deck,opens:()=>opens};
}
test('HID handshake, one open, report length and physical input mapping',async()=>{const {h,deck,opens}=fixture();assert.deepEqual(await Promise.all([deck.connectAsync(),deck.connectAsync()]),[true,true]);assert.equal(opens(),1);assert.deepEqual(h.writes.map(b=>b.readUInt16BE(3)),[2,3]);assert.ok(h.writes.every(b=>b.length===1025));let event;deck.on('key',e=>event=e);h.emit('data',W.report(W.packet(0x0101,Buffer.from([0,19,2,5]))));assert.deepEqual(event,{kind:2,index:18,state:5});await deck.disconnect();assert.equal(h.closed,1);});
test('multi-packet transfers and brightness writes cannot overlap',async()=>{const {h,deck}=fixture();await deck.connectAsync();await Promise.all([deck.pushPage(Buffer.alloc(2250,42)),deck.setBrightness(80),deck.pushKey(Buffer.alloc(1100,33))]);assert.equal(h.max,1);assert.equal(h.writes.length,8);assert.equal(h.writes[2].readUInt16BE(3),1);assert.equal(h.writes[5].readUInt16BE(3),10);assert.equal(h.writes[6].readUInt16BE(3),13);await deck.disconnect();});
test('short write closes failed handle, rejects queued commands',async()=>{const {h,deck}=fixture();await deck.connectAsync();h.bad=true;const results=await Promise.allSettled([deck.setBrightness(70),deck.setBrightness(80)]);assert.deepEqual(results.map(r=>r.status),['rejected','rejected']);await deck.closing;assert.equal(h.closed,1);assert.equal(deck.connected,false);assert.equal(h.writes.length,3);});
test('detach during asynchronous open closes late handle',async()=>{const h=new Handle();let release;const deck=new Deck({platform:'win32',hid:{devicesAsync:async()=>[iface],HIDAsync:{open:()=>new Promise(r=>release=r)}}});const opening=deck.connectAsync();await turn();await deck.disconnect();release(h);assert.equal(await opening,false);assert.equal(h.closed,1);assert.equal(h.writes.length,0);});
test('keyboard-only and ambiguous interfaces never open',async()=>{for(const devices of [[{...iface,usagePage:1}],[iface,{...iface,path:'other'}]]){const deck=new Deck({platform:'win32',hid:{devicesAsync:async()=>devices,HIDAsync:{open:()=>{throw Error('must not open');}}}});await assert.rejects(deck.connectAsync(),/interface/i);}});
test('unknown stats are not fabricated',async()=>{const {h,deck}=fixture();await deck.connectAsync();await assert.rejects(deck.setWideMode('stats'),/통계/);assert.equal(h.writes.length,2);await deck.disconnect();});
class Fake extends EventEmitter{
 constructor(){super();this.connected=false;this.ops=[];}
 async connectAsync(){this.connected=true;this.emit('status',{connected:true});return true;}
 disconnect(){this.connected=false;this.emit('status',{connected:false});}
 async setWideMode(m){this.ops.push(['wide',m]);}
 async pushPage(b){this.ops.push(['page',b.toString()]);}
 async pushKey(b){this.ops.push(['key',b.toString()]);}
 async setBrightness(n){this.ops.push(['brightness',n]);}
 async setSleepTime(n){this.ops.push(['sleep',n]);}
}
const frame=(n=0)=>Array.from({length:14},(_,index)=>({index,png:Buffer.from([index,index===0?n:0]),format:'png'}));
function scheduler(overrides={}){
 const deck=new Fake(),t=new D200XTransport({deck,buildPage:async a=>Buffer.from('page:'+a[0].png[1]),buildKeyUpdate:async a=>Buffer.from('key:'+a.index+':'+a.png[1]),...overrides});
 const events=[];t.on('synced',v=>events.push(v));return {deck,t,events,flush:async()=>{while(t.pump)await t.pump.catch(()=>{}).then(turn);}};
}
test('first page then changed key, duplicate skipped and page token forces full',async()=>{const {deck,t,events,flush}=scheduler();await t.start();t.schedule(frame(),'blank',false,'a');await flush();t.schedule(frame(),'blank',false,'a');await flush();t.schedule(frame(1),'blank',false,'a');await flush();t.schedule(frame(1),'blank',false,'b');await flush();assert.deepEqual(deck.ops,[['wide','blank'],['page','page:0'],['wide','blank'],['key','key:0:1'],['wide','blank'],['page','page:1'],['wide','blank']]);assert.equal(events.at(-1).pageToken,'b');t.stop();});
test('coalesces stale prepared page, only latest page acknowledged',async()=>{let release;const {deck,t,events,flush}=scheduler({buildPage:a=>a[0].png[1]===0?new Promise(r=>release=r):Promise.resolve(Buffer.from('latest'))});await t.start();t.schedule(frame(),'blank',false,'old');t.schedule(frame(1),'blank',false,'new');release(Buffer.from('stale'));await flush();assert.deepEqual(deck.ops.filter(a=>a[0]==='page'),[['page','latest']]);assert.deepEqual(events.map(e=>e.pageToken),['new']);t.stop();});
test('oversize incremental image falls back to full page, never truncates',async()=>{const {deck,t,flush}=scheduler({buildKeyUpdate:async()=>Buffer.alloc(65537,1)});await t.start();t.schedule(frame(),'blank',false,'a');await flush();t.schedule(frame(1),'blank',false,'a');await flush();assert.equal(deck.ops.filter(a=>a[0]==='page').length,2);assert.equal(deck.ops.filter(a=>a[0]==='key').length,0);t.stop();});
test('suspended input discards held press and later release',async()=>{const {deck,t,flush}=scheduler();await t.start();const keys=[];t.on('key',e=>keys.push(e));deck.emit('key',{kind:1,index:0,pressed:true});t.schedule(frame(),'blank',false,'a');await flush();deck.emit('key',{kind:1,index:0,pressed:false});assert.equal(keys.length,0);deck.emit('key',{kind:1,index:0,pressed:true});assert.equal(keys.length,1);t.stop();});
test('write failure leaves input suspended and no false sync',async()=>{const {deck,t,events,flush}=scheduler();deck.pushPage=async()=>{throw Error('write failure');};const errors=[];t.on('error-message',e=>errors.push(e));await t.start();t.schedule(frame(),'blank',false,'a');await flush();assert.equal(t.inputSuspended,true);assert.deepEqual(events,[]);assert.deepEqual(errors,['write failure']);t.stop();});
test('absolute brightness before relative adjustment and serialized steps',async()=>{const {deck,t}=scheduler();await t.start();await assert.rejects(t.adjustBrightness(1,2),/기준값/);await t.setSafeBrightness(90);assert.deepEqual(await Promise.all([t.adjustBrightness(1,5),t.adjustBrightness(1,10)]),[95,100]);assert.deepEqual(deck.ops,[['brightness',90],['brightness',95],['brightness',100]]);t.stop();});
test('sleep wakes once and suppresses wake press/release',async()=>{const {deck,t,flush}=scheduler();await t.start();t.schedule(frame(),'blank',false,'a');await flush();const keys=[];t.on('key',e=>keys.push(e));await t.sleepDisplay();deck.emit('key',{kind:1,index:0,pressed:true});await t.wakeTask;await flush();deck.emit('key',{kind:1,index:0,pressed:false});assert.deepEqual(deck.ops.slice(3),[['sleep',1],['sleep',0],['wide','blank'],['page','page:0'],['wide','blank']]);assert.deepEqual(keys,[]);assert.equal(t.inputSuspended,false);deck.emit('key',{kind:1,index:0,pressed:true});assert.equal(keys.length,1);t.stop();});
