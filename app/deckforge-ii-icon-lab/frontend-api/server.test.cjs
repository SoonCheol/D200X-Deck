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
 const children=Array.from({length:14},()=>({children:[],classList:{contains:()=>false},getBoundingClientRect:()=>({width:80,height:80}),getAttribute:()=>''}));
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

test('frontend captures transforms, press and pin overlays with matching opacity',()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const mk=(classes=[],children=[])=>({nodeType:1,tagName:'SPAN',classList:{contains:c=>classes.includes(c)},matches:s=>s.split(',').some(c=>classes.includes(c.slice(1))),children,childNodes:[],getBoundingClientRect:()=>({width:80,height:80}),getAttribute:()=>''});
 const badge=mk(['deck-key-press-number']);badge.childNodes=[{nodeType:3,textContent:'1'}];
 const label=mk(['ii-label']),layer=mk(['ii-visual']);layer.childNodes=[label];
 const grid={children:Array.from({length:14},()=>mk())};grid.children[0]=mk(['pin-shared'],[badge]);grid.children[1]=mk(['pin-shadowed'],[badge]);grid.children[3]=mk([],[layer]);
 let callback,frames=[];const bridge={onFrontendActive:f=>callback=f,onFrontendCommand:()=>{},frontendFrame:f=>frames.push(f)};
 let roots=Array.from({length:14},()=>({}));const style={display:'flex',getPropertyValue:p=>({position:'absolute',opacity:'1','font-size':'10px',transform:'matrix(1, 0, 0, 1, 0, -8)','transform-origin':'30px 8px','min-height':'0px'})[p]||'',columnGap:'11',borderTopWidth:'3',borderTopLeftRadius:'12'};
 const ctx={window:{deckBridge:bridge,addEventListener:()=>{}},document:{getElementById:id=>id==='key-grid'?grid:null},state:{profileId:'p',page:0,pages:[[]]},DeckCore:{activeFolder:()=>null,visibleActions:()=>roots},inspectorSession:{dirty:false},wideDisplayAvailable:()=>true,Node:{TEXT_NODE:3,ELEMENT_NODE:1},getComputedStyle:(n,p)=>p?{...style,getPropertyValue:k=>k==='opacity'?(n.classList.contains('pin-shadowed')?'0.45':'1'):style.getPropertyValue(k)}:style,MutationObserver:class{observe(){} disconnect(){}},setInterval:()=>1,clearInterval:()=>{},setTimeout,clearTimeout};
 vm.runInNewContext(fs.readFileSync(require.resolve('./editor.js'),'utf8'),ctx);callback(true);
 let frame=frames[0];assert.equal(frame.keys[0].nodes[0].children[0].text,'1');assert.equal(frame.keys[0].nodes[1].children[0].text,'📌');assert.equal(frame.keys[0].nodes[1].style.opacity,'1');assert.equal(frame.keys[1].nodes[1].style.opacity,'0.45');assert.equal(frame.keys[2].nodes.length,0);assert.equal(frame.keys[3].nodes[0].children[0].style.transform,'matrix(1, 0, 0, 1, 0, -8)');assert.equal(frame.keys[3].nodes[0].children[0].style['transform-origin'],'30px 8px');
});
