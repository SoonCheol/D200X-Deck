'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test'),{validCommand,authorize,validFrame}=require('./server.cjs');
test('only bounded key and page commands accepted',()=>{
 for(const v of [{type:'key',index:13,token:'p-1',phase:'down'},{type:'key',index:0,token:'p-2',phase:'cancel'},{type:'page',direction:-1,token:'p-1'},{type:'home',token:'p-1'},{type:'cancel-all'}])assert(validCommand(v));
 for(const v of [null,[],{type:'exec',code:'x'},{type:'key',index:14,token:'p-1',phase:'up'},{type:'key',index:0,token:'bad',phase:'up'},{type:'page',direction:0,token:'p-1'},{type:'home',token:'stale'},{type:'home'}])assert(!validCommand(v));
});
test('loopback token required; browsers cannot connect',()=>{
 const req={url:'/v1',headers:{authorization:'Bearer x'},socket:{remoteAddress:'127.0.0.1'}};
 assert(authorize(req,'x'));assert(!authorize(req,'y'));assert(!authorize({...req,headers:{...req.headers,origin:'http://localhost'}},'x'));assert(!authorize({...req,socket:{remoteAddress:'192.168.0.2'}},'x'));
});
test('bounded frame rejects duplicate slots',()=>{
 const frame={token:'p-1',page:1,count:2,locked:false,metrics:{edge:80,gap:11},keys:[{index:0,enabled:true,nodes:[]}]};
 assert(validFrame(frame));assert(!validFrame({...frame,keys:[...frame.keys,...frame.keys]}));assert(!validFrame({...frame,page:3}));
});

test('home exits nested folders to root page one and preserves lock/token guards',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),DeckCore=require('../editor/deck-core.js');
 const state=DeckCore.migrateState(null);state.pages.push(DeckCore.blankPage());state.page=1;
 const folder=()=>({type:'folder',children:DeckCore.blankPage(),pages:[],pageIndex:0});
 const outer=folder(),inner=folder();outer.children[0]=inner;state.pages[1][0]=outer;state.folderPath=[0,0];
 const children=Array.from({length:14},()=>({children:[],getBoundingClientRect:()=>({width:80,height:80}),getAttribute:()=>''}));
 let active,command,pending,frame,persists=0,renders=0,cancelled=0;
 const grid={children},inspectorSession={dirty:false},lastHardwareDown=new Set([3]);
 const bridge={onFrontendActive:fn=>{active=fn;},onFrontendCommand:fn=>{command=fn;},frontendFrame:v=>{frame=v;}};
 const context={state,DeckCore,inspectorSession,lastHardwareDown,window:{deckBridge:bridge,addEventListener(){}},
 document:{getElementById:id=>id==='key-grid'?grid:null},getComputedStyle:()=>({columnGap:'11',borderTopLeftRadius:'12',borderTopWidth:'3'}),
 MutationObserver:class{observe(){} disconnect(){}},setInterval:()=>1,clearInterval(){},clearTimeout(){},
 setTimeout:fn=>{pending=fn;return 1;},wideDisplayAvailable:()=>false,cancelFolderAutoExit:()=>{cancelled++;},
 persist:()=>{persists++;},render:()=>{renders++;}};
 vm.runInNewContext(fs.readFileSync(require.resolve('./editor.js'),'utf8'),context);
 active(true);assert.equal(frame.page,1);assert.equal(frame.canHome,true);
 command({type:'home',token:'p-999'});assert.equal(state.page,1);assert.equal(state.folderPath.length,2);assert.equal(persists,0);
 inspectorSession.dirty=true;command({type:'home',token:frame.token});assert.equal(state.folderPath.length,2);assert.equal(persists,0);
 inspectorSession.dirty=false;command({type:'home',token:frame.token});
 assert.equal(state.page,0);assert.equal(state.folderPath.length,0);assert.equal(state.selected,null);
 assert.equal(persists,1);assert.equal(renders,1);assert.equal(cancelled,1);assert.equal(lastHardwareDown.size,0);
 pending();assert.equal(frame.page,1);assert.equal(frame.canHome,false);
 command({type:'home',token:frame.token});assert.equal(persists,1);
 state.page=1;pending();assert.equal(frame.canHome,true);command({type:'home',token:frame.token});assert.equal(state.page,0);assert.equal(persists,2);
});
