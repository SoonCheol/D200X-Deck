'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const pathModule=require('node:path');
if(!process.env.DF_II_POP_PROFILE_STAGE)throw Error('DF_II_POP_PROFILE_STAGE must point to the prepared II editor');
const C=require(pathModule.resolve(process.env.DF_II_POP_PROFILE_STAGE,'editor','deck-core.js'));
const clone=v=>JSON.parse(JSON.stringify(v));
const path='C:\\Apps\\Fusion360.exe',other='C:\\Apps\\Other.exe',unknown='C:\\Unknown.exe';
const make=(type,title)=>{const a=C.createAction(type);a.title=title;return a;};
const page=(type,title)=>[make(type,title),...Array(7).fill(null)];
function legacy(){
 const b=C.createAction('pop-menu');b.settings.popKnob=2;b.settings.popMode='foreground';
 b.settings.popSlots=page('hotkey','공통 1');b.settings.popPages=[page('text','공통 2')];
 b.settings.popFusion={path,slots:page('fusion-command','선'),pages:[page('fusion-command','원')]};
 b.settings.popApps=[{path:other,slots:page('file-open','파일'),pages:[page('text','상용구')]}];
 return b;
}
const idFor=(c,kind)=>c.profiles.find(p=>p.kind===kind).id;
test('transactional migration preserves all deck locations and deduplicates identical dedicated profiles',()=>{
 const b=legacy(),folder=C.createAction('folder');folder.children=[legacy()];
 const source={pages:[[b,folder]],pinned:[legacy()],inactiveProfiles:[{pages:[[legacy()]]}],profileTemplates:[{snapshot:{pages:[[legacy()]]}}]};
 const before=clone(source),{next,migrated}=C.migratePopProfiles(source);
 assert.equal(migrated,5);assert.deepEqual(source,before);
 const c=next.popProfileCatalog;
 assert.equal(c.profiles.length,7);
 assert.equal(c.profiles.filter(p=>p.kind==='fusion').length,1);
 assert.equal(c.profiles.filter(p=>p.kind==='app').length,1);
 const button=next.pages[0][0],links=button.settings.popProfileLinks;
 assert.deepEqual(Object.keys(links),['common']);assert.equal(button.settings.popKnob,2);
 for(const field of ['popSlots','popPages','popFusion','popApps'])assert(!Object.hasOwn(button.settings,field));
 assert.deepEqual(C.materializePopProfileAction(button,c),C.cleanAction(b));
 assert.equal(C.selectLinkedPopMenu(button,c,path,true).items[8].title,'원');
 assert.equal(C.selectLinkedPopMenu(button,c,other).items[8].title,'상용구');
 assert.equal(C.selectLinkedPopMenu(button,c,unknown).items[8].title,'공통 2');
 const again=C.migratePopProfiles(next);assert.equal(again.migrated,0);assert.deepEqual(again.next,next);
 assert.equal(C.popProfileUseCount(next,links.common),1);
});
test('different common profiles, same global dedicated profile, later registration, deletion and reattachment',()=>{
 const {next}=C.migratePopProfiles({pages:[[legacy()]]});
 const a=next.pages[0][0],links=clone(a.settings.popProfileLinks),c=next.popProfileCatalog;
 const common2=C.createPopProfile(c,{name:'별도 공용',slots:page('text','다른 공용')});
 const b=C.createAction('pop-menu');b.settings.popKnob=3;C.assignPopProfiles(b,c,{common:common2});next.pages[0].push(b);
 const fusion=idFor(c,'fusion');
 assert.equal(C.popProfileUseCount(next,fusion),2);
 C.updatePopProfile(c,fusion,{pages:[page('fusion-command','사각형')]});
 for(const item of [a,b])assert.equal(C.selectLinkedPopMenu(item,c,path,true).items[8].title,'사각형');
 assert.equal(C.selectLinkedPopMenu(a,c,unknown).items[0].title,'공통 1');
 assert.equal(C.selectLinkedPopMenu(b,c,unknown).items[0].title,'다른 공용');
 assert.equal(b.settings.popKnob,3);
 const excel='C:\\Office\\EXCEL.EXE',excelId=C.createPopProfile(c,{name:'Excel',kind:'app',path:excel,slots:page('hotkey','셀 편집')});
 for(const item of [a,b])assert.equal(C.selectLinkedPopMenu(item,c,excel).items[0].title,'셀 편집');
 b.settings.popMode='fixed';assert.equal(C.selectLinkedPopMenu(b,c,excel).items[0].title,'다른 공용');
 assert.throws(()=>C.deletePopProfile(next,common2),/사용 중/);
 assert(C.deletePopProfile(next,excelId));assert.equal(C.selectLinkedPopMenu(a,c,excel).items[0].title,'공통 1');
 next.pages[0]=[];
 const restored=C.migratePopProfiles(clone(next)).next;
 assert.equal(restored.popProfileCatalog.profiles.length,4);
 const btn=C.createAction('pop-menu');C.assignPopProfiles(btn,restored.popProfileCatalog,links);
 assert.equal(C.selectLinkedPopMenu(btn,restored.popProfileCatalog,path,true).items[8].title,'사각형');
});
test('common profile management, export/import and invalid input',()=>{
 const state={pages:[],popProfileCatalog:C.popProfileCatalog()},c=state.popProfileCatalog;
 const id=C.createPopProfile(c,{name:'기본',slots:page('hotkey','복사'),pages:[page('text','페이지 2')]});
 C.updatePopProfile(c,id,{name:'공용'});
 const cp=C.duplicatePopProfile(c,id,'복사본');C.updatePopProfile(c,cp,{slots:page('text','다른 명령')});
 const payload=C.exportPopProfile(c,id),imported=C.importPopProfile(c,payload,'가져온 프로필');
 assert.deepEqual(C.exportPopProfile(c,imported).profile,{...payload.profile,name:'가져온 프로필'});
 assert.equal(C.exportPopProfile(c,id).profile.slots[0].title,'복사');
 assert.throws(()=>C.createPopProfile(c,{name:'공용'}),/같은 이름/);
 const before=clone(c);
 assert.throws(()=>C.importPopProfile(c,{format:payload.format,profile:{...payload.profile,name:'잘못된',pages:[[null]]}}),/페이지/);
 assert.deepEqual(c,before);assert(C.deletePopProfile(state,cp));assert.equal(c.profiles.length,2);
});
test('one global profile per dedicated identity, including create, edit, duplicate, import and catalog load',()=>{
 const c=C.popProfileCatalog(),f=C.createPopProfile(c,{name:'Fusion',kind:'fusion',path});
 const app=C.createPopProfile(c,{name:'Other',kind:'app',path:other});
 const third=C.createPopProfile(c,{name:'Third',kind:'app',path:'C:\\Third.exe'});
 const before=clone(c);
 assert.throws(()=>C.createPopProfile(c,{name:'Fusion 2',kind:'fusion',path:'C:\\Different\\Fusion360.exe'}),/이미 있습니다/);
 assert.throws(()=>C.createPopProfile(c,{name:'Other 2',kind:'app',path:'c:/apps/OTHER.exe'}),/이미 있습니다/);
 assert.throws(()=>C.createPopProfile(c,{name:'Fusion as app',kind:'app',path}),/이미 있습니다/);
 assert.throws(()=>C.updatePopProfile(c,third,{path:other}),/이미 있습니다/);
 assert.throws(()=>C.duplicatePopProfile(c,app,'복사'),/복제할 수 없습니다/);
 assert.throws(()=>C.importPopProfile(c,C.exportPopProfile(c,f),'가져온 Fusion'),/이미 있습니다/);
 assert.deepEqual(c,before);
 const invalid=clone(c);invalid.profiles.push({...clone(invalid.profiles[0]),id:'pop-profile-4',name:'중복 Fusion'});invalid.seq=4;
 assert.throws(()=>C.popProfileCatalog(invalid),/이미 있습니다/);
});
test('fixed mode and common-only links; no registered dedicated profile falls back',()=>{
 const c=C.popProfileCatalog(),b=C.createAction('pop-menu');
 const common=C.createPopProfile(c,{name:'공용',slots:page('text','공용')});
 C.assignPopProfiles(b,c,{common});
 assert.equal(C.selectLinkedPopMenu(b,c,path,true).matched,false);
 const fusion=C.createPopProfile(c,{name:'Fusion',kind:'fusion',path,slots:page('fusion-command','선')});
 assert.equal(C.selectLinkedPopMenu(b,c,path,true).items[0].title,'선');
 assert.equal(C.selectLinkedPopMenu(b,c,'D:\\Updated\\Fusion360.exe',true).items[0].title,'선');
 b.settings.popMode='fixed';assert.equal(C.selectLinkedPopMenu(b,c,path,true).matched,false);
 const before=clone(b);
 assert.throws(()=>C.assignPopProfiles(b,c,{common:fusion}),/공용/);
 assert.throws(()=>C.assignPopProfiles(b,c,{common,fusion}),/공용 프로필만/);
 assert.deepEqual(b,before);
 assert.throws(()=>C.migratePopProfiles({pages:[[b]],popProfileCatalog:{profiles:[],seq:0}}),/찾지 못했습니다/);
});
test('migration prefers nonempty over empty but never silently overwrites distinct dedicated menus or paths',()=>{
 const a=legacy(),empty=C.createAction('pop-menu');
 const one=C.migratePopProfiles({pages:[[empty,a]]}).next;
 assert.equal(C.selectLinkedPopMenu(one.pages[0][0],one.popProfileCatalog,path,true).items[8].title,'원');
 const b=legacy();b.settings.popFusion.pages=[page('fusion-command','다른 원')];
 const source={pages:[[a,b]]},before=clone(source);
 assert.throws(()=>C.migratePopProfiles(source),/서로 다른 전용 메뉴/);assert.deepEqual(source,before);
 b.settings.popFusion=clone(a.settings.popFusion);b.settings.popFusion.path='D:\\Other\\Fusion360.exe';
 const beforePath=clone(source);assert.throws(()=>C.migratePopProfiles(source),/실행 경로가 다릅니다/);assert.deepEqual(source,beforePath);
});

