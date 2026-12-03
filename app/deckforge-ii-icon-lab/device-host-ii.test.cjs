'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Zip=require('jszip');
const {createDeviceHost,TestDeck}=require('./device-host.cjs');
function png(w,h,marker=0){
 const b=Buffer.alloc(25);Buffer.from('89504e470d0a1a0a','hex').copy(b);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);b[24]=marker;return b.toString('base64');
}
const images=()=>Array.from({length:14},(_,index)=>({index,png:png(index===13?392:196,196),format:'png'}));
const wait=async fn=>{for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('Host test timeout');};
function fixture(extra={}){
 const events=[],deck=new TestDeck(),host=createDeviceHost({send:(n,v)=>events.push([n,v]),log:()=>{},...extra});return {events,deck,host};
}
test('production host loads independent transport and real ZIP, emits page token then delta',async()=>{
 const {host,deck,events}=fixture();await host.attach(deck);
 try{
  assert.equal(host.status().connected,true);assert.equal(host.status().inputSuspended,true);
  assert.equal(host.sync(images(),'blank',false,'p1'),true);
  await wait(()=>events.some(([n,v])=>n==='synced'&&v.pageToken==='p1'));
  assert.equal(deck.pages.length,1);assert.equal(host.status().inputSuspended,false);
  const z=await Zip.loadAsync(deck.pages[0]),manifest=JSON.parse(await z.file('manifest.json').async('string'));assert.equal(Object.keys(manifest).length,14);
  const a=images();a[2].png=png(196,196,1);host.sync(a,'blank',false,'p1');await wait(()=>deck.keys.length===1);
  const k=await Zip.loadAsync(deck.keys[0]),km=JSON.parse(await k.file('manifest.json').async('string'));assert.deepEqual(Object.keys(km),['2_0']);
  assert.deepEqual(await k.file(km['2_0'].ViewParam[0].Icon).async('nodebuffer'),Buffer.from(a[2].png,'base64'));
 }finally{await host.detach();}
 assert.equal(host.sync(images(),'blank',false,'p2'),false);
});
test('host rejects malformed image geometry and invalid policy',async()=>{
 const {host,deck}=fixture();await host.attach(deck);try{const a=images();a[0].png=png(392,196);assert.throws(()=>host.sync(a,'blank',false,'bad'));await assert.rejects(host.setDisplayPolicy({idleSeconds:-1,detachSeconds:60}));assert.equal(deck.pages.length,0);}finally{await host.detach();}
});
test('paused press does not leak release after resume',async()=>{
 const {host,deck,events}=fixture();await host.attach(deck);try{host.sync(images(),'blank',false,'p');await wait(()=>!host.status().inputSuspended);host.setPaused(true);deck.emit('key',{kind:1,index:0,pressed:true});host.setPaused(false);deck.emit('key',{kind:1,index:0,pressed:false});assert.equal(events.filter(e=>e[0]==='key').length,0);deck.emit('key',{kind:1,index:0,pressed:true});assert.equal(events.filter(e=>e[0]==='key').length,1);}finally{await host.detach();}
});
test('normal detach awaits sleep command and handle close before reattach',async()=>{
 const {host,deck}=fixture({displayPolicy:{idleSeconds:0,detachSeconds:60}});await host.attach(deck);
 let release;deck.setSleepTime=n=>{deck.sleepTimes.push(n);return n===60?new Promise(r=>release=r):Promise.resolve();};
 const closing=host.detach(),next=new TestDeck(),opening=host.attach(next);await wait(()=>typeof release==='function');assert.equal(next.connected,false);release();await closing;await opening;assert.equal(deck.connected,false);assert.equal(next.connected,true);await host.detach();
});
test('conflicting process prevents opening actual deck factory',async()=>{let count=0;const {host}=fixture({check:async()=>['UlanziDeck.exe'],createDeck:()=>{count++;return new TestDeck();}});await assert.rejects(host.attach(),/종료/);assert.equal(count,0);});
test('unexpected disconnect clears host and does not send normal sleep',async()=>{const {host,deck}=fixture({displayPolicy:{idleSeconds:0,detachSeconds:60}});await host.attach(deck);deck.disconnect();await wait(()=>!host.status().enabled);assert.equal(deck.sleepTimes.includes(60),false);await host.detach();});
