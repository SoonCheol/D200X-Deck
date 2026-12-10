'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{createKnobRouter}=require('./knob-router.cjs');
const event=(index,state)=>({index,state,kind:2});
function fixture(){const r=createKnobRouter(),calls=[],cb={rotate:v=>calls.push(v),confirm:()=>calls.push('confirm'),cancel:v=>calls.push(v)};return {r,calls,cb};}
test('only designated knob, clockwise and counterclockwise, confirm once, consume trailing release',()=>{
 const {r,calls,cb}=fixture();
 assert(r.begin(17,cb));assert(!r.input(event(18,3)));assert(!r.input(event(0,1)));
 assert(r.input(event(17,3)));assert(r.input(event(17,2)));assert(r.input(event(17,1)));assert.equal(r.index,null);
 assert(r.input(event(17,1)));assert(r.input(event(17,4)));assert(r.input(event(17,0)));assert(!r.input(event(17,3)));
 assert.deepEqual(calls,[1,-1,'confirm']);
});
test('no capture if knob already held; cancellation restores normal route',()=>{
 const {r,calls,cb}=fixture();assert(!r.input(event(19,1)));assert(!r.begin(19,cb));assert(!r.input(event(19,0)));assert(r.begin(19,cb));assert(!r.begin(17,cb));
 assert(r.cancel('mouse'));assert(!r.input(event(19,3)));assert.deepEqual(calls,['mouse']);
});
test('unexpected held rotation cancels and drains; disconnection resets capture',()=>{
 const {r,calls,cb}=fixture();assert(r.begin(18,cb));assert(r.input(event(18,5)));assert.equal(r.index,null);assert(!r.begin(18,cb));assert(r.input(event(18,0)));assert(r.begin(18,cb));r.reset();assert.equal(r.index,null);assert(!r.input(event(18,3)));assert.deepEqual(calls,['unexpected-held-rotation','disconnect']);
});

test('ordinary rotation after a missing release restores route',()=>{const {r,cb}=fixture();assert(r.begin(17,cb));assert(r.input(event(17,1)));assert(!r.input(event(17,3)));assert(r.begin(17,cb));});
