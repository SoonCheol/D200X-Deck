'use strict';
const assert=require('node:assert/strict'),{create}=require('./press-engine.js');
function harness(snapshot={hasDouble:true,hasHold:true}){
 let clock=0,seq=0,active=true;const pending=new Map(),out=[];
 const h=create({now:()=>clock,schedule:(fn,ms)=>{pending.set(++seq,{fn,at:clock+ms});return seq;},cancel:id=>pending.delete(id),current:()=>active,fire:(s,k)=>out.push(k)});
 const tick=ms=>{const end=clock+ms;while(true){const next=[...pending].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;clock=next[1].at;pending.delete(next[0]);next[1].fn();}clock=end;};
 const input=(down,key=0)=>h.input(key,down,snapshot,{doubleMs:200,holdMs:600});
 return {h,tick,input,out,invalidate:()=>active=false};
}
let t=harness();t.input(true);t.input(false);t.tick(199);assert.deepEqual(t.out,[]);t.tick(1);assert.deepEqual(t.out,['single']);
t=harness();t.input(true);t.input(false);t.tick(100);t.input(true);t.input(false);t.tick(1000);assert.deepEqual(t.out,['double']);
t=harness();t.input(true);t.tick(599);assert.deepEqual(t.out,[]);t.tick(1);t.input(false);t.tick(1000);assert.deepEqual(t.out,['hold']);
t=harness({hasDouble:false,hasHold:false});t.input(true);t.input(true);assert.deepEqual(t.out,['single']);t.input(false);assert.deepEqual(t.out,['single']);
t=harness({hasDouble:false,hasHold:true});t.input(true);t.input(false);assert.deepEqual(t.out,['single']);
t=harness();t.input(true);t.input(false);t.invalidate();t.tick(1000);assert.deepEqual(t.out,[]);
t=harness();t.input(true);t.h.cancelAll();t.tick(1000);assert.deepEqual(t.out,[]);
t=harness();t.input(true,1);t.input(false,1);t.input(true,2);t.tick(600);t.input(false,2);assert.deepEqual(t.out,['single','hold']);
console.log('PRESS_ENGINE_OK: eight deterministic input scenarios');
