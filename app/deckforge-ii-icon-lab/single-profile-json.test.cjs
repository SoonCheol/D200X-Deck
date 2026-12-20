'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const stage=process.env.DF_II_PROFILE_STAGE;
if(!stage)throw Error('DF_II_PROFILE_STAGE must point to the prepared II editor');
const C=require(path.resolve(stage,'editor','deck-core.js'));

function makeState(){
  const action=C.createAction('text');action.title='가져올 텍스트';action.settings.text='JSON 프로필 데이터';
  const plugin=C.createAction('sd-plugin');plugin.title='플러그인 버튼';
  return C.migrateState({
    pages:[[action,plugin]],page:0,profileNames:[{id:'default',name:'기본 프로필',appPath:'',smartEnabled:false}],
    profileId:'default',inactiveProfiles:[],profileSeq:1
  });
}

test('single-profile JSON import creates an independent inactive profile without changing the active profile',()=>{
  const source=makeState(),payload=C.exportSingleProfile(source,'default'),target=makeState();
  const before=JSON.stringify(C.profileSnapshot(target));
  const id=C.importSingleProfile(target,payload,'가져온 프로필');
  assert.equal(target.profileId,'default');
  assert.equal(JSON.stringify(C.profileSnapshot(target)),before);
  assert.equal(target.profileNames.length,2);
  assert.equal(target.profileNames.find(p=>p.id===id).name,'가져온 프로필');
  assert.equal(target.inactiveProfiles.find(p=>p.id===id).pages[0][0].settings.text,'JSON 프로필 데이터');
  assert.notEqual(target.inactiveProfiles.find(p=>p.id===id).pages[0][1].instanceId,source.pages[0][1].instanceId);
  assert.equal(C.switchProfile(target,id),true);
  assert.equal(target.pages[0][0].settings.text,'JSON 프로필 데이터');
});

test('single-profile JSON import validates format, structure, names, limits and Fusion scope without partial mutation',()=>{
  const target=makeState(),payload=C.exportSingleProfile(makeState(),'default');
  const before=JSON.stringify(target);
  assert.throws(()=>C.importSingleProfile(target,{...payload,format:'wrong'},'잘못된 형식'),/형식/);
  assert.throws(()=>C.importSingleProfile(target,payload,'기본 프로필'),/같은 이름/);
  assert.throws(()=>C.importSingleProfile(target,{...payload,snapshot:{...payload.snapshot,pages:[]}},'빈 프로필'),/페이지/);
  assert.equal(JSON.stringify(target),before);
  target.profileNames.push({id:'fusion-existing',name:'Fusion 연결',appPath:'',smartEnabled:true,fusionScope:{workspace:'Design',tab:'Solid'}});
  target.smartProfilesEnabled=true;
  const conflict={...payload,profile:{...payload.profile,smartEnabled:true,fusionScope:{workspace:'Design',tab:'Solid'}}};
  const afterConflict=JSON.stringify(target);
  assert.throws(()=>C.importSingleProfile(target,conflict,'Fusion 복사본'),/이미 연결/);
  assert.equal(JSON.stringify(target),afterConflict);
});

test('imported action instances are cloned and imported Smart Profile metadata is retained',()=>{
  const source=makeState();
  source.profileNames[0].appPath='C:\\Apps\\Example.exe';
  source.profileNames[0].smartEnabled=true;
  source.smartProfilesEnabled=true;
  const payload=C.exportSingleProfile(source,'default'),target=makeState();
  const id=C.importSingleProfile(target,payload,'자동 프로필');
  const profile=target.profileNames.find(p=>p.id===id);
  assert.equal(profile.appPath,'C:\\Apps\\Example.exe');
  assert.equal(profile.smartEnabled,true);
  assert.equal(target.smartProfilesEnabled,true);
  assert.notEqual(target.inactiveProfiles.find(p=>p.id===id).pages[0][1].instanceId,
    source.pages[0][1].instanceId);
});

test('confirmed duplicate import preserves profile identity, supports active and inactive replacement',()=>{
  const target=makeState(),source=makeState();
  source.pages[0][0].title='덮어쓴 내용';
  const payload=C.exportSingleProfile(source,'default'),before=JSON.stringify(target);
  assert.throws(()=>C.importSingleProfile(target,payload,'기본 프로필'),/같은 이름/);
  assert.throws(()=>C.importSingleProfile(target,payload,'기본 프로필','wrong-id'),/같은 이름/);
  assert.equal(JSON.stringify(target),before);
  assert.equal(C.importSingleProfile(target,payload,'기본 프로필','default'),'default');
  assert.equal(target.profileNames.length,1);assert.equal(target.profileId,'default');
  assert.equal(target.pages[0][0].title,'덮어쓴 내용');
  const id=C.importSingleProfile(target,payload,'복사본');
  source.pages[0][0].title='비활성 덮어쓰기';
  assert.equal(C.importSingleProfile(target,C.exportSingleProfile(source,'default'),'복사본',id),id);
  assert.equal(target.profileNames.length,2);
  assert.equal(target.pages[0][0].title,'덮어쓴 내용');
  assert.equal(target.inactiveProfiles.find(p=>p.id===id).pages[0][0].title,'비활성 덮어쓰기');
});