test('POP slots retain executable timer, screenshot and other standalone actions; unsupported nesting is rejected',()=>{
 const a=C.createAction('pop-menu');a.settings.popSlots=[C.createAction('timer'),C.createAction('screenshot'),C.createAction('system-volume'),C.createAction('audio-play'),C.createAction('terminal'),C.createAction('multi'),C.createAction('pop-menu'),C.createAction('folder')];
 a.settings.popSlots[0].settings.seconds=42;
 const clean=C.cleanAction(clone(a));assert.deepEqual(clean.settings.popSlots.map(x=>x?.type||null),['timer','screenshot','system-volume','audio-play','terminal',null,null,null]);
 assert.equal(clean.settings.popSlots[0].settings.seconds,42);assert.equal(C.planAction(clean.settings.popSlots[1],0,1).kind,'system-shortcut');
 const side=C.makeSideAction({navigation:'pop-menu'});side.settings.popKnob=2;
 const state=C.migrateState({pages:[[]]});C.controlBinding(state,14).down=side;C.controlBinding(state,15).sideHold=clone(side);
 const saved=C.migrateState(clone(state));
 assert.equal(C.sideActionConfig(C.controlBinding(saved,14),14).navigation,'pop-menu');
 assert.equal(C.sharedPopAction(saved,C.controlBinding(saved,14).down).settings.popKnob,2);
 assert.equal(C.sideActionConfig(C.controlBinding(saved,15),15,'hold').navigation,'pop-menu');
});

