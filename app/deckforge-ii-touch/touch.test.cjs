'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{validCommand}=require('./window.cjs');
test('Touch IPC accepts only window controls, bounded keys and page directions',()=>{
 assert(validCommand({type:'key',index:13,phase:'down',token:'touch-1'}));
 assert(validCommand({type:'key',index:0,phase:'cancel',token:'touch-1'}));
 assert(validCommand({type:'page',direction:-1,token:'touch-1'}));
 for(const value of [null,{type:'usb-connect'},{type:'key',index:14,phase:'up',token:'t'},{type:'key',index:1,phase:'run',token:'t'},{type:'page',direction:2,token:'t'},{type:'key',index:1,phase:'down'}])assert.equal(validCommand(value),false);
});
