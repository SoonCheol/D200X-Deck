'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {test}=require('node:test');

function harness(){
 const source=fs.readFileSync(require.resolve('./editor.js'),'utf8');
 const calls=[];
 let active,command,frame;
 const roots=Array(14).fill(null);
 const button=()=>({
  children:[],classList:{contains:()=>false},getBoundingClientRect:()=>({width:80,height:80}),
  getAttribute:()=>'',matches:()=>false
 });
 const grid={children:Array.from({length:14},button)};
 const css={getPropertyValue:()=>'',columnGap:'11px',borderTopLeftRadius:'8px',borderTopWidth:'1px'};
 const bridge={
  onFrontendActive:fn=>{active=fn;},
  onFrontendCommand:fn=>{command=fn;},
  frontendFrame:value=>{frame=value;}
 };
 const state={profileId:'test-profile',page:0,pages:[[]],folderPath:[]};
 const DeckCore={
  visibleActions:()=>roots,
  activeFolder:()=>null,
  folderPageCount:()=>1
 };
 const window={
  deckBridge:bridge,
  D200XPhysicalKeyPressed:()=>false,
  D200XPageStructureEpoch:()=>0,
  executeD200XKey:value=>calls.push({kind:value.kind,index:value.index,state:value.state,pressed:value.pressed}),
  iiFrontendPress:()=>{},
  iiFrontendCancel:()=>{},
  addEventListener:()=>{}
 };
 const context={
  window,document:{getElementById:id=>id==='key-grid'?grid:null},
  state,DeckCore,inspectorSession:{dirty:false},
  fixedIndicatorPresses:new Map(),renderGrid:()=>{},
  scheduleNativeDeckSync:()=>{},wideDisplayAvailable:()=>true,
  MutationObserver:class{observe(){}disconnect(){}},
  getComputedStyle:()=>css,setTimeout:()=>1,clearTimeout:()=>{},
  setInterval:()=>1,clearInterval:()=>{}
 };
 vm.runInNewContext(source,context);
 active(true);
 return {command,frame:()=>frame,calls};
}
test('wide slot 13 down/up sends a matched release and permits the next tap',()=>{
 const h=harness(),token=h.frame().token;
 h.command({type:'key',index:13,token,phase:'down'});
 h.command({type:'key',index:13,token,phase:'up'});
 h.command({type:'key',index:13,token,phase:'down'});
 h.command({type:'key',index:13,token,phase:'up'});
 assert.deepEqual(h.calls,[
  {kind:1,index:13,state:1,pressed:true},
  {kind:1,index:13,state:0,pressed:false},
  {kind:1,index:13,state:1,pressed:true},
  {kind:1,index:13,state:0,pressed:false}
 ]);
});
test('wide slot 13 cancel and cancel-all release the tracked press',()=>{
 const h=harness(),token=h.frame().token;
 h.command({type:'key',index:13,token,phase:'down'});
 h.command({type:'key',index:13,token,phase:'cancel'});
 h.command({type:'key',index:13,token,phase:'down'});
 h.command({type:'cancel-all'});
 h.command({type:'key',index:13,token,phase:'down'});
 h.command({type:'key',index:13,token,phase:'up'});
 assert.deepEqual(h.calls,[
  {kind:1,index:13,state:1,pressed:true},
  {kind:1,index:13,state:0,pressed:false},
  {kind:1,index:13,state:1,pressed:true},
  {kind:1,index:13,state:0,pressed:false},
  {kind:1,index:13,state:1,pressed:true},
  {kind:1,index:13,state:0,pressed:false}
 ]);
});
