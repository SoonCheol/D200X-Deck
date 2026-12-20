'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const DeckCore = require('./editor/deck-core.js');

test('POP 메뉴 호출 shares its top-level configuration and leaves legacy POP data intact', () => {
  const legacy = DeckCore.createAction('pop-menu');
  legacy.settings.popKnob = 1;
  legacy.settings.popSlots[0] = DeckCore.createAction('hotkey');
  legacy.settings.popSlots[0].settings.keys = 'Ctrl+L';

  const shared = DeckCore.createAction('pop-menu').settings;
  shared.popKnob = 2;
  shared.popSlots[0] = DeckCore.createAction('text');
  shared.popSlots[0].settings.body = '공용 POP';
  const state = DeckCore.migrateState({ pages: [[legacy]], popMenuCall: shared });

  assert.equal(state.pages[0][0].settings.popKnob, 1);
  assert.equal(state.pages[0][0].settings.popSlots[0].settings.keys, 'Ctrl+L');
  assert.equal(state.popMenuCall.popKnob, 2);
  assert.equal(state.popMenuCall.popSlots[0].settings.body, '공용 POP');
  assert.equal(DeckCore.selectPopMenu({ type: 'pop-menu', settings: state.popMenuCall }).items[0].settings.body, '공용 POP');
  assert.equal(Object.hasOwn(DeckCore.profileSnapshot(state), 'popMenuCall'), false);

  const nextId = DeckCore.createProfile(state, '다른 프로필');
  assert(nextId);
  assert.equal(DeckCore.switchProfile(state, nextId), true);
  assert.equal(state.popMenuCall.popSlots[0].settings.body, '공용 POP');
});

test('POP 메뉴 호출 is a root-only action without per-button POP settings', () => {
  const action = DeckCore.createAction('pop-menu-call');
  const saved = DeckCore.cleanAction({
    ...action,
    pressActions: { double: DeckCore.createAction('hotkey') },
    pressMeta: { enabled: { single: true, double: true, hold: true }, representative: 'double' },
  });

  assert.equal(saved.type, 'pop-menu-call');
  assert.deepEqual(saved.settings, {});
  assert.equal(DeckCore.PRESS_ACTION_TYPES.includes('pop-menu-call'), false);
  assert.equal(saved.pressActions, undefined);
  assert.equal(saved.pressMeta.enabled.double, false);
  assert.equal(DeckCore.planAction(saved, 0, 1).kind, 'pop-menu');
});

test('shared POP uses the existing nonmodal editor and validates its own draft owner', () => {
  const fs = require('node:fs'), vm = require('node:vm');
  const source = fs.readFileSync(require('node:path').join(__dirname,'action-lab.js'),'utf8');
  const inline = source.slice(source.indexOf('function popTargetCurrent('), source.indexOf('function renderPopSlots('));
  const ctx = {
    window: {}, state: {}, inspectorSession: null, inspectorEditing: false,
    currentScope: 'profile-a', legacyValid: false, popInline: null, popFusionOwner: null,
    scope: () => ctx.currentScope, inspectorTargetCurrent: () => ctx.legacyValid,
  };
  vm.runInNewContext(inline,ctx);
  let closed = 0;
  const shared = {shared:true, owner:ctx.state, scope:'profile-a', dialog:{open:true},
    editor:{item:()=>null,insertFusion:()=>true}, close:()=>{closed++;}};
  ctx.popInline = shared; ctx.popFusionOwner = shared;
  assert.equal(ctx.window.IIPopSharedTargetCurrent(),true);
  assert.equal(ctx.window.IIPopFusionPanelActive(),true);
  assert.equal(ctx.window.IIPopFusionInsert({id:'test'}),true);
  ctx.inspectorSession = {dirty:true};
  assert.equal(ctx.window.IIPopSharedTargetCurrent(),false);
  ctx.inspectorSession = null; ctx.currentScope = 'profile-b';
  ctx.window.IIPopInlineValidate(); assert.equal(closed,1);
  ctx.currentScope = 'profile-a'; ctx.state = {};
  assert.equal(ctx.window.IIPopSharedTargetCurrent(),false);
  ctx.popInline = {...shared,shared:false}; ctx.popFusionOwner = ctx.popInline;
  assert.equal(ctx.window.IIPopFusionPanelActive(),false);
  ctx.legacyValid = true;
  assert.equal(ctx.window.IIPopFusionPanelActive(),true);
});

test('prepared shared POP routes through inline owner and preserves saved data on failure', options => {
  const stage=process.env.DF_II_POP_PROFILE_STAGE;
  if(!stage){options.skip('Prepared editor required');return;}
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  const editor=fs.readFileSync(path.join(stage,'editor','editor.js'),'utf8');
  assert(editor.includes("if(basic&&step.type==='pop-menu')window.IIPopInlineOpen(dialog,step,!!opts?.sharedPop)"));
  const source=editor.slice(editor.indexOf('window.IISharedPopMenuOpen='),editor.indexOf('const ORDERED_PATH_TYPES='));
  const state={popMenuCall:DeckCore.createAction('pop-menu').settings};
  const original=state.popMenuCall;
  let commit, config, valid=true, saved=false;
  const ctx={state,DeckCore,inspectorEditing:false,inspectorSession:null,clone:structuredClone,
    document:{querySelector:()=>null},window:{IIPopInspectorActive:()=>false,IIPopSharedTargetCurrent:()=>valid},
    persist:()=>{assert.equal(ctx.inspectorEditing,false);return saved;},orderedMultiDialog:(draft,apply,basic,opts)=>{commit=apply;config=opts;assert(basic);assert.notEqual(draft.settings,state.popMenuCall);}};
  vm.runInNewContext(source,ctx);
  ctx.inspectorEditing=true; // Capture handler also runs on the shared settings/confirm button.
  assert(ctx.window.IISharedPopMenuOpen());assert.equal(config.sharedPop,true);
  const updated=DeckCore.createAction('pop-menu');updated.settings.popKnob=2;
  assert.equal(commit(updated),false);assert.equal(state.popMenuCall,original);
  saved=true;valid=false;assert.equal(commit(updated),false);assert.equal(state.popMenuCall,original);
  valid=true;assert.equal(commit(updated),true);assert.equal(state.popMenuCall.popKnob,2);assert.equal(ctx.inspectorEditing,true);
});
