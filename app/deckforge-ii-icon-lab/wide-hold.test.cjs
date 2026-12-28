// Build marker only: restored baseline verification; no behavior or test changes.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const DeckCore=require('./editor/deck-core.js');
const baseState=wideDisplay=>({page:1,pages:[{name:'A'},{name:'B'},{name:'C'}],profileId:'a',profileNames:[{id:'a',name:'A'},{id:'b',name:'B'}],wideDisplay});
test('cleanWideDisplay preserves order/enabled/current and adds hold defaults',()=>{
 const wide=DeckCore.cleanWideDisplay({order:['clock','datetime'],enabled:{clock:true},current:'datetime'});
 assert.deepEqual(wide.order.slice(0,2),['clock','datetime']);
 assert.equal(wide.current,'datetime');
 assert.equal(wide.hold.navigation,'none');
 assert.equal(wide.holdScope,'global');
 assert.deepEqual(wide.holdByPage,{});
});
test('wide hold global default and page override',()=>{
 const wide=DeckCore.cleanWideDisplay({hold:{navigation:'home'},holdScope:'page',holdByPage:{'1':{navigation:'goto',page:2},'x':{navigation:'first'},'2':{navigation:'folder-back'}}});
 assert.equal(DeckCore.wideHoldConfig(wide,1).navigation,'goto');
 assert.equal(DeckCore.wideHoldConfig(wide,1).page,2);
 assert.equal(DeckCore.wideHoldConfig(wide,0).navigation,'home');
 assert.equal(wide.holdByPage['2'].navigation,'none');
 assert.equal(wide.holdByPage.x,undefined);
});
test('planSideNavigation slot 13 only on hold',()=>{
 const state=baseState({hold:{navigation:'first'}});
 assert.equal(DeckCore.planSideNavigation(state,13,'down'),null);
 assert.deepEqual(DeckCore.planSideNavigation(state,13,'hold'),{kind:'page',page:0});
 const pop=baseState({hold:{navigation:'pop-menu'}});
 assert.equal(DeckCore.planSideNavigation(pop,13,'hold').kind,'pop-menu');
 const prof=baseState({hold:{navigation:'profile-select',profile:'b'}});
 assert.deepEqual(DeckCore.planSideNavigation(prof,13,'hold'),{kind:'profile',profile:'b'});
});
test('tracker: short press is tap once, long press is hold only',()=>{
 const t1=DeckCore.createSidePressTracker();
 assert.equal(t1.input(13,'down',true,'ctx',1000),'wait');
 assert.equal(t1.input(13,'up',true,'ctx',1100),'down');
 assert.equal(t1.input(13,'up',true,'ctx',1110),null);
 const t2=DeckCore.createSidePressTracker();
 assert.equal(t2.input(13,'down',true,'ctx',1000),'wait');
 assert.equal(t2.input(13,'timeout',true,'ctx',1000+DeckCore.SIDE_HOLD_MS),'hold');
 assert.equal(t2.input(13,'up',true,'ctx',1000+DeckCore.SIDE_HOLD_MS+50),null);
});
test('isWideDisplayRelease',()=>{
 assert.equal(DeckCore.isWideDisplayRelease({index:13,pressed:false}),true);
 assert.equal(DeckCore.isWideDisplayRelease({index:14,state:0}),true);
 assert.equal(DeckCore.isWideDisplayRelease({index:13,pressed:true}),false);
 assert.equal(DeckCore.isWideDisplayRelease({index:15,pressed:false}),false);
});
test('inspector exposes hold action and scope selects; pop trigger 21 wired',()=>{
 const editor=fs.readFileSync(path.join(__dirname,'editor','editor.js'),'utf8');
 const start=editor.indexOf('function renderWideInspector(){');
 const span=editor.slice(start,editor.indexOf('\nfunction ',start+10));
 assert.match(span,/wide-hold-action/);
 assert.match(span,/wide-hold-scope/);
 assert.match(span,/길게 누르기 동작/);
 assert.match(span,/적용 범위/);
 const action=fs.readFileSync(path.join(__dirname,'action-lab.js'),'utf8');
 assert.match(action,/\[14,15,19,20,21\]/);
 assert.match(action,/invokePopTrigger\(21,/);
 const main=fs.readFileSync(path.join(__dirname,'main.cjs'),'utf8');
 assert.match(main,/\[14,15,19,20,21\]/);
});
// 와이드 버튼 길게 누르기 회귀 테스트

test('shared pop knob is recovered from existing pop button',()=>{
 const state={pages:[[{type:'pop-menu',settings:{popKnob:2}}]],sharedPopMenu:{popKnob:0}};
 DeckCore.normalizeSharedPopMenu(state);
 assert.equal(state.sharedPopMenu.popKnob,2);
});






test('global wide scope ignores stale page override',()=>{
 const wide={hold:{navigation:'home'},holdScope:'global',holdByPage:{'1':{navigation:'goto',page:2}}};
 assert.equal(DeckCore.wideHoldConfig(wide,1).navigation,'home');
 assert.equal(DeckCore.wideHoldConfig({...wide,holdScope:'page'},1).navigation,'goto');
});
test('wide POP knob dropdown executes valid shared action draft',()=>{
 const editor=fs.readFileSync(path.join(__dirname,'editor','editor.js'),'utf8');
 const call=editor.match(/DeckCore\.setSharedPopMenu\(state,\{[^\n]*?popKnob:Number\(knobSelect\.value\)\}\}\)/)[0];
 const state={sharedPopMenu:{popKnob:1}};
 require('node:vm').runInNewContext(call,{DeckCore,state,knobSelect:{value:'3'}});
 assert.equal(state.sharedPopMenu.popKnob,3);
});
test('wide SDK action accepted while visual and physical press remain rejected',async()=>{
 const main=fs.readFileSync(path.join(__dirname,'main.cjs'),'utf8');
 const vm=require('node:vm');
 const context={startSDK:async()=>{throw Error('validation passed');}};
 for(const name of ['runSDK','output','pressSDK']){
  const start=main.indexOf('async function '+name+'(');
  const end=main.indexOf('\n}',start)+2;
  vm.runInNewContext(main.slice(start,end)+';this.fn='+name,context);
  if(name==='runSDK'){
   await assert.rejects(context.fn(13,'pop-menu',{}),/validation passed/);
   await assert.rejects(context.fn(16,'pop-menu',{}),/invalid action/);
  }else if(name==='output')await assert.rejects(context.fn({slot:13,data:'data:image/png;base64,AA=='}),/invalid visual/);
  else await assert.rejects(context.fn(13,true),/invalid press/);
 }
});
test('wide pending hold invalidates when page, action or POP knob changes',()=>{
 const editor=fs.readFileSync(path.join(__dirname,'editor','editor.js'),'utf8');
 const start=editor.indexOf('function sidePressContext(index){');
 const end=editor.indexOf('\n}',start)+2;
 const state=baseState({hold:{navigation:'home'}});
 state.sharedPopMenu={popKnob:1};
 const context={state,DeckCore,openAppHoldScope:()=>state.profileId};
 require('node:vm').runInNewContext(editor.slice(start,end)+';this.fn=sidePressContext',context);
 for(const change of [()=>state.page++,()=>state.wideDisplay.hold={navigation:'first'},()=>state.sharedPopMenu.popKnob=2]){
  const tracker=DeckCore.createSidePressTracker(),before=context.fn(13);
  assert.equal(tracker.input(13,'down',true,before,1000),'wait');
  change();
  assert.notEqual(context.fn(13),before);
  assert.equal(tracker.input(13,'timeout',true,context.fn(13),1000+DeckCore.SIDE_HOLD_MS),null);
 }
});

