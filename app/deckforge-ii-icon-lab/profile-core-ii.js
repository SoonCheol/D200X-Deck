'use strict';
/* Shared browser/Node profile navigation. Uses only II's surviving documented
 * fields and call sites. Unknown legacy layouts are rejected, never migrated
 * into an empty state. No automatic import from another product. */
(function(root){
 const copy=v=>JSON.parse(JSON.stringify(v));
 const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const uid=()=>globalThis.crypto.randomUUID();
 const blank=()=>Array(14).fill(null);
 const validPage=p=>Array.isArray(p)&&p.length===14&&p.every(a=>a===null||obj(a));
 const validPages=p=>Array.isArray(p)&&p.length>0&&p.every(validPage);
 const fail=message=>{throw Error(message);};
 function currentRoot(s){
  if(!obj(s)||!validPages(s.pages)||!Number.isInteger(s.page)||s.page<0||s.page>=s.pages.length)fail('프로필 페이지 오류');
  return s.pages[s.page];
 }
 function folderPages(folder){
  // New independent folders use pages + pageIndex. Existing unknown folder
  // payloads remain untouched and must be explicitly mapped before editing.
  if(folder?.type!=='folder'||!validPages(folder.pages)||!Number.isInteger(folder.pageIndex)||folder.pageIndex<0||folder.pageIndex>=folder.pages.length)fail('폴더 데이터 형식 미확인');
  return folder.pages;
 }
 function chain(s){
  let p=currentRoot(s),folder=null;const nodes=[];
  if(!Array.isArray(s.folderPath)||s.folderPath.length>8)fail('폴더 경로 오류');
  for(const i of s.folderPath){
   if(!Number.isInteger(i)||i<0||i>=13)fail('폴더 슬롯 오류');
   folder=p[i];folderPages(folder);nodes.push(folder);p=folder.pages[folder.pageIndex];
  }
  return {page:p,folder,nodes};
 }
 function activeFolder(s){return chain(s).folder;}
 function currentPage(s){return chain(s).page;}
 function visibleActions(s){
  const {page,folder}=chain(s);
  if(folder)return page.slice();
  if(s.pinned!==undefined&&(!Array.isArray(s.pinned)||s.pinned.length>14))fail('고정 키 데이터 오류');
  return page.map((a,i)=>a??(i<13?s.pinned?.[i]??null:null));
 }
 function folderPageCount(s){return activeFolder(s)?.pages.length||0;}
 function enterFolder(s,i){
  if(!Number.isInteger(i)||i<0||i>=13||s.folderPath.length>=8)return false;
  const f=currentPage(s)[i];if(f?.type!=='folder')return false;folderPages(f);
  s.folderPath.push(i);s.selected=null;return true;
 }
 function leaveFolder(s){chain(s);if(!s.folderPath.length)return false;s.folderPath.pop();s.selected=null;return true;}
 function changeFolderPage(s,i){const f=activeFolder(s);if(!f||!Number.isInteger(i)||i<0||i>=f.pages.length)return false;f.pageIndex=i;s.selected=null;return true;}
 function newFolder(){return {type:'folder',title:'폴더',settings:{},pages:[blank()],pageIndex:0};}
 function walkActions(s,fn){
  const seen=new Set();
  function visit(a){
   if(!obj(a)||seen.has(a))return;seen.add(a);fn(a);
   if(obj(a.pressActions))for(const x of Object.values(a.pressActions))visit(x);
   if(obj(a.slots))for(const x of Object.values(a.slots))visit(x);
   if(Array.isArray(a.children))for(const x of a.children)visit(x);
   if(Array.isArray(a.pages))for(const p of a.pages)if(Array.isArray(p))for(const x of p)visit(x);
  }
  for(const p of s.pages||[])if(Array.isArray(p))for(const a of p)visit(a);
  for(const a of s.pinned||[])visit(a);
  // Controls are an independent known scope; do not inspect pluginSettings.
  const controls=s.controls;
  if(obj(controls)){
   const bindings=[...(Array.isArray(controls.global)?controls.global:[]),...(Array.isArray(controls.pages)?controls.pages.flat():[])];
   for(const b of bindings)if(obj(b))for(const key of ['down','up','left','right','single','double','hold','pressLeft','pressRight'])visit(b[key]);
  }
 }
 function walkSdkActions(s,fn){walkActions(s,a=>{if(a.type==='sd-plugin')fn(a);});}
 function renew(s,idFactory=uid){walkSdkActions(s,a=>{a.instanceId=idFactory();});}
 const registryKeys=new Set(['profileId','profileNames','inactiveProfiles','id']);
 function profileSnapshot(s){
  currentRoot(s);
  const result={};for(const [k,v] of Object.entries(s))if(!registryKeys.has(k))result[k]=copy(v);
  return result;
 }
 function registry(s){
  if(!Array.isArray(s.profileNames)||!Array.isArray(s.inactiveProfiles)||typeof s.profileId!=='string')fail('프로필 등록 형식 오류');
  const ids=s.profileNames.map(x=>x?.id);
  if(ids.some(x=>typeof x!=='string'||!x)||new Set(ids).size!==ids.length||!ids.includes(s.profileId)||s.inactiveProfiles.length!==ids.length-1)fail('프로필 ID 오류');
  const actual=new Set([s.profileId]);
  for(const p of s.inactiveProfiles){if(!obj(p)||!ids.includes(p.id)||actual.has(p.id))fail('프로필 중복 또는 누락');currentRoot(p);actual.add(p.id);}
 }
 function switchProfile(s,id){
  registry(s);if(id===s.profileId)return true;
  const at=s.inactiveProfiles.findIndex(p=>p.id===id);if(at<0)return false;
  const prev={id:s.profileId,...profileSnapshot(s)},next=profileSnapshot(s.inactiveProfiles[at]);
  next.folderPath=[];next.selected=null;
  const inactive=s.inactiveProfiles.slice();inactive[at]=prev;
  for(const k of Object.keys(s))if(!registryKeys.has(k))delete s[k];
  Object.assign(s,next,{profileId:id,inactiveProfiles:inactive});return true;
 }
 function createProfile(s,name,duplicate=false,sourceId=s.profileId,idFactory=uid){
  registry(s);if(typeof name!=='string'||!name.trim())return false;
  const source=sourceId===s.profileId?s:s.inactiveProfiles.find(p=>p.id===sourceId);
  if(duplicate&&!source)return false;
  const id=idFactory();if(s.profileNames.some(p=>p.id===id))fail('프로필 ID 충돌');
  const p=duplicate?profileSnapshot(source):{pages:[blank()],page:0,pinned:blank(),folderPath:[],selected:null};
  if(duplicate){
   // Refuse duplication of unmapped control trees rather than retain shared
   // plugin instance identities. The original profile is never modified.
   if(p.controls&&Object.keys(p.controls).some(k=>!['scopes','global','pages'].includes(k)))fail('노브/측면 복제 형식 미확인');
   renew(p,idFactory);
  }
  p.folderPath=[];p.selected=null;s.profileNames.push({id,name:name.trim()});s.inactiveProfiles.push({id,...p});return id;
 }
 function editPageStructure(s,{op,index,folder=null,idFactory=uid}={}){
  const current=activeFolder(s);if(current!==folder)return false;
  const owner=folder||s,prop=folder?'pageIndex':'page',pages=owner.pages;
  const at=index??owner[prop];
  if(!Number.isInteger(at)||at<0||at>=pages.length)return false;
  if(owner.controls&&Object.keys(owner.controls).length||['pageNames','pageIds','pageBackgrounds'].some(k=>Object.hasOwn(owner,k)))fail('페이지 부가 데이터 매핑 확인 필요');
  if(op==='remove'){if(pages.length===1)return false;pages.splice(at,1);owner[prop]=Math.min(at,pages.length-1);}
  else if(['append','insert','duplicate'].includes(op)){
   if(pages.length>=10)return false;
   const p=op==='duplicate'?copy(pages[at]):blank();
   if(op==='duplicate')renew({pages:[p]},idFactory);
   const dst=op==='append'?pages.length:op==='insert'?at:at+1;pages.splice(dst,0,p);owner[prop]=dst;
  }else return false;
  s.selected=null;return true;
 }
 function setIndicatorPinned(s,index,value){
  if(activeFolder(s)||!Number.isInteger(index)||index<0||index>=13)return false;
  const page=currentRoot(s),pinned=s.pinned??blank(),a=visibleActions(s)[index];
  if(a?.type!=='indicator')return false;
  if(value){
   if(pinned[index]&&pinned[index]!==a)return false;
   pinned[index]=a;if(page[index]===a)page[index]=null;
  }else{
   if(!pinned[index]||page[index]!==null)return false;
   page[index]=pinned[index];pinned[index]=null;
  }
  s.pinned=pinned;return true;
 }
 function indicatorPinState(s,index){return {checked:!activeFolder(s)&&currentRoot(s)[index]===null&&s.pinned?.[index]?.type==='indicator'};}
 function runtimeActionKey(s,index,gesture='down'){const {nodes}=chain(s);return JSON.stringify([s.profileId,s.page,s.folderPath,nodes.map(f=>f.pageIndex),index,gesture]);}
 const api={currentPage,activeFolder,visibleActions,folderPageCount,enterFolder,leaveFolder,changeFolderPage,newFolder,walkSdkActions,profileSnapshot,switchProfile,createProfile,editPageStructure,setIndicatorPinned,indicatorPinState,runtimeActionKey};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.IIProfileCore=api;
})(typeof globalThis==='object'?globalThis:this);
