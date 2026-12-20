'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test'),{endpoint,command,frame}=require('./connection.cjs');
test('only fixed loopback discovery accepted',()=>{
 const info={version:1,host:'127.0.0.1',port:12345,token:'a'.repeat(64)};
 assert.deepEqual(endpoint(info),{url:'ws://127.0.0.1:12345/v1',token:info.token});
 for(const v of [{...info,host:'192.168.0.1'},{...info,port:0},{...info,version:2},{...info,token:'x'}])assert.equal(endpoint(v),null);
});
test('commands limited to existing key/page input',()=>{
 assert(command({type:'key',token:'p-1',index:13,phase:'down'}));assert(command({type:'page',token:'p-1',direction:-1}));assert(command({type:'cancel-all'}));assert(command({type:'home',token:'p-1'}));assert(!command({type:'home',token:'stale'}));assert(!command({type:'home'}));
 for(const v of [{type:'execute',code:'x'},{type:'key',token:'p-1',index:14,phase:'down'},{type:'page',token:'p-1',direction:0},{type:'key',token:'stale',index:0,phase:'up'}])assert(!command(v));
});
test('frame bounds',()=>{
 const v={type:'frame',version:1,token:'p-1',page:1,count:1,locked:false,metrics:{edge:80,gap:11},keys:[{index:13,enabled:true,nodes:[]}]};
 assert(frame(v));assert(!frame({...v,keys:[{index:14,enabled:true,nodes:[]}]}));assert(!frame({...v,page:2}));
});

test('stop is idempotent and cancels reconnect timers',()=>{
 const {createConnection}=require('./connection.cjs'),statuses=[];
 const c=createConnection({WebSocket:class{},discovery:require('node:path').join(require('node:os').tmpdir(),'deckforge-touch-no-endpoint-'+process.pid),onFrame:()=>{},onStatus:v=>statuses.push(v)});
 c.start();c.stop();c.stop();assert.deepEqual(statuses,[false,false]);
});