test('one stored POP menu survives LCD, physical down/hold, profile JSON and reload',()=>{
 const a=legacy(),s=C.migrateState(null);
 a.settings.popKnob=3;s.pages[0][0]=a;
 const side=C.controlBinding(s,14);side.down=C.makeSideAction({navigation:'pop-menu'});side.sideHold=C.makeSideAction({navigation:'pop-menu'});
 const restored=C.migrateState(clone(s)),roots=C.activePopButtons(restored);
 assert.equal(roots.length,3);
 for(const root of roots){
   assert.equal(C.sharedPopAction(restored,root).settings.popKnob,3);
   assert.equal(C.selectPopMenu(C.sharedPopAction(restored,root),other).items[0].title,'파일');
   assert(!Object.hasOwn(root.settings,'popSlots'));assert(!Object.hasOwn(root.settings,'popKnob'));
 }
 const draft=C.sharedPopAction(restored,roots[2]);draft.settings.popKnob=1;draft.settings.popSlots[0].title='shared';
 assert.equal(restored.sharedPopMenu.popKnob,3);
 C.setSharedPopMenu(restored,draft);C.normalizeSharedPopMenu(restored);
 assert(roots.every(root=>C.sharedPopAction(restored,root).settings.popSlots[0].title==='shared'));
 const payload=C.exportSingleProfile(restored,restored.profileId);
 assert.equal(payload.snapshot.sharedPopMenu.popKnob,1);
 const id=C.importSingleProfile(restored,payload,'복제');assert(C.switchProfile(restored,id));
 assert(C.activePopButtons(restored).every(root=>C.sharedPopAction(restored,root).settings.popKnob===1));
 const blank=C.createProfile(restored,'빈 프로필');assert(C.switchProfile(restored,blank));assert.equal(restored.sharedPopMenu,undefined);
 assert(C.switchProfile(restored,id));assert.equal(restored.sharedPopMenu.popKnob,1);
});

test('different legacy populated menus are kept for recovery, not used as separate triggers',()=>{
 const a=legacy(),b=legacy();b.settings.popSlots[0].title='different';
 const s=C.migrateState({pages:[[a,b]]});
 assert.equal(s.legacyPopMenuConflicts.length,1);
 assert.equal(s.legacyPopMenuConflicts[0].popSlots[0].title,'different');
 assert.equal(C.sharedPopAction(s,s.pages[0][1]).settings.popSlots[0].title,a.settings.popSlots[0].title);
 assert.equal(C.migrateState(clone(s)).legacyPopMenuConflicts.length,1);
});
