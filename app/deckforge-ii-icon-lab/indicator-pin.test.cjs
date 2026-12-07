'use strict';
const assert=require('node:assert/strict');
const d=require('../deckforge-ii-lab-build/editor/deck-core.js');
function run(d,assert){
 const count=s=>d.visibleActions(s).slice(0,13).filter(a=>a?.type==='indicator').length;
 const s=d.migrateState(null),pin=d.createAction('indicator');
 pin.title='고정 디자인';pin.settings.indicatorDownTitle='누름 디자인';
 s.pages[0][0]=pin;s.pages[0][1]=d.createAction('ha-toggle');
 const lamp=JSON.stringify(s.pages[0][1]);
 assert.equal(d.setIndicatorPinned(s,0,true),true);
 assert.equal(count(s),1);
 for(const op of ['append','append','insert','duplicate']){
  assert.ok(d.editPageStructure(s,{op,index:s.page,folder:null}));
  assert.equal(count(s),1);
  assert.equal(s.pages[s.page][1]?.type==='indicator',false);
 }
 // Reproduce already saved duplicates from old builds.
 s.pages[1][1]=JSON.parse(JSON.stringify(s.pinned[0]));
 s.pages[2][0]=JSON.parse(JSON.stringify(s.pinned[0]));
 s.pages[2][2]=JSON.parse(JSON.stringify(s.pinned[0]));
 s.pages[3][3]=d.createAction('indicator');s.pages[3][3].title='별도 디자인';
 s.pages[4][0]=d.createAction('hotkey');s.pages[4][1]=JSON.parse(JSON.stringify(s.pinned[0]));
 const blocked=JSON.stringify(s.pages[4]);
 let restored=d.migrateState(JSON.parse(JSON.stringify(s)));
 assert.equal(restored.pinned[0].title,'고정 디자인');
 assert.equal(restored.pinned[0].settings.indicatorDownTitle,'누름 디자인');
 assert.equal(JSON.stringify(restored.pages[0][1]),JSON.stringify(d.cleanAction?d.cleanAction(JSON.parse(lamp)):JSON.parse(lamp)));
 assert.equal(restored.pages[1][1],null);
 assert.equal(restored.pages[2][0],null);assert.equal(restored.pages[2][2],null);
 assert.equal(restored.pages[3][3].title,'별도 디자인');
 assert.equal(restored.pages[4][0].type,'hotkey');assert.equal(restored.pages[4][1].type,'indicator');
 assert.equal(d.manageIndicators(restored,'add',restored.pinned[0],null).added,0);
 restored.page=1;assert.equal(d.indicatorPinState(restored,0).checked,true);
 assert.equal(d.setIndicatorPinned(restored,0,false),true);assert.equal(restored.pinned[0],null);assert.equal(count(restored),1);
 // A legacy materialized copy can be explicitly pinned again.
 const legacy=d.migrateState(null);legacy.pages[0][0]=d.createAction('indicator');
 d.editPageStructure(legacy,{op:'append',folder:null});legacy.pages[1][1]=JSON.parse(JSON.stringify(legacy.pages[1][0]));
 legacy.page=0;assert.ok(d.setIndicatorPinned(legacy,0,true));legacy.page=1;assert.equal(count(legacy),1);
 // Unpin disables automatic addition, including folder pages.
 const folder=d.createAction('folder');restored.pages[0][5]=folder;restored.page=0;assert.ok(d.enterFolder(restored,5));
 assert.ok(d.editPageStructure(restored,{op:'append',folder}));
 assert.equal(count(restored),0);assert.equal(restored.indicatorCommon.autoAdd,false);
 d.updateIndicatorCommon(restored,null,{autoAdd:true});
 assert.ok(d.editPageStructure(restored,{op:'append',folder}));assert.equal(count(restored),1);
 // Common pin/unpin/delete across ordinary actions and indicators, with local overrides.
 for(const type of ['website','hotkey','ha-toggle','folder','indicator']){
  let model=d.migrateState(null);const item=d.createAction(type);item.title='shared';
  model.pages[0][4]=item;
  if(type==='indicator')d.updateIndicatorCommon(model,item,{autoAdd:true});
  assert(d.changePinnedSlot(model,4,'pin'));assert.equal(model.pages[0][4],null);assert.equal(model.pinned[4],item);
  assert(d.editPageStructure(model,{op:'append',folder:null}));assert.equal(d.visibleActions(model)[4],item);
  item.title='changed';assert.equal(d.visibleActions(model)[4].title,'changed');
  model.pages[0][4]=d.createAction('hotkey');model.pages[0][4].title='local override';
  assert(d.changePinnedSlot(model,4,'unpin'));assert.equal(model.pages[model.page][4],item);assert.equal(model.pinned[4],null);
  if(type==='indicator')assert.equal(model.indicatorCommon.autoAdd,false);
  assert(d.editPageStructure(model,{op:'append',folder:null}));assert.equal(d.visibleActions(model)[4],null);assert.equal(count(model),0);
  model.page=1;assert(d.changePinnedSlot(model,4,'pin'));assert(d.changePinnedSlot(model,4,'delete'));
  assert.equal(model.pinned[4],null);assert.equal(model.pages[0][4].title,'local override');
  model=d.migrateState(JSON.parse(JSON.stringify(model)));assert(d.editPageStructure(model,{op:'append',folder:null}));assert.equal(d.visibleActions(model)[4],null);assert.equal(count(model),0);
 }
 const bulk=d.migrateState(null);bulk.pages[0][0]=d.createAction('indicator');assert(d.changePinnedSlot(bulk,0,'pin'));
 assert.equal(d.manageIndicators(bulk,'remove',bulk.pinned[0],null).removed,1);assert.equal(count(bulk),0);
 const ghost=d.migrateState(null);ghost.pages[0][0]=d.createAction('indicator');d.updateIndicatorCommon(ghost,ghost.pages[0][0],{autoAdd:true});ghost.pages[0][0]=null;
 assert.equal(d.migrateState(ghost).indicatorCommon.autoAdd,false);
}
run(d,assert);
console.log('INDICATOR_PIN_DEDUP_OK: existing dedup, common pin/unpin/delete, override preservation, reload, no ghost, explicit folder auto-add');
