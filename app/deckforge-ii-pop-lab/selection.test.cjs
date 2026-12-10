'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{create}=require('./selection.js');
test('clockwise and counterclockwise wrap, including multi-step rotations',()=>{
 const s=create(8);
 assert.equal(s.selected,0);assert(s.rotate(1));assert.equal(s.selected,1);
 assert(s.rotate(-2));assert.equal(s.selected,7);assert(s.rotate(1));assert.equal(s.selected,0);
 assert(s.rotate(17));assert.equal(s.selected,1);assert(s.rotate(-17));assert.equal(s.selected,0);
});
test('direct selection, invalid values and one-shot confirmation',()=>{
 const s=create(8);assert.equal(s.select(8),false);assert.equal(s.rotate(NaN),false);assert.equal(s.rotate(0),false);
 assert(s.select(3));assert.equal(s.confirm(),3);assert.equal(s.confirm(),null);assert.equal(s.rotate(1),false);assert.equal(s.select(1),false);
 s.retry();assert.equal(s.selected,3);assert(s.cancel());assert.equal(s.confirm(),null);assert.equal(s.cancel(),false);
 assert.throws(()=>create(0));
});
