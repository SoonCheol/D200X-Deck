'use strict';
/* II-owned page transactions. Preserve unknown persisted fields and action payloads.
 * Existing II state shape is taken from action-lab.js and indicator-pin.test.cjs.
 */
const {randomUUID}=require('node:crypto');
const clone=x=>JSON.parse(JSON.stringify(x));
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const own=(x,k)=>Object.hasOwn(x,k);
function validate(state){
 if(!object(state)||!Array.isArray(state.pages)||!state.pages.length||!Number.isInteger(state.page)||state.page<0||state.page>=state.pages.length)throw Error('프로필 페이지 데이터 오류');
 for(const page of state.pages){
  if(!Array.isArray(page)||page.length!==14||page.some(a=>a!==null&&!object(a)))throw Error('D200X 페이지 슬롯 데이터 오류');
 }
 if(state.pinned!==undefined&&(!Array.isArray(state.pinned)||state.pinned.length>14||state.pinned.some(a=>a!==null&&!object(a))))throw Error('고정 키 데이터 오류');
 return state;
}
function detached(state){return validate(clone(validate(state)));}
function newPage(){return Array(14).fill(null);}
function rootOnly(s){if(s.folderPath!==undefined&&(!Array.isArray(s.folderPath)||s.folderPath.length))throw Error('폴더 내부 편집은 별도 구현이 필요합니다.');}
function visibleActions(s){
 validate(s);rootOnly(s);
 const page=s.pages[s.page];
 return page.map((a,i)=>a??(i<13?s.pinned?.[i]??null:null));
}
function selectPage(state,index){
 const next=detached(state);rootOnly(next);
 if(!Number.isInteger(index)||index<0||index>=next.pages.length)throw Error('페이지 번호 오류');
 next.page=index;next.selected=null;return next;
}
function regenerateActionInstances(action,idFactory){
 if(!object(action))return;
 // Only recognized external actions have host-owned instance identities.
 // Do not walk arbitrary plugin settings: they are opaque original data.
 if(action.type==='sd-plugin')action.instanceId=idFactory();
 if(object(action.pressActions))for(const a of Object.values(action.pressActions))regenerateActionInstances(a,idFactory);
 if(object(action.slots))for(const a of Object.values(action.slots))regenerateActionInstances(a,idFactory);
 if(Array.isArray(action.children))for(const a of action.children)regenerateActionInstances(a,idFactory);
 if(Array.isArray(action.pages))for(const p of action.pages)if(Array.isArray(p))for(const a of p)regenerateActionInstances(a,idFactory);
}
function editPage(state,{op,index=state?.page,idFactory=randomUUID}={}){
 const next=detached(state);rootOnly(next);
 if(!Number.isInteger(index)||index<0||index>=next.pages.length)throw Error('페이지 번호 오류');
 // Parallel page metadata and bindings must be handled explicitly, not lost or shifted.
 if((next.controls&&Object.keys(next.controls).length)||own(next,'pageNames')||own(next,'pageIds')||own(next,'pageBackgrounds'))throw Error('페이지별 부가 데이터 연결 검증이 필요합니다.');
 if(op==='remove'){
  if(next.pages.length===1)throw Error('마지막 페이지는 삭제할 수 없습니다.');
  next.pages.splice(index,1);next.page=Math.min(index,next.pages.length-1);
 }else if(['append','insert','duplicate'].includes(op)){
  if(next.pages.length>=10)throw Error('새 페이지는 최대 10개입니다. 기존 데이터는 유지합니다.');
  const page=op==='duplicate'?clone(next.pages[index]):newPage();
  if(op==='duplicate')for(const a of page)regenerateActionInstances(a,idFactory);
  const at=op==='append'?next.pages.length:op==='insert'?index:index+1;
  next.pages.splice(at,0,page);next.page=at;
 }else throw Error('지원하지 않는 페이지 편집');
 next.selected=null;return validate(next);
}
function assignSlot(state,index,action){
 const next=detached(state);rootOnly(next);
 if(!Number.isInteger(index)||index<0||index>=13||!(action===null||object(action)))throw Error('일반 LCD 슬롯만 편집할 수 있습니다.');
 if(next.pages[next.page][index]===null&&next.pinned?.[index])throw Error('상속된 고정 키는 별도로 편집해야 합니다.');
 next.pages[next.page][index]=clone(action);return next;
}
module.exports={validate,visibleActions,selectPage,editPage,assignSlot};
