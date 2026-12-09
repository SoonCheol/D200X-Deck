'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const out=process.env.DF_II_FOLDER_STAGE;
const read=n=>fs.readFileSync(path.join(out,n),'utf8');
function slice(source,begin,end){
 const a=source.indexOf(begin),b=source.indexOf(end,a+begin.length);
 assert.ok(a>=0&&b>a,'missing source anchor '+begin);
 return source.slice(a,b);
}
const editor=read('editor/editor.js'),action=read('action-lab.js'),device=read('editor/device-sync.js');
const helpers=slice(editor,'function iiInspectorComparable(source){','const persist=(scheduleSync=true)=>{');
function fixture(){
 return {profileId:'p',page:0,selected:0,folderPath:[],pages:[[{type:'folder',instanceId:'f',title:'A',pageIndex:0,children:[{type:'open-app',settings:{path:'x',pageIndex:4}}],pages:[[]]}],[]],pinned:[]};
}
test('navigation alone is not an edit; folder content and real properties remain edits',()=>{
 const before=fixture(),live=JSON.parse(JSON.stringify(before));
 const box={state:live};vm.createContext(box);vm.runInContext(helpers,box);
 live.page=1;live.selected=null;live.folderPath=[0];live.pages[0][0].pageIndex=1;
 assert.equal(box.iiInspectorChanged(JSON.stringify(before)),false);
 live.pages[0][0].title='B';assert.equal(box.iiInspectorChanged(JSON.stringify(before)),true);
 live.pages[0][0].title='A';live.pages[0][0].children[0].settings.pageIndex=5;assert.equal(box.iiInspectorChanged(JSON.stringify(before)),true);
 live.pages[0][0].children[0].settings.pageIndex=4;live.pages[0][0].pages.push([]);assert.equal(box.iiInspectorChanged(JSON.stringify(before)),true);
 const restored=box.iiPreserveInspectorNavigation(JSON.parse(JSON.stringify(before)),live);
 assert.equal(restored.page,1);assert.equal(restored.selected,null);assert.equal(restored.folderPath[0],0);assert.equal(restored.pages[0][0].pageIndex,1);assert.equal(restored.pages[0][0].pages.length,1);
});
test('generated editor retains real dirty guard and excludes non-edit folder/preview clicks',()=>{
 assert.ok(editor.includes('if(inspectorSession?.dirty)showInspectorLeaveDialog(enter);else enter();'));
 assert.ok(editor.includes("!event.target?.closest?.('.folder-editor-actions button, .action-preview-test')"));
 assert.ok(editor.includes('inspectorSession.dirty=iiInspectorChanged(inspectorSession.snapshot)'));
 assert.ok(editor.includes('inspectorSession.dirty=iiInspectorChanged(next)'));
 assert.ok(editor.includes('iiPreserveInspectorNavigation(JSON.parse(inspectorSession.snapshot),state)'));
 assert.ok(editor.includes('if(inspectorSession?.dirty)showInspectorLeaveDialog(back);else back();'));
});
function physical(){
 const root={type:'folder'},state={root},presses=[],runs=[],events=[],recognized=[];
 const window={deckBridge:{labPress:async(index,pressed)=>{presses.push([index,pressed]);return {slot:index,pressed};}},iconLabRunAction:(...args)=>runs.push(args),D200XPageEntryPending:()=>false};
 const ctx={window,state,DeckCore:{visibleActions:()=>[root]},scope:()=>state.scope||'p',snapshot:()=>{throw Error('folder must not serialize snapshot');},makeRecognizer:()=>({cancelAll(){},input:(...args)=>recognized.push(args)}),activeRuns:new Map(),inspectorSession:{dirty:false},times:{},log:e=>{events.push(e);return Promise.resolve();},status:()=>{}};
 vm.createContext(ctx);
 vm.runInContext(slice(action,'const recognizer=makeRecognizer(),physicalRecognizer=makeRecognizer();','let pressQueue=Promise.resolve();'),ctx);
 return {ctx,window,root,presses,runs,events,recognized};
}
test('folder first down uses SDK press and single dispatch; duplicate and up do not dispatch again',async()=>{
 const f=physical();
 await f.window.iconLabPhysicalInput(0,true);await f.window.iconLabPhysicalInput(0,true);await f.window.iconLabPhysicalInput(0,false);
 assert.deepEqual(f.presses,[[0,true],[0,false]]);assert.deepEqual(f.runs,[[0,'single','physical']]);
 assert.ok(f.events.some(e=>e.stage==='duplicate-down'));
 assert.ok(action.includes('const received=await window.deckBridge.labRun(index,item.type,settings);'));
 assert.ok(action.includes("if(action.type==='folder'){if(!DeckCore.enterFolder(state,index))"));
});
test('dirty, stale generation and changed scope block folder dispatch',async()=>{
 const f=physical();
 f.ctx.inspectorSession.dirty=true;await f.window.iconLabPhysicalInput(0,true);assert.equal(f.presses.length,0);assert.equal(f.runs.length,0);
 f.ctx.inspectorSession.dirty=false;
 const queued=f.window.iconLabPhysicalInput(0,true);f.window.iconLabCancelPhysical();await queued;assert.equal(f.presses.length,0);
 f.window.deckBridge.labPress=async(index,pressed)=>{f.ctx.state.scope='changed';return {slot:index,pressed};};
 await f.window.iconLabPhysicalInput(0,true);assert.equal(f.runs.length,0);
 assert.ok(f.events.some(e=>e.stage==='target-after-sdk'));
});
test('device page-token and dirty safety gates remain before dispatch',()=>{
 const handler=slice(device,'  bridge.onKey(event => {','    const result = window.executeD200XKey?.(event);');
 assert.ok(handler.includes('displayedPageToken!==token||physicalDownTokens.has(keyIndex)&&physicalDownTokens.get(keyIndex)!==token'));
 assert.ok(handler.includes('if(down!==token||displayedPageToken!==token)return;'));
 assert.ok(handler.includes("traceDrop('duplicate-folder-down')"));
 assert.ok(handler.indexOf('if(displayedPageToken!==pageEntry?.token||inspectorSession?.dirty)')<handler.indexOf('window.iconLabPhysicalInput(keyIndex,Boolean(event.pressed))'));
});

