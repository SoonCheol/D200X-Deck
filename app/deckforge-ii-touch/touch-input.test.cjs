'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'touch.js'),'utf8');
test('Touch wide button releases through API cancel-all without overlapping other keys',()=>{
 assert.match(source,/if\(h\.index===13\)send\(\{type:'cancel-all'\}\)/);
 assert.match(source,/\(i===13\?held\.size>0:\[\.\.\.held\.values\(\)\]\.some\(h=>h\.index===13\)\)/);
});
