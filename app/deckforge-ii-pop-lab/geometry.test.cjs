'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{popupBounds}=require('./geometry.cjs');
test('center, four corners and negative monitor coordinates',()=>{
 const a={x:-1920,y:0,width:1920,height:1040};
 assert.deepEqual(popupBounds({x:-960,y:520},a),{x:-1140,y:340,width:360,height:360});
 for(const x of [-1920,-1])for(const y of [0,1039]){
  const b=popupBounds({x,y},a);assert(b.x>=a.x&&b.y>=a.y&&b.x+b.width<=0&&b.y+b.height<=1040);
 }
});
test('small work area fits, invalid geometry rejected',()=>{
 assert.deepEqual(popupBounds({x:100,y:100},{x:0,y:0,width:200,height:150}),{x:25,y:0,width:150,height:150});
 assert.throws(()=>popupBounds({x:0,y:0},{x:0,y:0,width:0,height:100}));
});