test('wide single press always exits the active folder when the back icon is shown',()=>{
 const editor=fs.readFileSync(path.join(__dirname,'editor','editor.js'),'utf8');
 const start=editor.indexOf('function executeWideDisplayTap(');
 const end=editor.indexOf('\\nfunction executeHardwareAction',start);
 assert.ok(start>=0&&end>start,'wide tap handler found');
 const calls=[];
 const state={folderPath:[2],page:0};
 const DeckCore={
  currentActions:()=>Array(14).fill(null),
  exitFolder:s=>{if(!s.folderPath.length)return false;s.folderPath.pop();return true;}
 };
 const context={
  state,DeckCore,lastWideHardwarePress:-Infinity,
  cancelFolderAutoExit:()=>calls.push('cancel-auto-exit'),
  lastHardwareDown:new Map([[13,1]]),
  persist:()=>calls.push('persist'),render:()=>calls.push('render'),
  inspectorSession:null,Date,advanceWideDisplay:()=>{calls.push('cycle');return 'clock';},
  WIDE_LABELS:{clock:'시계'},report:()=>{}
 };
 context.lastHardwareDown.clear=()=>{calls.push('clear-down');};
 require('node:vm').runInNewContext(editor.slice(start,end)+';this.run=executeWideDisplayTap',context);
 assert.equal(context.run({index:13,pressed:false,state:0}), '상위 폴더로 이동');
 assert.deepEqual(Array.from(state.folderPath),[]);
 assert.deepEqual(calls,['cancel-auto-exit','clear-down','persist','render']);
 assert.equal(calls.includes('cycle'),false);
});
test('wide single press keeps the normal display cycle on root pages',()=>{
 const editor=fs.readFileSync(path.join(__dirname,'editor','editor.js'),'utf8');
 const start=editor.indexOf('function executeWideDisplayTap(');
 const end=editor.indexOf('\\nfunction executeHardwareAction',start);
 const calls=[];
 const state={folderPath:[]};
 const DeckCore={currentActions:()=>Array(14).fill(null),exitFolder:()=>false};
 const context={state,DeckCore,lastWideHardwarePress:-Infinity,inspectorSession:null,
  Date,advanceWideDisplay:()=>{calls.push('cycle');return 'clock';},
  WIDE_LABELS:{clock:'시계'},report:()=>{}};
 vm.runInNewContext(editor.slice(start,end)+';this.run=executeWideDisplayTap',context);
 assert.equal(context.run({index:13,pressed:true,state:1}),'가로 화면 전환: 시계');
 assert.deepEqual(calls,['cycle']);
});