// Regression: persist schedules the new scope before render observes it.
// Use the actual staged page-entry and schedule functions together with the
// actual physical input queue. A dropped old-page up must not latch the folder.
test('schedule-before-render cancels folder down once per page transition',async()=>{
 const f=physical(),w=f.window,c=f.ctx;
 let cancellations=0;const cancel=w.iconLabCancelPhysical;
 w.iconLabCancelPhysical=()=>{cancellations++;cancel();};
 Object.assign(c,{sdkCommittedSource:()=>({}),pageStamp:()=>c.state.scope||'p',pageEntry:null,pageSession:'test',pageGeneration:0,PAGE_ENTRY_MAX_MS:500,externalUsed:false,stopMarqueeCycles:()=>{},cycleFault:false,clearFolderNotice:()=>{},dirtyNativeSlots:new Map(),renderSerial:0,fullPending:false,renderRetryCount:0,pressedKeys:new Map(),releaseTimers:new Map(),ensureRenderTimer:()=>{},displayedPageToken:null});
 vm.runInContext(slice(device,'  function observePageEntry(){','  function runScheduledRender(){')+'\n'+slice(device,'  function schedule(delay=250){','  function requestSlots(slots){')+'\nwindow.scheduleDeckSync=schedule;',c);
 w.D200XObservePageEntry();assert.equal(cancellations,1);
 c.displayedPageToken=c.pageEntry.token;
 await w.iconLabPhysicalInput(0,true);assert.equal(f.runs.length,1);
 await w.iconLabPhysicalInput(0,true);assert.equal(f.runs.length,1);
 c.state.scope='child';w.scheduleDeckSync();assert.equal(cancellations,2);
 w.D200XObservePageEntry();assert.equal(cancellations,2);
 // No renderer up from the previous page; the device token gate handles it.
 c.state.scope='p';w.scheduleDeckSync();w.D200XObservePageEntry();assert.equal(cancellations,3);
 c.displayedPageToken=c.pageEntry.token;
 await w.iconLabPhysicalInput(0,true);assert.equal(f.runs.length,2);
 await w.iconLabPhysicalInput(0,false);
 w.scheduleDeckSync();w.D200XObservePageEntry();assert.equal(cancellations,3);
 assert.deepEqual(f.presses,[[0,true],[0,true],[0,false]]);
});
