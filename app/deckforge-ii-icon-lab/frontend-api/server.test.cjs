'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test'),{validCommand,authorize,validFrame}=require('./server.cjs');
test('only bounded key and page commands accepted',()=>{
 for(const v of [{type:'key',index:13,token:'p-1',phase:'down'},{type:'key',index:0,token:'p-2',phase:'cancel'},{type:'page',direction:-1,token:'p-1'},{type:'cancel-all'}])assert(validCommand(v));
 for(const v of [null,[],{type:'exec',code:'x'},{type:'key',index:14,token:'p-1',phase:'up'},{type:'key',index:0,token:'bad',phase:'up'},{type:'page',direction:0,token:'p-1'}])assert(!validCommand(v));
});
test('loopback token required; browsers cannot connect',()=>{
 const req={url:'/v1',headers:{authorization:'Bearer x'},socket:{remoteAddress:'127.0.0.1'}};
 assert(authorize(req,'x'));assert(!authorize(req,'y'));assert(!authorize({...req,headers:{...req.headers,origin:'http://localhost'}},'x'));assert(!authorize({...req,socket:{remoteAddress:'192.168.0.2'}},'x'));
});
test('bounded frame rejects duplicate slots',()=>{
 const frame={token:'p-1',page:1,count:2,locked:false,metrics:{edge:80,gap:11},keys:[{index:0,enabled:true,nodes:[]}]};
 assert(validFrame(frame));assert(!validFrame({...frame,keys:[...frame.keys,...frame.keys]}));assert(!validFrame({...frame,page:3}));
});
