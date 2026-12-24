'use strict';
(()=>{
const deviceKinds=new Set(['brightness','sleep','device-brightness','gesture-test']);
const composites=new Set(['multi','multi-switch','random','logic']);
const navKinds=new Set(['folder','profile','previous','next','goto','indicator']);
const haKinds=new Set(['ha-toggle','ha-sensor','ha-temp-humidity','ha-other']);
const pendingKinds=new Set(['virtual','sd-plugin']);
const supported=id=>ACTIONS.has(id)&&!pendingKinds.has(id)&&(MULTI_ALLOWED.includes(id)||deviceKinds.has(id)||composites.has(id)||navKinds.has(id)||haKinds.has(id)||window.IIGitHub.isGitHub(id)||id==='fusion-command'||id==='pop-menu'||window.IIMarqueeTest.isTest(id));
const executable=id=>supported(id)&&!deviceKinds.has(id);
const simple=id=>MULTI_ALLOWED.includes(id)&&(executable(id)||(deviceOnline&&['brightness','device-brightness'].includes(id)));
let busy=false;
const activeRuns=new Map();
let deviceOnline=false;
window.deckBridge.onStatus(s=>{deviceOnline=!!s?.connected;const selected=DeckCore.visibleActions(state)[state.selected];if(deviceKinds.has(selected?.type)&&selected.type!=='gesture-test')renderInspector();});
const foldKey='deckforge-ii-basic-action-folds';
const folds=new Set();try{const saved=JSON.parse(localStorage.getItem(foldKey)||'[]');if(Array.isArray(saved))for(const x of saved)if(typeof x==='string')folds.add(x);}catch{}
const saveFolds=()=>{try{localStorage.setItem(foldKey,JSON.stringify([...folds]));}catch{}};
const categoryColors={"D200X 장치·화면":"#8BC5F8","D200X 탐색":"#85D9DB","앱·파일·웹 실행":"#83D5AB","멀티미디어":"#C6A5F5","윈도우 창 관리":"#AEBBFF","키보드·마우스":"#F4D477","자동화·순차 동작":"#F3A4AB","POP 메뉴":"#F8C0D8","유틸리티":"#96CDBF","편집 작업 도구":"#DAB7EB","Home Assistant":"#70D2F2","GitHub":"#DCE1EA","Fusion":"#F5B16E","GitHub 마퀴 검증":"#A0F0D5"};
const orderKey='deckforge-ii-action-category-order-v1';
function defaultOrder(){return [...CATALOG.filter(([name])=>name!=='플러그인 · Home Assistant').map(([name])=>name),...externalCatalog.map(p=>(p.format==='elgato'?'elgato:':'ulanzi:')+p.uuid)];}
function categoryOrder(){const defaults=defaultOrder();let saved=[];try{const value=JSON.parse(localStorage.getItem(orderKey)||'[]');if(Array.isArray(value))saved=value;}catch{}return [...new Set([...saved.filter(name=>defaults.includes(name)),...defaults])];}
function storeCategoryOrder(order){try{localStorage.setItem(orderKey,JSON.stringify(order));return true;}catch(e){status('카테고리 순서 저장 실패: '+String(e.message||e));return false;}}
function moveCategory(from,to,after){const order=categoryOrder();if(from===to||!order.includes(from)||!order.includes(to))return false;const next=order.filter(name=>name!==from);next.splice(next.indexOf(to)+(after?1:0),0,from);if(!storeCategoryOrder(next))return false;const root=document.getElementById('library-list'),rows=[...root.children],before=new Map(rows.map(el=>[el.dataset.category,el.getBoundingClientRect().top]));window.iconLabRenderLibrary();if(!matchMedia('(prefers-reduced-motion: reduce)').matches)for(const el of root.children){const old=before.get(el.dataset.category);if(old!==undefined){const dy=old-el.getBoundingClientRect().top;if(dy)el.animate([{transform:'translateY('+dy+'px)'},{transform:'translateY(0)'}],{duration:160,easing:'ease-out'});}}return true;}
window.IIActionCategories={order:categoryOrder,reset(){if(!storeCategoryOrder(defaultOrder()))return false;window.iconLabRenderLibrary();return true;}};
let draggedCategory=null;
function bindCategoryMove(section,header,category,query,label=category){const grip=document.createElement('button');grip.type='button';grip.className='ii-category-grip';grip.textContent='⠿';grip.title=query?'검색을 지우면 순서를 바꿀 수 있습니다.':'드래그하여 순서 변경 · Alt+↑/↓';grip.setAttribute('aria-label',label+' 순서 이동');grip.draggable=!query;grip.disabled=!!query;header.append(grip);
 grip.addEventListener('dragstart',e=>{if(query){e.preventDefault();return;}draggedCategory=category;e.dataTransfer.setData('application/x-deckforge-category',category);e.dataTransfer.effectAllowed='move';section.classList.add('ii-category-dragging');});
 grip.addEventListener('dragend',()=>{draggedCategory=null;document.querySelectorAll('.ii-category-dragging,.ii-category-before,.ii-category-after').forEach(el=>el.classList.remove('ii-category-dragging','ii-category-before','ii-category-after'));});
 grip.addEventListener('keydown',e=>{if(!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const order=[...document.querySelectorAll('#library-list .ii-action-category')].map(el=>el.dataset.category),delta=e.key==='ArrowUp'?-1:1,target=order[order.indexOf(category)+delta];if(target&&moveCategory(category,target,delta>0))[...document.querySelectorAll('#library-list .ii-action-category')].find(el=>el.dataset.category===category)?.querySelector('.ii-category-grip')?.focus();});
 const accepts=e=>!query&&draggedCategory&&draggedCategory!==category&&Array.from(e.dataTransfer?.types||[]).includes('application/x-deckforge-category');
 const after=e=>{const rect=header.getBoundingClientRect();return e.clientY>=rect.top+rect.height/2;};
 header.addEventListener('dragover',e=>{if(!accepts(e))return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';section.classList.toggle('ii-category-after',after(e));section.classList.toggle('ii-category-before',!after(e));});
 header.addEventListener('dragleave',e=>{if(!header.contains(e.relatedTarget))section.classList.remove('ii-category-before','ii-category-after');});
 header.addEventListener('drop',e=>{if(!accepts(e))return;e.preventDefault();e.stopPropagation();const from=e.dataTransfer.getData('application/x-deckforge-category');const below=after(e);draggedCategory=null;section.classList.remove('ii-category-before','ii-category-after');moveCategory(from,category,below);});
}
window.iconLabSupports=id=>!II_RETIRED_ACTIONS.has(id)&&supported(id);
function status(message){window.d200xActionStatus?.(message);const node=document.getElementById('ii-action-status');if(node)node.textContent=message;}
const log=record=>window.deckBridge.labLog(record).catch(()=>{});
function configureHA(id,index){if(id==='pop-menu'){document.querySelector('#ii-action-settings')?.click();return;}if(id==='fusion-command'){document.querySelector('#ii-action-settings')?.click();return;}const page=window.IIGitHub.isGitHub(id)?'github':haKinds.has(id)?'ha':null;if(!page)return;const initial=scope();void (page==='fusion'?window.IISettings.needsFusion():page==='github'?window.IISettings.needsGitHub():window.IISettings.needsHA()).then(needed=>{if(!needed||scope()!==initial||state.selected!==index)return;window.IISettings.open(page,()=>{if(scope()===initial&&state.selected===index)document.querySelector('#ii-action-settings')?.click();});}).catch(e=>status(String(e.message||e)));}
window.iconLabConfigureIntegration=configureHA;
window.iconLabAssignAction=(id,index=state.selected,drop=false,confirmed=false)=>{
 if(popInline){status('POP 슬롯으로 액션을 드래그하세요.');return;}
 if(/^(?:ulanzi|elgato)::/.test(String(id)))return window.IIExternalAssignments.assign(id,index,confirmed);
 if(II_RETIRED_ACTIONS.has(id)||!supported(id)||!Number.isInteger(index)||index<0)return;
 if(id==='pop-menu'&&(index===13||index>=16||(index<13&&!drop&&index===state.selected&&activePressTab!=='single'))){status('POP는 일반 LCD 버튼 또는 측면 단추에 등록할 수 있습니다.');return;}
 if(id==='pop-menu'&&(index===14||index===15)){if(inspectorSession?.dirty){showInspectorLeaveDialog(()=>window.iconLabAssignAction(id,index,drop,confirmed));return;}const gesture=controlGesture==='hold'?'hold':'down',binding=DeckCore.controlBinding(state,index);if(binding?.[gesture==='hold'?'sideHold':'down']?.type!=='pop-menu')assignSideControl(index,gesture,{navigation:'pop-menu'},false);else choose(index);controlGesture=gesture;renderControlInspector();document.querySelector('[data-side-pop-settings="'+gesture+'"]')?.click();return;}
 if(index>=14&&index<=18){const rotation=index>=16&&controllerTab==='Encoder'&&knobActionIds.has(id)&&['system-volume','system-scroll','edit-history','window-switch','desktop-switch','device-brightness','system-zoom','previous','next'].includes(id);controlDrop(index,id,rotation?'down':controlGesture,rotation);return;}
 if(index>=13)return;
 if(busy||activeRuns.size){status('실행 중에는 액션을 바꿀 수 없습니다.');return;}
 if(!drop&&index===state.selected&&activePressTab!=='single'&&pressIsOrdinary(DeckCore.visibleActions(state)[index])){if(setPressSlot(index,activePressTab,newAction(id),false))configureHA(id,index);return;}
 if(inspectorSession?.dirty){showInspectorLeaveDialog(()=>window.iconLabAssignAction(id,index,drop,confirmed));return;}
 const old=currentPage()[index],occupied=DeckCore.visibleActions(state)[index],next=newAction(id);
 if(drop&&occupied&&!confirmed){
  if(document.querySelector('#ii-replace-action[open]'))return;
  const dialog=document.createElement('dialog');dialog.id='ii-replace-action';dialog.className='inspector-unsaved-dialog';
  const title=document.createElement('strong');title.textContent='액션 변경 확인';
  const message=document.createElement('p');message.textContent='기존 '+(ACTIONS.get(occupied.type)?.label||occupied.type)+' 액션을 '+(ACTIONS.get(id)?.label||id)+'(으)로 변경하시겠습니까?';
  const footer=document.createElement('div');footer.className='inspector-unsaved-actions';
  const page=currentPage();
  footer.append(createInspectorCommand('취소',()=>{dialog.close();dialog.remove();}),createInspectorCommand('변경',()=>{
   dialog.close();dialog.remove();if(currentPage()===page&&DeckCore.visibleActions(state)[index]===occupied)window.iconLabAssignAction(id,index,true,true);
  },'primary'));
  dialog.append(title,message,footer);document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();return;
 }
 if(old?.type===id){choose(index);if(!drop||id!=='pop-menu')configureHA(id,index);return;}
 if(!drop&&old&&pressIsOrdinary(old)&&pressActionAssigned(old)&&DeckCore.PRESS_ACTION_TYPES.includes(id)){if(setPressSlot(index,'single',next,true))configureHA(id,index);return;}
 // A different action starts with its own title, artwork and defaults.
 // Explicit catalogue assignment after the unsaved-edit guard.
 const page=currentPage(),previous=page[index],previousSelected=state.selected,previousSession=inspectorSession,previousTab=activePressTab;
 inspectorSession=null;activePressTab='single';page[index]=next;state.selected=index;
 if(!persist(false)){page[index]=previous;state.selected=previousSelected;inspectorSession=previousSession;activePressTab=previousTab;render();return;}
 render();
 log({event:'action-select',slot:index,type:id});if(!drop||id!=='pop-menu')configureHA(id,index);
};
// Existing built-in actions with verified rotation bindings or useful knob
// press/gesture assignments. Do not invent new executable actions.
const knobActionIds=new Set(['system-volume','system-mute','system-scroll','system-zoom','edit-history','window-switch','desktop-switch','device-brightness','previous','next','goto','profile','hotkey','hotkey-switch','media','fusion-command']);
let controllerTab='Keypad',lastPanelSelection=null;
let externalCatalog=[],catalogRevision=0;
const externalId=(p,a)=>(p.format==='elgato'?'elgato::':'ulanzi::')+p.uuid+'::'+a.uuid;
async function refreshExternalCatalog(){
 const revision=++catalogRevision;
 const value=await window.deckBridge.externalList({device:'D200X',includeIcons:true});
 if(revision!==catalogRevision)return value;
 const oldSignature=JSON.stringify(externalCatalog.map(p=>[p.uuid,p.trusted,p.supported,p.version,p.actions.map(a=>a.uuid)]));
 externalCatalog=value.plugins.filter(p=>p.assignmentReady!==false);
 if(oldSignature!==JSON.stringify(externalCatalog.map(p=>[p.uuid,p.trusted,p.supported,p.version,p.actions.map(a=>a.uuid)]))){externalGeneration++;window.scheduleDeckSync?.(0);}
 if(/^(?:ulanzi|elgato)::/.test(exactActionId||'')&&!externalChoices().some(v=>v.id===exactActionId)){
  exactActionId=null;document.getElementById('action-search').value='';document.getElementById('action-search-clear').hidden=true;
 }
 window.iconLabRenderLibrary();return value;
}
function externalChoices(){
 return externalCatalog.flatMap(p=>p.actions.filter(a=>window.IIActionPanel.externalIncludes(a)).map(a=>({id:externalId(p,a),label:a.name,group:p.name})));
}
window.IIExternalCatalog={refresh:refreshExternalCatalog,choices:externalChoices};
// The existing SDK action model already has persistent UUIDs and instance IDs.
// A runtime discriminator keeps these out of the old Stream Deck SDK route.
const isExternal=item=>item?.type==='sd-plugin'&&['ulanzi-original','elgato-original'].includes(item.settings?.runtime);
const externalInfo=item=>externalCatalog.flatMap(p=>p.actions.map(a=>({p,a}))).find(({p,a})=>p.uuid===item?.settings?.pluginUUID&&a.uuid===item?.settings?.actionUUID&&(p.format==='elgato')===(item?.settings?.runtime==='elgato-original'));
const externalAt=(source,slot)=>slot<13?DeckCore.visibleActions(source)[slot]:slot>=16&&slot<=18?DeckCore.controlBinding(source,slot)?.down:null;
const externalFrames=new Map();
let externalToken=null,externalTask=Promise.resolve(null),externalGeneration=0;
function externalEntries(source){
 const result=[];for(const slot of [...Array(13).keys(),16,17,18]){
  const item=externalAt(source,slot);if(isExternal(item))result.push({slot,...(item.settings.runtime==='elgato-original'?{format:'elgato'}:{}),pluginUUID:item.settings.pluginUUID,actionUUID:item.settings.actionUUID,instanceId:item.instanceId,settings:item.settings.pluginSettings||{}});
 }return result;
}
async function openExternalInspector(slot,item){
 const info=externalInfo(item);if(!info?.p.trusted||!info.p.supported||!info.a.propertyInspector)return false;
 if(inspectorSession?.dirty){status('먼저 변경 사항을 저장하세요.');return false;}
 await externalTask;
 if(!isExternal(externalAt(state,slot))||externalAt(state,slot).instanceId!==item.instanceId)return false;
 return window.deckBridge.externalInspector(slot,item.instanceId);
}
const externalById=id=>externalCatalog.flatMap(p=>p.actions.map(a=>({p,a}))).find(({p,a})=>externalId(p,a)===id);
function externalCanAssign(id,index){
 const info=externalById(id);
 return !!(info?.p.trusted&&info.p.supported&&Number.isInteger(index)&&(index>=0&&index<13||index>=16&&index<=18)&&info.a.controllers.includes(index>=16?'Encoder':'Keypad'));
}
// Drag data is protected until drop; MIME markers allow compatible hover without selecting targets.
function externalDragAllowed(event,index){
 const types=Array.from(event.dataTransfer?.types||[]);
 if(!types.includes('application/x-deckforge-external-action'))return true;
 return index>=0&&index<13?types.includes('application/x-deckforge-external-keypad'):index>=16&&index<=18?types.includes('application/x-deckforge-external-encoder'):false;
}
function assignExternal(id,index,confirmed=false){
 if(popInline){status('POP 편집 중에는 외부 액션을 등록할 수 없습니다.');return false;}
 const info=externalById(id);
 if(!info?.p.trusted||!info.p.supported)return false;
 if(!externalCanAssign(id,index)){status('이 액션을 지원하는 버튼 또는 노브를 선택하세요.');return false;}
 if(inspectorSession?.dirty){showInspectorLeaveDialog(()=>assignExternal(id,index,confirmed));return false;}
 if(inspectorEditing||busy||activeRuns.size)return false;
 const occupied=externalAt(state,index),binding=index>=16?DeckCore.controlBinding(state,index):null;
 if(isExternal(occupied)&&occupied.settings.runtime===(info.p.format==='elgato'?'elgato-original':'ulanzi-original')&&occupied.settings.pluginUUID===info.p.uuid&&occupied.settings.actionUUID===info.a.uuid){choose(index);return true;}
 if(!confirmed&&(occupied||binding?.autoAssign||binding?.left||binding?.right||binding?.holdLeft||binding?.holdRight||binding?.mode==='stack')){
  if(document.querySelector('#ii-replace-action[open]'))return false;
  const dialog=document.createElement('dialog');dialog.id='ii-replace-action';dialog.className='inspector-unsaved-dialog';
  const title=document.createElement('strong');title.textContent='액션 변경 확인';
  const message=document.createElement('p');message.textContent=index>=16?'이 노브의 전체 입력을 외부 플러그인에 할당하시겠습니까? 기존 회전 설정은 유지됩니다.':'기존 버튼 액션을 변경하시겠습니까?';
  const footer=document.createElement('div');footer.className='inspector-unsaved-actions';
  const page=currentPage(),snapshot=JSON.stringify(binding||occupied);
  footer.append(createInspectorCommand('취소',()=>{dialog.close();dialog.remove();}),createInspectorCommand('변경',()=>{
   dialog.close();dialog.remove();if(currentPage()===page&&JSON.stringify(index>=16?DeckCore.controlBinding(state,index):externalAt(state,index))===snapshot)assignExternal(id,index,true);
  },'primary'));
  dialog.append(title,message,footer);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();return false;
 }
 const item=DeckCore.createAction('sd-plugin');item.title=info.a.name;item.settings={...item.settings,runtime:info.p.format==='elgato'?'elgato-original':'ulanzi-original',pluginUUID:info.p.uuid,actionUUID:info.a.uuid,actionName:info.a.name};
 const page=currentPage(),previous=page[index],oldDown=binding?.down,oldSelection=state.selected,oldSession=inspectorSession,oldTab=activePressTab,oldGesture=controlGesture;
 inspectorSession=null;state.selected=index;activePressTab='single';controlGesture='down';
 if(binding)binding.down=item;else page[index]=item;
 if(!persist(false)){if(binding)binding.down=oldDown;else page[index]=previous;state.selected=oldSelection;inspectorSession=oldSession;activePressTab=oldTab;controlGesture=oldGesture;render();return false;}
 render();
 if(info.a.propertyInspector)void openExternalInspector(index,item).catch(e=>status(String(e.message||e)));
 return true;
}
// Copy settings into the detached new profile, not the source or host database.
async function duplicateProfileWithExternalSettings(name,sourceId){
 if(profileStorageFailure)throw Error('프로필 저장 기능을 확인하세요.');
 if(inspectorEditing||inspectorSession?.dirty||nativeGridBusy||nativeGridDrag)throw Error('속성 편집 및 진행 중인 작업을 먼저 마치세요.');
 const before=JSON.stringify(state),next=JSON.parse(before);
 const original=sourceId===next.profileId?next:next.inactiveProfiles.find(p=>p.id===sourceId);
 if(!original||!next.profileNames.some(p=>p.id===sourceId))throw Error('원본 프로필을 찾지 못했습니다.');
 const source=DeckCore.profileSnapshot(original),oldActions=[];
 DeckCore.walkSdkActions(source,a=>{if(isExternal(a))oldActions.push(a);});
 const id=DeckCore.createProfile(next,name,true,sourceId);
 if(!id)return false;
 const destination=next.inactiveProfiles.find(p=>p.id===id),newActions=[];
 DeckCore.walkSdkActions(destination,a=>{if(isExternal(a))newActions.push(a);});
 if(oldActions.length!==newActions.length)throw Error('외부 액션 복사 구조 불일치');
 const entries=oldActions.map(a=>({...((a.settings.runtime==='elgato-original')?{format:'elgato'}:{}),pluginUUID:a.settings.pluginUUID,actionUUID:a.settings.actionUUID,instanceId:a.instanceId,settings:a.settings.pluginSettings||{}}));
 const values=entries.length?await window.deckBridge.externalReadSettings(entries):[];
 if(!Array.isArray(values)||values.length!==entries.length)throw Error('외부 설정 읽기 실패');
 for(let i=0;i<entries.length;i++){
  const a=newActions[i],e=entries[i],v=values[i];
  if(a.instanceId===e.instanceId||a.settings.pluginUUID!==e.pluginUUID||a.settings.actionUUID!==e.actionUUID||!v||typeof v!=='object'||Array.isArray(v))throw Error('외부 액션 복사 검증 실패');
  a.settings.pluginSettings=JSON.parse(JSON.stringify(v));
 }
 if(profileStorageFailure||inspectorEditing||inspectorSession?.dirty||nativeGridBusy||nativeGridDrag||JSON.stringify(state)!==before)throw Error('편집 상태가 변경되었습니다. 프로필 복제를 다시 실행하세요.');
 if(!DeckCore.switchProfile(next,id))throw Error('복사본 프로필 전환 실패');
 const previous=state,session=inspectorSession;
 state=next;inspectorSession=null;
 // II currently persists through the existing localStorage fallback.
 if(!persist(false)){state=previous;inspectorSession=session;throw Error('프로필 저장 실패. 원본을 보존했습니다.');}
 controlGesture='down';render();
 return id;
}
window.IIExternalAssignments={
 duplicateProfile:duplicateProfileWithExternalSettings,
 is:isExternal,info:externalInfo,at:externalAt,assign:assignExternal,canAssign:externalCanAssign,dragAllowed:externalDragAllowed,descriptors:externalEntries,
 revision:()=>externalGeneration,
 // Use the same $UA1 title/icon contract as the existing wide compositor.
 knobFeedback(index){
  const item=externalAt(state,index),frame=externalFrames.get(index);
  if(!isExternal(item)||frame?.context?.actionid!==item.instanceId||frame.layout!=='$UA1')return null;
  const title=frame.feedback?.title?.text,icon=frame.feedback?.icon?.image;
  return {...(typeof title==='string'?{title}:{}),...(typeof icon==='string'?{icon}:{})};
 },
 enter(token,entries){
  externalToken=token;externalFrames.clear();
  externalTask=window.deckBridge.externalReconcile(token,entries).then(result=>{if(token===externalToken&&result.errors?.length)status(result.errors.map(e=>'외부 액션 '+e.slot+': '+e.message).join(' · '));return result;}).catch(e=>{status(String(e.message||e));return {errors:[{message:String(e.message||e)}]};});
  return externalTask;
 },
 visual(item,index){
  const info=externalInfo(item),frame=externalFrames.get(index);
  const live=frame?.context?.actionid===item.instanceId?frame:null,art=live?live.image:info?.a.iconData;
  return {...item,icon:art?{kind:'file',value:art}:live?null:item.icon,title:live?live.title:item.title,titleStyle:{...item.titleStyle,visible:live?live.showTitle!==false:item.titleStyle?.visible!==false}};
 },
 availability(item){const info=externalInfo(item);return !info?'플러그인 미설치 또는 액션 누락':!info.p.supported?'실행 환경 미지원':!info.p.trusted?'실행 승인 필요':'';},
 inspector:openExternalInspector,
 async preview(slot,item,gesture='down'){
  if(inspectorSession?.dirty)throw Error('먼저 변경 사항을 저장하세요.');
  if(!isExternal(item))throw Error('외부 액션이 없습니다.');
  const token=externalToken;await externalTask;
  if(token!==externalToken||externalAt(state,slot)?.instanceId!==item.instanceId)throw Error('동작 대상이 변경되었습니다.');
  const ok=await window.deckBridge.externalPreview(slot,item.instanceId,gesture);
  if(!ok)throw Error('외부 액션 실행 이벤트가 처리되지 않았습니다.');
  status('외부 액션 실행 이벤트 전달 완료');return true;
 },
 removeKnob(index,binding){
  if(inspectorSession?.dirty||!confirm('외부 노브 액션을 삭제하시겠습니까?'))return false;
  const old=binding.down;binding.down=null;if(!persist(false)){binding.down=old;return false;}render();return true;
 },
 renderKnob(root,index,binding){
  const item=binding.down;actionHeading(root,item);
  const area=document.createElement('div');area.className='ii-icon-outline';const message=document.createElement('p');message.className='hint';message.textContent='이 플러그인은 노브의 누름과 모든 회전 이벤트를 직접 처리합니다.';
  const scopeLabel=document.createElement('label');scopeLabel.textContent='적용 범위 ';const scopeSelect=document.createElement('select');for(const [value,label] of [['global','모든 페이지 공통'],['page','현재 페이지에만']])scopeSelect.add(new Option(label,value));scopeSelect.value=state.controls.scopes[index-14];scopeSelect.onchange=()=>{if(inspectorSession?.dirty)return;const old=clone(state.controls);DeckCore.changeControlScope(state,index,scopeSelect.value);if(!persist(false))state.controls=old;render();};scopeLabel.append(scopeSelect);
  const remove=createInspectorCommand('노브 액션 삭제',()=>{if(inspectorSession?.dirty||!confirm('외부 노브 액션을 삭제하시겠습니까?'))return;const old=binding.down;binding.down=null;if(!persist(false))binding.down=old;render();});
  area.append(message,scopeLabel,remove);root.append(area);appendInspectorSaveBar(root);
  const button=root.querySelector('#ii-action-settings');button.onclick=()=>void openExternalInspector(index,item).catch(e=>status(String(e.message||e)));
 }
};
window.deckBridge.onExternalEvent(event=>{
 if(event.token!==externalToken)return;
 if(event.type==='frame')externalFrames.set(event.slot,event.frame);else if(event.type==='removed')externalFrames.delete(event.slot);else return;
 if(event.slot<13){renderGrid([event.slot]);if(state.selected===event.slot)void window.refreshSelectedVisual?.();window.scheduleNativeDeckSync?.([event.slot]);}
 else if(event.slot>=16&&event.slot<=18&&window.D200XWideModeName?.()==='knobs'){
  window.renderGridWideClock?.();window.scheduleD200XWideSync?.();
 }
});

window.addEventListener('DOMContentLoaded',()=>{void refreshExternalCatalog().catch(e=>status('플러그인 목록: '+String(e.message||e)));});
window.IIActionPanel={
 controller:()=>controllerTab,
 includes:id=>controllerTab==='Keypad'||(knobActionIds.has(id)&&supported(id)),
 externalIncludes:action=>(action.Controllers||action.controllers||['Keypad']).includes(controllerTab),
 set(controller){
  if(!['Keypad','Encoder'].includes(controller))return;
  controllerTab=controller;
  exactActionId=null;const search=document.getElementById('action-search');search.value='';document.getElementById('action-search-clear').hidden=true;closeActionSearchMenu();
  document.querySelectorAll('.library-tabs button').forEach((b,i)=>{const active=i===(controller==='Encoder'?1:0);b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
  window.iconLabRenderLibrary();
 },
 selected(index){
  if(lastPanelSelection===index)return;
  lastPanelSelection=index;
  const next=index>=16&&index<=18?'Encoder':'Keypad';
  if(next!==controllerTab)this.set(next);
 }
};
// Source marks identify the runtime family only, not a separate grouping.
const sourceMarks={
 builtin:{label:'내장 액션',color:'#a6b1bf',path:'M2 5l6-3 6 3-6 3z M2 8l6 3 6-3 M2 11l6 3 6-3'},
 deckforge:{label:'DeckForge 내장 기능 / 플러그인',color:'#78bce9',path:'M8 1.8L14.2 8 8 14.2 1.8 8Z'},
 ulanzi:{label:'Ulanzi 원본 플러그인',color:'#e99c61',path:'M8 2a6 6 0 1 0 0 12 6 6 0 1 0 0-12'},
 streamdeck:{label:'Stream Deck 원본 플러그인',color:'#bba6e9',path:'M2 2h4v4H2z M10 2h4v4h-4z M2 10h4v4H2z M10 10h4v4h-4z'}
};
function sourceMark(source){
 const def=sourceMarks[source],wrap=document.createElement('span'),ns='http://www.w3.org/2000/svg';
 wrap.className='ii-source-mark';wrap.dataset.source=source;wrap.title=def.label;wrap.setAttribute('role','img');wrap.setAttribute('aria-label',def.label);wrap.style.color=def.color;
 const svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('aria-hidden','true');p.setAttribute('d',def.path);p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.6');p.setAttribute('stroke-linejoin','round');p.setAttribute('stroke-linecap','round');svg.append(p);wrap.append(svg);return wrap;
}
window.iconLabRenderLibrary=()=>{
 const root=document.getElementById('library-list');root.replaceChildren();
 const query=document.getElementById('action-search').value.trim().toLocaleLowerCase();
 const byName=new Map(CATALOG),byPlugin=new Map(externalCatalog.map(p=>[(p.format==='elgato'?'elgato:':'ulanzi:')+p.uuid,p]));
 for(const category of categoryOrder()){
  if(byPlugin.has(category)){renderExternal(byPlugin.get(category));continue;}
  const entries=byName.get(category)||[];
  if(category==='플러그인 · Home Assistant')continue;
  const visible=entries.filter(([id,label])=>window.IIActionPanel.includes(id)&&actionSearchMatches(id,category+' '+label+' '+(PANEL_SHORTCUTS[id]||''),query));
  if(!visible.length)continue;
  const section=document.createElement('section');section.className='group ii-action-category';section.style.setProperty('--ii-category-icon',categoryColors[category]||'#DCE1EA');
  const title=document.createElement('button');title.type='button';title.className='group-title ii-group-title';const categoryName=document.createElement('span');categoryName.append(sourceMark(['Fusion','GitHub','Home Assistant'].includes(category)?'deckforge':'builtin'),document.createTextNode(category));categoryName.style.cursor='pointer';title.style.cursor='pointer';title.append(categoryName);
  const body=document.createElement('div');section.dataset.category=category;body.hidden=folds.has(category)&&!query;title.setAttribute('aria-expanded',String(!body.hidden));title.onclick=()=>{body.hidden=!body.hidden;title.setAttribute('aria-expanded',String(!body.hidden));if(body.hidden)folds.add(category);else folds.delete(category);saveFolds();};
  for(const [id,label] of visible){
   const entry=document.createElement('button');entry.type='button';entry.className='action-item ii-library-action';entry.dataset.actionId=id;
   const icon=document.createElement('span');icon.className='action-icon';icon.append(window.D200XPanelIcons.create(id));
   const name=document.createElement('span');name.className='action-caption';name.textContent=label;entry.append(icon,name);
   if(popInline&&!DeckCore.POP_SLOT_TYPES.includes(id)){
    entry.disabled=true;entry.draggable=false;entry.title='POP 슬롯에서 실행할 수 없는 액션';
   }else if(supported(id)){
    entry.draggable=true;entry.title=label+(popInline?' · POP 슬롯으로 드래그':' · 클릭 또는 버튼으로 드래그');entry.onclick=()=>window.iconLabAssignAction(id);
    entry.ondragstart=e=>{e.dataTransfer.setData('application/x-d200x-action',id);e.dataTransfer.effectAllowed='copy';};
   }else{
    entry.disabled=true;entry.title='실기·탐색·복합 동작 연결 단계에서 구현';
    const note=document.createElement('small');note.textContent='연결 예정';entry.append(note);
   }
   body.append(entry);
  }
  const header=document.createElement('div');header.className='ii-category-header';header.append(title);
  const integration={'Fusion':['Fusion','fusion'],'GitHub':['Github','github'],'Home Assistant':['Ha','ha']}[category];
  if(integration){const [prefix,page]=integration;header.classList.add('ii-integration-header');const badge=document.createElement('span');badge.dataset['ii'+prefix+'Status']='';const gear=createInspectorCommand('⚙',()=>window.IISettings.open(page),'ii-integration-gear');gear.setAttribute('aria-label',category+' 연결 설정');gear.title=category+' 연결 설정';header.append(badge,gear);}
  bindCategoryMove(section,header,category,query);section.append(header,body);root.append(section);
  if(category==='Fusion')window.IISettings.updateFusion(window.IISettings.fusionStatus());
  else if(category==='GitHub')window.IISettings.updateGitHub(window.IISettings.githubStatus());
  else if(category==='Home Assistant')window.IISettings.update(window.IISettings.haStatus());
 }
 function renderExternal(p){
  const visible=p.actions.filter(a=>window.IIActionPanel.externalIncludes(a)&&actionSearchMatches(externalId(p,a),p.name+' '+a.name+' '+a.tooltip,query));
  if(!visible.length)return;
  const category=(p.format==='elgato'?'elgato:':'ulanzi:')+p.uuid,section=document.createElement('section'),header=document.createElement('div'),title=document.createElement('button'),name=document.createElement('span'),body=document.createElement('div');
  section.className='group ii-action-category';section.dataset.externalPlugin=p.uuid;section.dataset.category=category;header.className='ii-category-header ii-integration-header';
  title.type='button';title.className='group-title ii-group-title';name.append(sourceMark(p.format==='elgato'?'streamdeck':'ulanzi'),document.createTextNode(p.name));title.append(name);body.hidden=folds.has(category)&&!query;
  title.setAttribute('aria-expanded',String(!body.hidden));title.onclick=()=>{body.hidden=!body.hidden;title.setAttribute('aria-expanded',String(!body.hidden));if(body.hidden)folds.add(category);else folds.delete(category);saveFolds();};
  const gear=createInspectorCommand('⚙',()=>window.IISettings.open('plugins'),'ii-integration-gear');gear.title='플러그인 관리';gear.setAttribute('aria-label',p.name+' 관리');header.append(title,gear);
  for(const a of visible){
   const entry=document.createElement('button');entry.type='button';entry.className='action-item ii-library-action';entry.dataset.actionId=externalId(p,a);entry.disabled=!!popInline||!p.supported||!p.trusted;entry.draggable=!entry.disabled;
   if(!entry.disabled){entry.onclick=()=>assignExternal(externalId(p,a),state.selected);entry.ondragstart=e=>{e.dataTransfer.setData('application/x-d200x-action',externalId(p,a));e.dataTransfer.setData('application/x-deckforge-external-action','1');for(const c of a.controllers)e.dataTransfer.setData('application/x-deckforge-external-'+c.toLowerCase(),'1');e.dataTransfer.effectAllowed='copy';};}
   const icon=document.createElement('span');icon.className='action-icon';
   if(a.iconData){const img=document.createElement('img');img.src=a.iconData;img.alt='';img.style.cssText='width:100%;height:100%;object-fit:contain';icon.append(img);}else icon.textContent='◇';
   const caption=document.createElement('span');caption.className='action-caption';caption.textContent=a.name;
   const note=document.createElement('small');note.textContent=popInline?'POP 슬롯 미지원':!p.supported?'실행 환경 미지원':!p.trusted?'실행 승인 필요':'';
   entry.title=[a.name,a.tooltip,note.textContent].filter(Boolean).join(' · ');entry.append(icon,caption);if(note.textContent)entry.append(note);body.append(entry);
  }
  bindCategoryMove(section,header,category,query,p.name);section.append(header,body);root.append(section);
 }
};
let haStates=new Map(),haOnline=false,haEventRevision=0;
function sensorIds(item){return [...new Set([item.settings?.entityId,...(Array.isArray(item.settings?.sensorIds)?item.settings.sensorIds:[])].filter(Boolean))];}
function haSignature(item,rows,online){if(!haKinds.has(item?.type))return null;if(item.type==='ha-temp-humidity')return JSON.stringify([online,item.settings?.deviceId,item.settings?.showTemperature!==false,item.settings?.showHumidity!==false,...[item.settings?.temperatureEntityId,item.settings?.humidityEntityId].map(id=>rows.get(id)||null)]);return JSON.stringify([online,...(item.type==='ha-sensor'?sensorIds(item):[item.settings?.entityId]).map(id=>rows.get(id)||null)]);}
function updateHA(value){const before=haStates,was=haOnline;haOnline=!!value.online;haStates=new Map(value.entities.map(x=>[x.entity_id,x]));const slots=DeckCore.visibleActions(state).flatMap((item,i)=>{const a=item?.pressMeta?pressDisplayAction(item):item;return haSignature(a,before,was)!==haSignature(a,haStates,haOnline)?[i]:[];});if(slots.length){renderGrid(slots);window.scheduleNativeDeckSync?.(slots);}const raw=DeckCore.visibleActions(state)[state.selected],selected=pressIsOrdinary(raw)?pressSlotAction(raw,activePressTab):raw;if(haSignature(selected,before,was)!==haSignature(selected,haStates,haOnline))window.refreshSelectedVisual?.();}
window.deckBridge.onHA(value=>{haEventRevision++;updateHA(value);});
window.addEventListener('DOMContentLoaded',async()=>{const rev=haEventRevision;try{const info=await window.deckBridge.haInfo(),entities=await window.deckBridge.haEntities();if(rev===haEventRevision)updateHA({online:info.online,entities});}catch{}});
window.iconLabHAVisual=(item,forced=null)=>{const e=haStates.get(item.settings?.entityId),configured=!!item.settings?.entityId;const name=item.title||e?.name||'HA';
 if(item.type==='ha-temp-humidity'){
  const s=item.settings||{},number=(entity,temperature=false)=>{if(!entity||!haOnline)return '—';let value=Number(entity.state);if(!Number.isFinite(value))return '—';if(temperature&&entity.unit==='°F')value=(value-32)*5/9;return Number(value.toFixed(1)).toString();};
  const rows=[];
  if(s.showTemperature!==false&&s.temperatureEntityId){const x=haStates.get(s.temperatureEntityId),v=number(x,true);rows.push({value:v==='—'?'—':v+'°C'});}
  if(s.showHumidity!==false&&s.humidityEntityId){const x=haStates.get(s.humidityEntityId),v=number(x);rows.push({value:v==='—'?'—':v+'%'});}
  return {...item,sensorDisplay:false,haValuesOnly:true,haRows:rows};
 }
 if(item.type==='ha-sensor'){const rows=sensorIds(item).map(id=>{const x=haStates.get(id);return {name:x?.name||id,value:haOnline&&x?x.state+(x.unit?' '+x.unit:''):'—'};});return {...item,title:name,sensorDisplay:true,haRows:rows.length?rows:[{name:configured?'연결 안 됨':'미설정',value:'—'}]};}
 if(item.type==='ha-toggle'){const second=forced===null?haOnline&&e?.state==='on':forced;const icons=item.settings?.sdkStateIcons||{};const visual=resolveStateTitle({...item,title:name},second,{first:icons.off||item.icon,second:icons.on||item.icon,paired:true});return {...visual,haState:forced!==null?(second?'on':'off'):haOnline&&['on','off'].includes(e?.state)?e.state:'unknown'};}
 return {...item,title:name,haState:haOnline&&e?e.state:'unknown'};
};
const haFavoriteKey='deckforge-ii-ha-favorites-v1';
const compareHAName=(a,b)=>{const x=String(a.name).trim(),y=String(b.name).trim();const rank=name=>/^\p{Script=Hangul}/u.test(name)?0:1;return rank(x)-rank(y)||x.localeCompare(y,'ko',{numeric:true,sensitivity:'base'})||String(a.entity_id).localeCompare(String(b.entity_id),'en',{numeric:true});};
function readHAFavorites(){try{const values=JSON.parse(localStorage.getItem(haFavoriteKey)||'[]');return new Set(Array.isArray(values)?values.filter(v=>typeof v==='string'):[]);}catch{return new Set();}}
let haFavorites=readHAFavorites();
function haFields(fields,draft){
 const section=document.createElement('div'),msg=document.createElement('p');section.className='ii-ha-fields';msg.className='hint';
 const pickers=new Map();
 const syncPicker=target=>{const p=pickers.get(target);if(!p)return;const label=target.selectedOptions[0]?.textContent||'선택';p.label.textContent=label;p.trigger.title=label;};
 const fill=(target,rows,current)=>{const p=pickers.get(target);p.rows=[...rows];target.replaceChildren(new Option('선택',''));for(const x of [...rows].sort((a,b)=>Number(haFavorites.has(b.entity_id))-Number(haFavorites.has(a.entity_id))||compareHAName(a,b)))target.add(new Option(x.name+' · '+x.entity_id,x.entity_id));if(current&&!rows.some(x=>x.entity_id===current))target.add(new Option(current+' (미확인)',current));target.value=current||'';syncPicker(target);if(p.panel.matches(':popover-open'))drawPicker(target);};
 function drawPicker(target){
  const p=pickers.get(target);p.panel.replaceChildren();
  for(const option of target.options){
   const row=document.createElement('div');row.className='ii-ha-choice';row.dataset.entityId=option.value;
   const choose=createInspectorCommand(option.textContent,()=>{target.value=option.value;syncPicker(target);p.panel.hidePopover();p.trigger.focus();target.dispatchEvent(new Event('change',{bubbles:true}));});choose.className='ii-ha-choice-name';choose.title=option.textContent;choose.setAttribute('aria-pressed',String(option.value===target.value));row.append(choose);
   if(option.value){
    const favorite=haFavorites.has(option.value),star=createInspectorCommand(favorite?'★':'☆',()=>{
     const next=new Set(haFavorites);if(next.has(option.value))next.delete(option.value);else next.add(option.value);
     try{localStorage.setItem(haFavoriteKey,JSON.stringify([...next]));haFavorites=next;}catch{msg.textContent='즐겨찾기 저장 실패';return;}
     for(const [other,item] of pickers){if(!item.host.isConnected){pickers.delete(other);continue;}fill(other,item.rows,other.value);}
     Array.from(p.panel.querySelectorAll('.ii-ha-choice')).find(x=>x.dataset.entityId===option.value)?.querySelector('.ii-ha-star')?.focus();
    });star.className='ii-ha-star';star.setAttribute('aria-pressed',String(favorite));star.setAttribute('aria-label',option.textContent+(favorite?' 즐겨찾기 해제':' 즐겨찾기 추가'));star.title=favorite?'즐겨찾기 해제':'즐겨찾기 추가';row.append(star);
   }p.panel.append(row);
  }
 }
 function entityPicker(){
  const target=document.createElement('select'),host=document.createElement('div'),trigger=createInspectorCommand('',()=>{if(panel.matches(':popover-open')){panel.hidePopover();return;}drawPicker(target);const rect=trigger.getBoundingClientRect(),dialog=host.closest('dialog'),bounds=dialog.getBoundingClientRect();const margin=8,width=Math.max(120,Math.min(bounds.width-2*margin,innerWidth-2*margin));const above=rect.top-margin,below=innerHeight-rect.bottom-margin,down=below>=Math.min(250,above);const height=Math.max(48,Math.min(350,down?below:above));panel.style.width=width+'px';panel.style.maxHeight=height+'px';panel.style.left=Math.max(margin,Math.min(bounds.left+margin,innerWidth-width-margin))+'px';panel.style.top=down?rect.bottom+2+'px':'auto';panel.style.bottom=down?'auto':innerHeight-rect.top+2+'px';panel.showPopover();});
  const label=document.createElement('span'),arrow=document.createElement('span'),panel=document.createElement('div');host.className='ii-ha-picker';target.hidden=true;target.tabIndex=-1;target.className='ii-ha-entity-model';trigger.className='ii-ha-picker-trigger';trigger.setAttribute('aria-expanded','false');label.textContent='선택';arrow.textContent='▾';arrow.setAttribute('aria-hidden','true');trigger.append(label,arrow);panel.className='ii-ha-picker-menu';panel.setAttribute('popover','auto');panel.setAttribute('role','group');panel.setAttribute('aria-label','기기 선택 및 즐겨찾기');panel.addEventListener('toggle',()=>trigger.setAttribute('aria-expanded',String(panel.matches(':popover-open'))));host.append(target,trigger,panel);pickers.set(target,{host,trigger,label,panel,rows:[]});return target;
 }
 const select=entityPicker(),service=document.createElement('select'),linked=document.createElement('div'),sensors=document.createElement('div');
 linked.className=sensors.className='ii-ha-list';const kind=draft.type==='ha-toggle'?'switch':draft.type==='ha-sensor'?'sensor':'other';let entities=[];
 const loadServices=async()=>{if(kind!=='other'||!select.value)return;const list=await window.deckBridge.haServices();const row=list.find(x=>x.domain===select.value.split('.')[0]);service.replaceChildren(new Option('서비스 선택',''));for(const id of row?.services||[])service.add(new Option(id,id));service.value=draft.settings.service||'';};
 const drawLinks=()=>{for(const [key,p] of pickers)if(linked.contains(p.host))pickers.delete(key);linked.replaceChildren();for(const [i,x] of (draft.settings.linked||[]).entries()){const row=document.createElement('div'),pick=entityPicker(),reverse=document.createElement('input');row.className='ii-ha-row ii-ha-linked-row';reverse.type='checkbox';reverse.checked=!!x.reverse;fill(pick,entities.filter(e=>e.category==='switch'&&e.entity_id!==select.value),x.id);pick.onchange=()=>x.id=pick.value;reverse.onchange=()=>x.reverse=reverse.checked;const reverseLabel=document.createElement('label');reverseLabel.className='ii-ha-reverse';reverseLabel.append(reverse,document.createTextNode('반대로 동작'));row.append(pickers.get(pick).host,reverseLabel,createInspectorCommand('삭제',()=>{draft.settings.linked.splice(i,1);drawLinks();}));linked.append(row);}linked.append(createInspectorCommand('연동 기기 추가',()=>{(draft.settings.linked??=[]).push({id:'',reverse:false});drawLinks();}));};
 const sensorRows=[draft.settings.entityId||'',...(Array.isArray(draft.settings.sensorIds)?draft.settings.sensorIds:[])];let draggingSensor=null;
 const syncSensors=()=>{draft.settings.entityId=sensorRows[0]||'';draft.settings.sensorIds=sensorRows.slice(1);draft.settings.selectedEntityName=entities.find(e=>e.entity_id===draft.settings.entityId)?.name||'';};
 const drawSensors=()=>{for(const [key,p] of pickers)if(sensors.contains(p.host))pickers.delete(key);sensors.replaceChildren();for(const [i,id] of sensorRows.entries()){
  const row=document.createElement('div'),pick=entityPicker();row.className='ii-ha-row ii-ha-sensor-row';row.dataset.sensorIndex=String(i);
  fill(pick,entities.filter(e=>e.category==='sensor'&&(!sensorRows.includes(e.entity_id)||e.entity_id===id)),id);
  pick.onchange=()=>{sensorRows[i]=pick.value;syncSensors();drawSensors();};
  const move=(from,to,after)=>{if(from===to||from<0||to<0||from>=sensorRows.length||to>=sensorRows.length)return;const before=new Map([...sensors.querySelectorAll('.ii-ha-sensor-row')].map((el,j)=>[j,el.getBoundingClientRect().top]));const indexes=sensorRows.map((_,j)=>j);const [value]=sensorRows.splice(from,1),[original]=indexes.splice(from,1);const dest=to-(from<to?1:0)+(after?1:0);sensorRows.splice(dest,0,value);indexes.splice(dest,0,original);syncSensors();drawSensors();if(!matchMedia('(prefers-reduced-motion: reduce)').matches)[...sensors.querySelectorAll('.ii-ha-sensor-row')].forEach((el,j)=>{const dy=before.get(indexes[j])-el.getBoundingClientRect().top;if(dy)el.animate([{transform:'translateY('+dy+'px)'},{transform:'translateY(0)'}],{duration:160,easing:'ease-out'});});};
  const grip=createInspectorCommand('⠿',()=>{},'ii-ha-sensor-grip');grip.draggable=true;grip.title='드래그하여 순서 변경 · Alt+↑/↓';grip.setAttribute('aria-label',(i+1)+'번째 센서 순서 이동');
  grip.ondragstart=e=>{draggingSensor=i;e.dataTransfer.setData('application/x-deckforge-ha-sensor',String(i));e.dataTransfer.effectAllowed='move';row.classList.add('ii-ha-sensor-dragging');};
  grip.ondragend=()=>{draggingSensor=null;sensors.querySelectorAll('.ii-ha-sensor-row').forEach(el=>el.classList.remove('ii-ha-sensor-dragging','ii-ha-sensor-before','ii-ha-sensor-after'));};
  grip.onkeydown=e=>{if(!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const target=i+(e.key==='ArrowUp'?-1:1);if(target>=0&&target<sensorRows.length){move(i,target,target>i);sensors.querySelectorAll('.ii-ha-sensor-grip')[target]?.focus();}};
  const valid=e=>draggingSensor!==null&&draggingSensor!==i&&Array.from(e.dataTransfer?.types||[]).includes('application/x-deckforge-ha-sensor');
  const after=e=>{const rect=row.getBoundingClientRect();return e.clientY>=rect.top+rect.height/2;};
  row.ondragover=e=>{if(!valid(e))return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';row.classList.toggle('ii-ha-sensor-after',after(e));row.classList.toggle('ii-ha-sensor-before',!after(e));};
  row.ondragleave=e=>{if(!row.contains(e.relatedTarget))row.classList.remove('ii-ha-sensor-after','ii-ha-sensor-before');};
  row.ondrop=e=>{if(!valid(e))return;e.preventDefault();e.stopPropagation();const from=draggingSensor;draggingSensor=null;move(from,i,after(e));};
  const remove=createInspectorCommand('삭제',()=>{sensorRows.splice(i,1);syncSensors();drawSensors();},'ii-ha-sensor-remove');remove.setAttribute('aria-label',(i+1)+'번째 센서 삭제');
  row.append(pickers.get(pick).host,grip,remove);sensors.append(row);
 }const add=createInspectorCommand('센서 추가',()=>{sensorRows.push('');syncSensors();drawSensors();},'ii-ha-sensor-add');sensors.append(add);};
 const refresh=async()=>{const info=await window.deckBridge.haInfo();msg.textContent=info.online?'':info.configured?'연결 확인 중':'미설정';msg.hidden=!msg.textContent;entities=await window.deckBridge.haEntities();if(kind!=='sensor')fill(select,entities.filter(x=>x.category===kind),draft.settings.entityId);if(kind==='switch')drawLinks();if(kind==='sensor'){syncSensors();drawSensors();}if(kind==='other'&&info.online)await loadServices();};
 const fail=e=>{msg.textContent=String(e.message||e);msg.hidden=false;};const toolbar=document.createElement('div');toolbar.className='ii-ha-toolbar';toolbar.append(createInspectorCommand('연결 설정',()=>window.IISettings.open('ha')),createInspectorCommand('기기 목록 새로고침',async()=>{try{await window.deckBridge.haRefresh();await refresh();}catch(e){fail(e);}}));if(kind==='sensor'){pickers.delete(select);section.append(msg,document.createTextNode('센서 기기'));}else section.append(toolbar,msg,document.createTextNode('기준 기기 '),pickers.get(select).host);
 select.onchange=()=>{draft.settings.entityId=select.value;draft.settings.selectedEntityName=entities.find(e=>e.entity_id===select.value)?.name||'';if(kind==='other'){draft.settings.service='';void loadServices().catch(fail);}if(kind==='switch')drawLinks();if(kind==='sensor')drawSensors();};
 if(kind==='switch'){const only=document.createElement('select');for(const [v,l] of [['both','ON/OFF 모두'],['on','ON만'],['off','OFF만']])only.add(new Option(l,v));only.value=draft.settings.only||'both';only.onchange=()=>draft.settings.only=only.value;section.append(only,linked);}
 if(kind==='sensor'){section.append(sensors);section.append(toolbar);toolbar.classList.add('ii-ha-sensor-footer-tools');}
 if(kind==='other'){service.onchange=()=>draft.settings.service=service.value;section.append(service);}
 fields.append(section);void refresh().catch(fail);
}
const popGlyphs=Object.freeze({'hotkey':'⌨','file-open':'▣','folder-shortcut':'▢','open-app':'▣','website':'◎','text':'¶','media':'♫','fusion-command':'◇'});
function popSlotVisual(item){if(!item)return null;const visual=item.type==='fusion-command'?{...item,title:item.title||item.settings?.commandName||'Fusion'}:item;return resolveStateTitle(visual,false,stateDisplayArtwork(visual,-1,true));}
function popSlotLabel(item){return popSlotVisual(item)?.title||ACTIONS.get(item?.type)?.label||'미등록';}
// One display-only bitmap for the editor and the actual popup. No physical key send.
async function popSlotFrame(item){
 let visual=popSlotVisual(item);
 if(!visual)return null;
 // Keep custom artwork; otherwise resolve Fusion's existing artwork by command ID.
 if(item.type==='fusion-command'&&!visual.icon&&item.settings?.commandId){
  try{const uri=await window.deckBridge.fusionIcon(item.settings.commandId);if(uri)visual={...visual,icon:{kind:'file',value:await rasterizeIcon(uri)},fusionCommandArtwork:true};}catch{}
 }
 const png=await window.prepareDeckKeyImage({...visual,keyPressAlternate:true},0,false).render();
 return 'data:image/png;base64,'+png;
}
function popSlotArtwork(item,host){
 host.replaceChildren();
 if(!item){host.textContent='+';return;}
 host.classList.add('ii-pop-slot-preview');
 const img=document.createElement('img');img.alt='';host.append(img);
 void popSlotFrame(item).then(frame=>{if(img.isConnected&&frame)img.src=frame;}).catch(error=>status('POP 미리보기 실패: '+String(error.message||error)));
}
// POP-only edit context. The real LCD action and profile remain unchanged until confirm.
let popInline=null,popFusionOwner=null;
const popEditors=new WeakMap();
let popNativeDrag=null,popNativeSequence=0;
function clearPopNativeDrag(session,cancel=false){
 if(popNativeDrag!==session)return;
 popNativeDrag=null;
 if(cancel)window.deckBridge?.nativeDropCancel?.(session.id);
 session.clearHighlight();
}
function handlePopNativeDrop(message){
 const session=popNativeDrag;
 if(!session||message?.id!==session.id)return;
 if(message.type==='entered'){session.armed=true;return;}
 clearPopNativeDrag(session);
 if(message.type!=='result')return;
 const result=message.result,candidate=result?.candidate;
 if(!Number.isInteger(result?.index)||result.index<0||result.index>=8)return;
 return session.register(result.index,candidate?.value||null,candidate?.kind==='appid');
}
window.deckBridge?.onNativeDrop?.(handlePopNativeDrop);
if(window.deckBridge?.labSelfTest)window.IIPopTestNativeDrop=async(index,path,kind='file')=>{
 const session=popNativeDrag;if(!session)return false;
 await handlePopNativeDrop({id:session.id,type:'result',result:{index,candidate:{value:path,kind}}});return true;
};
// The native Fusion manager belongs to this exact POP draft, never an LCD action.
window.IIPopFusionPanelActive=()=>!!popFusionOwner&&popInline===popFusionOwner&&window.IIPopInspectorActive()&&scope()===popFusionOwner.scope&&inspectorTargetCurrent(popFusionOwner.session,popFusionOwner.item);
window.IIPopFusionPanelOwnsDialog=node=>window.IIPopFusionPanelActive()&&node===popFusionOwner.dialog;
window.IIPopFusionPanelClosed=()=>{const owner=popFusionOwner;popFusionOwner=null;owner?.editor.setFusionPanel(false);};
window.IIPopFusionInsert=cmd=>window.IIPopFusionPanelActive()?popFusionOwner.editor.insertFusion(cmd):false;
window.IIPopInspectorActive=()=>!!popInline&&!popInline.committing&&popInline.dialog.open;
window.IIPopInspectorItem=()=>window.IIPopInspectorActive()?popInline.editor.item():null;
window.IIPopDraftChanged=()=>{
 if(!window.IIPopInspectorActive())return false;
 popInline.editor.refresh();return true;
};
window.IIPopGuardInspector=root=>{
 if(!window.IIPopInspectorActive())return;
 root.classList.add('ii-pop-slot-inspector');
 for(const el of root.querySelectorAll('.press-tab-tile'))el.inert=true;
 // The POP wheel owns deletion; the ordinary gesture footer may be nested in properties.
 for(const el of root.querySelectorAll('.press-tabs-controls'))el.remove();
 for(const el of root.querySelectorAll('.inspector-save,.inspector-cancel,.action-preview-test'))el.disabled=true;
 for(const el of root.querySelectorAll('.action-preview-test'))el.dataset.blocked='true';
 popInline.fit?.();
};
window.IIPopInlineValidate=()=>{
 if(popInline&&!popInline.committing&&(!popInline.dialog.open||scope()!==popInline.scope||!inspectorTargetCurrent(popInline.session,popInline.item)))popInline.close(false);
};
window.IIPopInlineOpen=(dialog,item)=>{
 const canvas=document.querySelector('#app>.work>.canvas'),device=canvas?.querySelector('.device-layout'),pages=canvas?.querySelector('.page-controls'),grid=device?.querySelector('#key-grid'),physical=device?.querySelector('#physical-controls'),editor=popEditors.get(dialog.querySelector('.fields'));
 if(!canvas||!device||!pages||!grid||!physical||!editor||popInline||!inspectorTargetCurrent(inspectorSession,item))throw Error('POP 속성 대상이 바뀌었습니다.');
 const locked=[];
 const lock=node=>{if(!node)return;locked.push([node,node.inert]);node.inert=true;};
 // Preserve normal layout boxes and the lower inspector card geometry.
 // In POP mode only, reclaim unused lower space for the original wheel diameter.
 lock(device);lock(pages);
 lock(document.querySelector('.library>.sidebar-header'));
 lock(document.querySelector('.library>.ai-launch-row'));
 const session={dialog,item,editor,session:inspectorSession,scope:scope(),close:null,committing:false,fit:null};
 let extra=0;
 const fit=()=>{
  if(popInline!==session)return;
  const c=canvas.getBoundingClientRect(),rs=[grid,physical,pages].map(el=>el.getBoundingClientRect());
  const left=c.left+canvas.clientLeft+24,right=c.left+canvas.clientLeft+canvas.clientWidth-24,top=Math.min(...rs.map(r=>r.top)),bottom=Math.max(...rs.map(r=>r.bottom));
  const base=bottom-top;
  dialog.style.setProperty('--ii-pop-left',(left-c.left-canvas.clientLeft+canvas.scrollLeft)+'px');
  dialog.style.setProperty('--ii-pop-top',(top-c.top-canvas.clientTop+canvas.scrollTop)+'px');
  dialog.style.setProperty('--ii-pop-width',(right-left)+'px');
  dialog.style.setProperty('--ii-pop-height',(base+extra)+'px');
  if(!dialog.open)return;
  const lower=document.querySelector('#inspector'),area=dialog.querySelector('.ii-pop-wheel-area');
  if(!lower?.classList.contains('ii-pop-slot-inspector')||!area)return;
  const target=Number.parseFloat(getComputedStyle(dialog).getPropertyValue('--ii-pop-wheel-size'));
  if(!Number.isFinite(target))return;
  const a=area.getBoundingClientRect(),l=lower.getBoundingClientRect(),style=getComputedStyle(lower);
  const contentBottom=Math.max(l.top,...Array.from(lower.children).filter(el=>{const s=getComputedStyle(el);return s.display!=='none'&&s.position!=='fixed'&&s.position!=='absolute'&&el.getBoundingClientRect().height>0;}).map(el=>el.getBoundingClientRect().bottom+lower.scrollTop+(Number.parseFloat(getComputedStyle(el).marginBottom)||0)));
  const spare=Math.floor(l.bottom-contentBottom-(Number.parseFloat(style.paddingBottom)||0));
  const cap=Number.parseFloat(getComputedStyle(canvas).maxHeight);
  const room=Number.isFinite(cap)?Math.floor(cap-c.height):Infinity;
  const need=Math.max(0,Math.ceil(extra+Math.min(target,a.width)-a.height-.1));
  const next=Math.max(0,Math.min(need,extra+spare,extra+room));
  if(next!==extra){
   extra=next;canvas.style.setProperty('--ii-pop-extra',extra+'px');
   dialog.style.setProperty('--ii-pop-height',(base+extra)+'px');
  }
 };
 session.fit=fit;
 const observer=new ResizeObserver(fit);
 const restore=(redraw=true)=>{
  if(popInline!==session)return;
  if(popFusionOwner===session){window.IIPopFusionPanelClosed();void window.deckBridge.closeFusionManager('pop').catch(error=>status(String(error.message||error)));}
  popInline=null;editor.cancelExternalDrop();editor.dismissMenu();observer.disconnect();canvas.removeEventListener('scroll',fit);
  for(const [node,inert] of locked)node.inert=inert;
  canvas.classList.remove('ii-pop-editing');
  canvas.style.removeProperty('--ii-pop-extra');
  window.removeEventListener('keydown',onKey,true);
  window.iconLabRenderLibrary();if(redraw)renderInspector();
 };
 session.close=(redraw=true)=>{if(dialog.open)dialog.close();restore(redraw);dialog.remove();};
 const onKey=e=>{if(e.key==='Escape'&&dialog.open&&!document.querySelector('dialog[open]:modal')&&$('icon-library').hidden&&$('icon-maker').hidden){e.preventDefault();e.stopImmediatePropagation();if(!editor.dismissMenu())session.close();}};
 popInline=session;dialog.classList.add('ii-pop-inline');canvas.classList.add('ii-pop-editing');
 editor.mountChrome(dialog);canvas.append(dialog);fit();dialog.addEventListener('close',()=>restore(),{once:true});window.addEventListener('keydown',onKey,true);
 try{dialog.show();window.iconLabRenderLibrary();observer.observe(grid);observer.observe(physical);observer.observe(pages);observer.observe(canvas);observer.observe(document.querySelector('#inspector'));canvas.addEventListener('scroll',fit);renderInspector();fit();void editor.detectFusionPath();}catch(error){restore();dialog.remove();throw error;}
};
function renderPopSlots(fields,draft){
 const cleaned=DeckCore.cleanAction(draft).settings;
 draft.settings.popSlots=cleaned.popSlots;draft.settings.popPages=cleaned.popPages;draft.settings.popFusion=cleaned.popFusion;draft.settings.popApps=cleaned.popApps;draft.settings.popMode=cleaned.popMode;
 let selectedApp='',pageIndex=0;
 const appEntry=()=>selectedApp==='@fusion'?draft.settings.popFusion:draft.settings.popApps.find(x=>DeckCore.popAppKey(x.path)===selectedApp);
 const extraPages=()=>appEntry()?.pages||draft.settings.popPages;
 const pageCount=()=>1+extraPages().length;
 const slots=()=>pageIndex===0?(appEntry()?.slots||draft.settings.popSlots):extraPages()[pageIndex-1];
 const wheelArea=document.createElement('div');wheelArea.className='ii-pop-wheel-area';
 const grid=document.createElement('div');grid.className='ii-pop-slots';grid.setAttribute('aria-label','POP 명령 8개');
 wheelArea.append(grid);
 const hub=document.createElement('div');hub.className='ii-pop-hub';
 const pageButton=(id,label,caption)=>{const b=document.createElement('button');b.type='button';b.id=id;b.textContent=label;b.title=caption;b.setAttribute('aria-label',caption);return b;};
 const previous=pageButton('ii-pop-page-prev','‹','이전 POP 페이지'),next=pageButton('ii-pop-page-next','›','다음 POP 페이지'),center=pageButton('ii-pop-page-center','','POP 페이지 관리');
 const pageNumber=document.createElement('strong'),pageLabel=document.createElement('small');pageLabel.textContent='페이지 관리';center.append(pageNumber,pageLabel);hub.append(previous,next,center);
 const detail=document.createElement('section');detail.className='ii-pop-slot-detail';
 const hint=document.createElement('span');hint.className='ii-pop-message';hint.setAttribute('role','status');hint.hidden=true;
 let selected=0,dragSlot=null,contextMenu=null,contextController=null,dropGeneration=0,dropBusy=false;
 const alive=()=>fields.isConnected&&!!fields.closest('dialog')?.open;
 const dismissMenu=()=>{
  const open=!!contextMenu;contextController?.abort();contextController=null;
  contextMenu?.remove();contextMenu=null;return open;
 };
 const openSlotMenu=(event,index)=>{
  event.preventDefault();event.stopPropagation();dismissMenu();
  if(!alive()||!slots()[index])return;
  selectSlot(index);
  const item=slots()[index],menu=document.createElement('div');menu.className='key-menu ii-pop-slot-menu';menu.setAttribute('role','menu');
  const remove=createInspectorCommand('삭제',()=>{
   dismissMenu();
   if(!alive()||slots()[index]!==item)return;
   slots()[index]=null;refresh();edit();redrawInspector();
  });remove.setAttribute('role','menuitem');menu.append(remove);
  document.body.append(menu);contextMenu=menu;const bounds=menu.getBoundingClientRect();
  menu.style.left=Math.max(0,Math.min(event.clientX,window.innerWidth-bounds.width))+'px';
  menu.style.top=Math.max(0,Math.min(event.clientY,window.innerHeight-bounds.height))+'px';
  contextController=new AbortController();const signal=contextController.signal;
  document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))dismissMenu();},{signal,capture:true});
  window.addEventListener('resize',dismissMenu,{signal});
 };
 const redrawInspector=()=>{if(window.IIPopInspectorActive()&&popInline.editor===controller)renderInspector();};
 const externalAllowed=()=>alive()&&window.IIPopInspectorActive()&&popInline.editor===controller&&!document.querySelector('dialog[open]:modal');
 const clearHighlight=()=>grid.querySelectorAll('.ii-pop-drop').forEach(el=>el.classList.remove('ii-pop-drop'));
 const cancelExternalDrop=()=>{dropGeneration++;if(popNativeDrag?.owner===controller)clearPopNativeDrag(popNativeDrag,true);clearHighlight();};
 const externalSnapshot=()=>({list:slots(),before:slots().slice(),generation:dropGeneration});
 const dropCurrent=(snapshot,index)=>externalAllowed()&&dropGeneration===snapshot.generation&&slots()===snapshot.list&&snapshot.list[index]===snapshot.before[index];
 const registerExternal=async(index,path,allowAppId,snapshot)=>{
  if(dropBusy||!dropCurrent(snapshot,index))return;
  dropBusy=true;
  try{
   let info=path?await window.deckBridge.inspectDroppedTarget(path,allowAppId).catch(()=>null):null;
   if(!dropCurrent(snapshot,index))return;
   if(!info){
    if(!await window.deckBridge.nativeDropWarning?.()||!dropCurrent(snapshot,index))return;
    const chosen=await window.deckBridge.choosePath('app');
    if(!chosen||!dropCurrent(snapshot,index))return;
    info=await window.deckBridge.inspectDroppedTarget(chosen,false);
   }
   if(!info||!dropCurrent(snapshot,index))return;
   if(info.kind==='folder'||info.kind==='document'){hint.textContent='프로그램만 등록할 수 있습니다.';hint.hidden=false;return;}
   if(snapshot.before[index]&&!window.confirm((index+1)+'번 명령을 교체하시겠습니까?'))return;
   if(!dropCurrent(snapshot,index))return;
   const artwork=info.icon?await rasterizeIcon(info.icon,144,100):null;
   if(!dropCurrent(snapshot,index))return;
   const action=DeckCore.createAction('open-app');action.settings.app=info.path;
   if(info.name){action.title=info.name;action.settings.autoAppTitle=info.name;}
   if(artwork){action.icon={kind:'file',value:artwork};action.settings.autoAppIcon=true;}
   snapshot.list[index]=action;selected=index;refresh();edit();redrawInspector();
  }catch(error){if(dropCurrent(snapshot,index)){hint.textContent='프로그램 드래그 등록 실패: '+String(error.message||error);hint.hidden=false;}}
  finally{dropBusy=false;}
 };
 const armExternalDrop=e=>{
  if(!externalAllowed()||dropBusy||popNativeDrag||!window.deckBridge?.nativeDropStart)return;
  const rects=[...grid.querySelectorAll('[data-pop-slot]')].map(b=>{const r=b.getBoundingClientRect();return {index:Number(b.dataset.popSlot),x:r.x,y:r.y,width:r.width,height:r.height};});
  const snapshot=externalSnapshot(),types=Array.from(e.dataTransfer?.types||[]);
  const session={id:'pop-'+Date.now().toString(36)+'-'+(++popNativeSequence),owner:controller,armed:false,clearHighlight,snapshot,register:(index,path,appid)=>registerExternal(index,path,appid,snapshot)};
  popNativeDrag=session;
  void window.deckBridge.nativeDropStart(session.id,rects,{types,effectAllowed:e.dataTransfer?.effectAllowed||'',virtualSource:!types.includes('Files')}).then(armed=>{
   if(popNativeDrag!==session){if(armed)window.deckBridge.nativeDropCancel(session.id);return;}
   session.armed=armed;
  }).catch(()=>{session.armed=false;});
 };
 grid.addEventListener('dragleave',e=>{
  const session=popNativeDrag;
  if(session?.owner===controller&&!session.armed&&!grid.contains(e.relatedTarget))setTimeout(()=>{if(popNativeDrag===session&&!session.armed)clearPopNativeDrag(session,true);},1300);
 });
 const finishExternalDrop=(index,e)=>{
  const session=popNativeDrag?.owner===controller?popNativeDrag:null;
  const snapshot=session?.snapshot||externalSnapshot();
  if(session)clearPopNativeDrag(session,true);
  const files=Array.from(e.dataTransfer?.files||[]);
  let path=null,allowAppId=false;
  if(files.length===1){try{path=window.deckBridge.droppedFilePath(files[0])||null;}catch{}}
  if(!path&&files.length===0){
   const value=String(e.dataTransfer?.getData('text/plain')||'').trim(),prefix='shell:AppsFolder\\';
   const id=value.toLowerCase().startsWith(prefix.toLowerCase())?value.slice(prefix.length):value;
   if(/^[A-Za-z0-9._-]+![A-Za-z0-9._-]+$/.test(id)){path=id;allowAppId=true;}
  }
  if(files.length>1)return;
  void registerExternal(index,path,allowAppId,snapshot);
 };
 const switchPage=index=>{if(!Number.isInteger(index)||index<0||index>=pageCount())return;cancelExternalDrop();dismissMenu();pageIndex=index;selected=0;dragSlot=null;refresh();edit();redrawInspector();};
 previous.onclick=()=>switchPage(pageIndex-1);next.onclick=()=>switchPage(pageIndex+1);
 center.onclick=center.oncontextmenu=event=>{
  event.preventDefault();event.stopPropagation();dismissMenu();
  if(!alive())return;
  const menu=document.createElement('div');menu.className='key-menu ii-pop-slot-menu';menu.setAttribute('role','menu');
  const addPage=createInspectorCommand('페이지 추가',()=>{if(!alive()||pageCount()>=DeckCore.POP_MAX_PAGES)return;extraPages().push(Array(8).fill(null));switchPage(pageCount()-1);});
  addPage.disabled=pageCount()>=DeckCore.POP_MAX_PAGES;
  const deletePage=createInspectorCommand('현재 페이지 삭제',()=>{if(!alive()||pageCount()===1)return;if(!window.confirm((pageIndex+1)+'번 POP 페이지의 모든 명령을 삭제하시겠습니까?'))return;
   if(pageIndex===0){const first=extraPages().shift(),entry=appEntry();if(entry)entry.slots=first;else draft.settings.popSlots=first;}else extraPages().splice(pageIndex-1,1);
   switchPage(Math.min(pageIndex,pageCount()-1));
  });deletePage.disabled=pageCount()===1;
  menu.append(addPage,deletePage);document.body.append(menu);contextMenu=menu;const b=center.getBoundingClientRect(),m=menu.getBoundingClientRect();
  menu.style.left=Math.max(0,Math.min(b.left,window.innerWidth-m.width))+'px';menu.style.top=Math.max(0,Math.min(b.bottom,window.innerHeight-m.height))+'px';
  contextController=new AbortController();const signal=contextController.signal;
  document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))dismissMenu();},{signal,capture:true});window.addEventListener('resize',dismissMenu,{signal});
 };
 const actionMime='application/x-d200x-action',slotMime='application/x-deckforge-pop-slot',fusionMime='application/x-deckforge-fusion-command';
 const insertFusion=(cmd,index=selected)=>{
  if(!alive()||!window.IIPopFusionPanelActive()||popInline.editor!==controller||document.querySelector('dialog[open]:modal')||!Number.isInteger(index)||index<0||index>=8)return false;
  let command;try{command=window.DeckForgeFusionDrag.decode(window.DeckForgeFusionDrag.encode(cmd));}catch{return false;}
  if(!command||command.id==='.'||command.id==='..')return false;
  const list=slots(),prior=list[index];
  if(prior?.type==='fusion-command'&&prior.settings?.commandId===command.id){selectSlot(index);return true;}
  if(prior&&!window.confirm((index+1)+'번 명령을 교체하시겠습니까?'))return false;
  if(!window.IIPopFusionPanelActive()||slots()!==list||list[index]!==prior)return false;
  // Editing an existing Fusion slot changes only its command, preserving custom visuals.
  const item=prior?.type==='fusion-command'?prior:DeckCore.createAction('fusion-command');
  const previousName=item.settings.commandName;
  const autoTitle=!prior||prior.type!=='fusion-command'||!item.title||item.title===previousName||item.title===ACTIONS.get(item.type)?.label;
  const autoName=value=>!value||value===previousName||value===ACTIONS.get(item.type)?.label;
  item.settings.commandId=command.id;item.settings.commandName=command.name;item.settings.tooltip='';
  if(autoTitle)item.title=command.name;
  for(const entry of Object.values(item.settings.stateTitles||{}))if(entry&&autoName(entry.title))entry.title=command.name;
  // Resolve artwork by command ID; never copy the manager's drag bitmap.
  list[index]=item;dragSlot=null;selected=index;refresh();edit();redrawInspector();return true;
 };
 const selectSlot=index=>{
  if(selected===index)return;
  selected=index;grid.querySelectorAll('[data-pop-slot]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.popSlot)===selected)));
  edit();redrawInspector();
 };
 const refresh=()=>{if(popNativeDrag?.owner===controller)clearPopNativeDrag(popNativeDrag,true);dismissMenu();pageNumber.textContent=(pageIndex+1)+'/'+pageCount();previous.disabled=pageIndex===0;next.disabled=pageIndex===pageCount()-1;grid.replaceChildren(hub);slots().forEach((item,index)=>{
  const b=document.createElement('button');b.type='button';b.className='ii-pop-slot';b.dataset.popSlot=String(index);b.setAttribute('aria-pressed',String(index===selected));b.title=popSlotLabel(item);b.setAttribute('aria-label',(index+1)+'번 '+popSlotLabel(item));
  const art=document.createElement('span');art.className='ii-pop-slot-art';popSlotArtwork(item,art);
  const name=document.createElement('span');name.className='ii-pop-slot-name';name.textContent=item?String(index+1):(index+1)+'. 미등록';if(item)b.classList.add('ii-pop-slot-registered');b.append(art,name);
  b.onclick=()=>selectSlot(index);
  b.oncontextmenu=e=>openSlotMenu(e,index);
  b.ondblclick=e=>{e.preventDefault();e.stopPropagation();selectSlot(index);editSettings();};
  b.draggable=!!item;
  b.ondragstart=e=>{if(!item)return e.preventDefault();dragSlot=index;e.dataTransfer.setData(slotMime,String(index));e.dataTransfer.effectAllowed='move';};
  b.ondragend=()=>{dragSlot=null;grid.querySelectorAll('.ii-pop-drop').forEach(el=>el.classList.remove('ii-pop-drop'));};
  b.ondragover=e=>{
   const types=Array.from(e.dataTransfer?.types||[]),fusion=window.IIPopFusionPanelActive()&&(types.includes(fusionMime)||types.includes('text/plain'));
   const external=!fusion&&externalAllowed()&&externalGridDrop(e);
   if(types.includes(actionMime)||(dragSlot!==null&&types.includes(slotMime))||fusion||external){
    e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect=dragSlot!==null?'move':'copy';b.classList.add('ii-pop-drop');
    if(external)armExternalDrop(e);
   }
  };
  b.ondragleave=()=>b.classList.remove('ii-pop-drop');
  b.ondrop=e=>{
   e.preventDefault();e.stopPropagation();b.classList.remove('ii-pop-drop');
   const cmd=window.DeckForgeFusionDrag?.decode(e.dataTransfer.getData(fusionMime)||e.dataTransfer.getData('text/plain'));
   if(cmd){insertFusion(cmd,index);return;}
   const id=e.dataTransfer.getData(actionMime);
   if(id){
    if(!DeckCore.POP_SLOT_TYPES.includes(id)){hint.textContent='지원하지 않는 액션';hint.hidden=false;return;}
    if(item&&item.type===id){selected=index;refresh();edit();redrawInspector();return;}
    if(item&&!window.confirm((index+1)+'번 명령을 교체하시겠습니까?'))return;
    slots()[index]=DeckCore.createAction(id);
   }else if(dragSlot!==null&&e.dataTransfer.getData(slotMime)===String(dragSlot)&&dragSlot!==index){
    [slots()[dragSlot],slots()[index]]=[slots()[index],slots()[dragSlot]];
   }else if(externalAllowed()&&(externalGridDrop(e)||e.dataTransfer?.files?.length)){finishExternalDrop(index,e);return;}else return;
   dragSlot=null;selected=index;refresh();edit();redrawInspector();
  };
  grid.append(b);
 });};
 const editSettings=()=>{
  const index=selected,item=slots()[index];if(!item||!alive()||document.querySelector('dialog.ordered-multi-dialog:modal'))return;
  if(item.type==='fusion-command'){void openFusionPanel();return;}
  orderedMultiDialog(item,updated=>{
   if(!alive()||slots()[index]!==item)return;
   const previousKeys=item.settings?.keys;
   item.settings=updated.settings;
   if(item.type==='hotkey')iiApplyHotkeyTitle(item,previousKeys);
   refresh();edit();redrawInspector();
  });
 };
 const heading=document.createElement('strong');
 const kind=document.createElement('span');kind.id='ii-pop-slot-type';
 detail.append(heading,kind,hint);
 const edit=()=>{
  const item=slots()[selected];
  heading.textContent=(selected+1)+'번 슬롯';kind.textContent=item?(ACTIONS.get(item.type)?.label||item.type):'미등록';hint.hidden=true;
 };
 // Only the POP header grows controls; the existing ring and inspector remain unchanged.
 const menuControls=document.createElement('div');menuControls.className='ii-pop-menu-controls';
 const automatic=document.createElement('label'),enabled=document.createElement('input');enabled.type='checkbox';enabled.id='ii-pop-automatic';enabled.checked=draft.settings.popMode==='foreground';
 automatic.append(enabled,document.createTextNode(' 자동'));automatic.title='활성 프로그램에 따라 메뉴 자동 선택';
 enabled.onchange=()=>{draft.settings.popMode=enabled.checked?'foreground':'fixed';};
 const menuSelect=document.createElement('select');menuSelect.id='ii-pop-app-menu';menuSelect.setAttribute('aria-label','편집할 POP 메뉴');
 const add=document.createElement('button');add.type='button';add.textContent='+';add.title='프로그램 EXE 등록';add.setAttribute('aria-label','프로그램 등록');
 const remove=document.createElement('button');remove.type='button';remove.textContent='−';remove.title='선택한 프로그램 메뉴 삭제';remove.setAttribute('aria-label','프로그램 삭제');
 const refreshMenus=()=>{
  menuSelect.replaceChildren(new Option('공통 메뉴',''));
  const fusionOption=new Option('Fusion 360','@fusion');fusionOption.title=draft.settings.popFusion.path||'설치 경로 자동 감지 · 더블클릭하여 직접 지정';menuSelect.add(fusionOption);
  for(const entry of draft.settings.popApps){const option=new Option(entry.path.split('\\').pop(),DeckCore.popAppKey(entry.path));option.title=entry.path;menuSelect.add(option);}
  menuSelect.value=selectedApp;menuSelect.title=selectedApp==='@fusion'?(draft.settings.popFusion.path||'Fusion 360 자동 감지 · 더블클릭하여 직접 지정'):(appEntry()?.path||'공통 메뉴');remove.disabled=!selectedApp||selectedApp==='@fusion';
  enabled.checked=draft.settings.popMode==='foreground';
 };
 const switchMenu=key=>{cancelExternalDrop();dismissMenu();dragSlot=null;selectedApp=key;pageIndex=0;selected=0;refreshMenus();refresh();edit();redrawInspector();};
 menuSelect.onchange=()=>switchMenu(menuSelect.value);
 const openAppPathDialog=(fusionOnly=false)=>{
  if(!alive()||document.querySelector('dialog[open]:modal'))return;
  const modal=document.createElement('dialog');modal.className='deckforge-input-dialog ordered-multi-dialog ii-pop-app-path';
  const title=document.createElement('strong');title.textContent=fusionOnly?'Fusion 360 실행 경로':'프로그램 등록';
  const body=document.createElement('div');body.className='fields';
  const field=document.createElement('div');field.className='field';const label=document.createElement('label');label.htmlFor='ii-pop-exe-path';label.textContent='프로그램 경로';
  const compound=document.createElement('div');compound.className='compound';
  const pathInput=document.createElement('input');pathInput.id='ii-pop-exe-path';pathInput.type='text';pathInput.placeholder='EXE 경로를 붙여넣으세요';pathInput.value=fusionOnly?draft.settings.popFusion.path:'';
  const browse=document.createElement('button');browse.type='button';browse.textContent='…';browse.title='파일 찾아보기';browse.setAttribute('aria-label','실행 파일 찾아보기');
  const message=document.createElement('small');message.setAttribute('role','status');
  compound.append(pathInput,browse);field.append(label,compound);body.append(field,message);
  browse.onclick=async()=>{browse.disabled=true;try{const value=await window.deckBridge.choosePath('pop-app');if(modal.open&&value){pathInput.value=value;message.textContent='';}}catch(error){if(modal.open)message.textContent=String(error.message||error);}finally{browse.disabled=false;}};
  const footer=document.createElement('div');footer.className='inspector-save-bar';
  const confirm=createInspectorCommand('확인',async()=>{
   if(confirm.disabled||!alive()||!modal.open)return;
   const file=pathInput.value.trim().replace(/^"(.*)"$/,'$1'),key=DeckCore.popAppKey(file);
   if(!key){message.textContent='EXE 절대 경로를 입력하세요.';return;}
   confirm.disabled=true;try{
    if(!await window.deckBridge.popAppPathValid(file)){message.textContent='실행 파일을 찾을 수 없습니다.';return;}
    if(!modal.open||!alive())return;
    if(fusionOnly||key===DeckCore.popAppKey(draft.settings.popFusion.path)){
     draft.settings.popFusion.path=file;draft.settings.popMode='foreground';switchMenu('@fusion');
    }else{
     if(!draft.settings.popApps.some(x=>DeckCore.popAppKey(x.path)===key))draft.settings.popApps.push({path:file,slots:Array(8).fill(null),pages:[]});
     draft.settings.popMode='foreground';switchMenu(key);
    }
    modal.close();
   }catch(error){if(modal.open)message.textContent=String(error.message||error);}finally{confirm.disabled=false;}
  });
  footer.append(createInspectorCommand('취소',()=>modal.close()),confirm);modal.append(title,body,footer);document.body.append(modal);modal.addEventListener('close',()=>modal.remove(),{once:true});modal.showModal();pathInput.focus();
 };
 add.onclick=()=>openAppPathDialog();
 menuSelect.ondblclick=()=>{if(selectedApp==='@fusion')openAppPathDialog(true);};
 remove.onclick=()=>{
  if(!selectedApp||selectedApp==='@fusion'||!alive()||!window.confirm('선택한 프로그램 메뉴를 삭제하시겠습니까?'))return;
  draft.settings.popApps=draft.settings.popApps.filter(x=>DeckCore.popAppKey(x.path)!==selectedApp);
  switchMenu('');
 };
 const fusionButton=document.createElement('button');fusionButton.type='button';fusionButton.textContent='Fusion';fusionButton.title='Fusion 명령 관리자 · 클릭 등록 또는 슬롯으로 드래그';fusionButton.id='ii-pop-fusion-manager';
 const setFusionPanel=open=>{fusionButton.setAttribute('aria-pressed',String(open));};
 setFusionPanel(false);
 const openFusionPanel=async()=>{
  if(!alive()||!window.IIPopInspectorActive()||fusionButton.disabled)return;
  const owner=popInline;
  if(popFusionOwner===owner)return; // Property editing never toggles an open manager closed.
  if(window.IIFusion.panelOpen()){status('기존 Fusion 명령 관리자를 먼저 닫으세요.');return;}
  popFusionOwner=owner;setFusionPanel(true);fusionButton.disabled=true;
  try{if(!await window.deckBridge.fusionManager('pop')&&popFusionOwner===owner)window.IIPopFusionPanelClosed();}
  catch(error){if(popFusionOwner===owner)window.IIPopFusionPanelClosed();status(String(error.message||error));}
  finally{fusionButton.disabled=false;}
 };
 fusionButton.onclick=async()=>{
  if(!alive()||!window.IIPopInspectorActive()||fusionButton.disabled)return;
  if(popFusionOwner===popInline){window.IIPopFusionPanelClosed();try{await window.deckBridge.closeFusionManager('pop');}catch(error){status(String(error.message||error));}return;}
  await openFusionPanel();
 };
 menuControls.append(automatic,menuSelect,add,remove,fusionButton);refreshMenus();
 const mountChrome=dialog=>{
  const head=dialog.querySelector('.ii-action-title'),footer=dialog.querySelector(':scope > .inspector-save-bar'),knob=fields.querySelector('#ii-pop-knob')?.closest('label');
  if(!head||!footer||!knob)throw Error('POP 편집 헤더/하단 구성 누락');
  // Use the same header and existing confirm/cancel handlers; only relocate POP controls.
  head.querySelector('button[aria-label="닫기"]')?.remove();head.append(menuControls,knob);
  const cancel=[...footer.children].find(b=>b.tagName==='BUTTON'&&b.textContent==='취소');
  if(!cancel)throw Error('POP 취소 버튼 누락');
  cancel.addEventListener('click',e=>{if(popInline?.dialog!==dialog)return;e.preventDefault();e.stopImmediatePropagation();popInline.close();},{capture:true});
  footer.prepend(detail);footer.classList.add('ii-pop-footer');
 };
 const detectFusionPath=async()=>{
  const entry=draft.settings.popFusion,prior=entry.path;
  try{
   const found=await window.deckBridge.popFusionPath();
   if(!alive()||draft.settings.popFusion!==entry||entry.path!==prior||!DeckCore.popAppKey(found))return;
   if(prior&&await window.deckBridge.popAppPathValid(prior))return;
   if(!alive()||draft.settings.popFusion!==entry||entry.path!==prior)return;
   entry.path=found;refreshMenus();
  }catch{}
 };
 const controller={item:()=>slots()[selected]||null,refresh,editSettings,mountChrome,dismissMenu,insertFusion,setFusionPanel,detectFusionPath,cancelExternalDrop};
 popEditors.set(fields,controller);fields.append(wheelArea,detail);refresh();edit();
}
window.iconLabSpecialFields=(fields,draft)=>{
 if(draft.type==='pop-menu'){
  const row=document.createElement('label');row.textContent='선택 노브 ';const select=document.createElement('select');select.id='ii-pop-knob';
  for(const [id,name] of [[0,'노브 선택'],[1,'노브 1'],[2,'노브 2'],[3,'노브 3']])select.add(new Option(name,String(id)));
  select.value=String([1,2,3].includes(draft.settings.popKnob)?draft.settings.popKnob:0);select.onchange=()=>draft.settings.popKnob=Number(select.value);row.append(select);fields.append(row);
  renderPopSlots(fields,draft);return;
 }
 if(window.IIMarqueeTest.isTest(draft)){const hint=document.createElement('p');hint.className='hint';hint.textContent=window.IIMarqueeTest.description(draft.type)+' · 버튼을 누르면 시험 ON/OFF. 실제 GitHub 조회 없음.';fields.append(hint);return;}
 if(haKinds.has(draft.type)&&draft.type!=='ha-temp-humidity')haFields(fields,draft);
 if(window.IIGitHub.isGitHub(draft))window.IIGitHub.fields(fields,draft);
 if(draft.type==='fusion-command')window.IIFusion.fields(fields,draft);
 if(draft.type==='gesture-test'){
  const hint=document.createElement('p');hint.className='hint';hint.textContent='누르기 판정만 기록하며 실제 명령은 실행하지 않습니다.';fields.append(hint);
  for(const [slot,label] of [['single','한 번 누르기'],['double','두 번 누르기'],['hold','길게 누르기']]){
   const row=document.createElement('label');row.textContent=label+' ';const select=document.createElement('select');select.dataset.gestureTest=slot;
   for(const [id,name] of TEST_TOUCH_CHOICES)select.add(new Option(name,id));select.value=draft.settings[slot]||'none';select.onchange=()=>draft.settings[slot]=select.value;row.append(select);fields.append(row);
  }
  const row=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=draft.settings.logEnabled!==false;check.onchange=()=>draft.settings.logEnabled=check.checked;row.append(check,document.createTextNode(' 검증 로그 기록'));fields.append(row);
 }
 if(draft.type==='timer'){
  const preview=createInspectorCommand('알림음 미리듣기',()=>void toggleTimerSoundPreview({...draft.settings},preview));fields.append(preview);
 }
};
window.iconLabCompositeFields=(fields,draft)=>{
 if(!composites.has(draft.type))return;
 const area=document.createElement('div');area.className='ii-composite-fields';fields.append(area);
 if(draft.type==='multi-switch')draft.sequences??=[draft.children||[],[]];
 if(draft.type==='logic')draft.slots??={single:null,double:null,hold:null};
 draft.children??=[];
 if(draft.type==='multi'){const model=DeckCore.multiRows(draft);if(!draft.settings.rowDelays&&model?.rows)DeckCore.setMultiRows(draft,model.rows,model.tail||0);}
 let tab=0;
 const selectAction=()=>{const s=document.createElement('select');s.add(new Option('액션 선택',''));for(const id of MULTI_ALLOWED.filter(simple))s.add(new Option(ACTIONS.get(id)?.label||id,id));return s;};
 const edit=step=>orderedMultiDialog(step,next=>{Object.assign(step,next);draw();});
 const command=(label,fn)=>createInspectorCommand(label,fn);
 const delay=(value,apply)=>{const input=document.createElement('input');input.type='number';input.min='0';input.step='1';input.value=String(value||0);input.title='대기 시간 (ms)';input.onchange=()=>apply(Math.max(0,Math.round(Number(input.value)||0)));return input;};
 const draw=()=>{
  area.replaceChildren();
  if(draft.type==='logic'){
   for(const [key,label] of [['single','한 번 누르기'],['double','두 번 누르기'],['hold','길게 누르기']]){
    const row=document.createElement('div');row.className='ii-composite-row';const s=selectAction();s.options[0].textContent='동작 없음';s.value=draft.slots[key]?.type||'';
    s.onchange=()=>{draft.slots[key]=s.value?newAction(s.value):null;draw();};
    row.append(document.createTextNode(label),s);if(draft.slots[key])row.append(command('속성',()=>edit(draft.slots[key])));area.append(row);
   }return;
  }
  if(draft.type==='multi-switch'){const tabs=document.createElement('div');for(let i=0;i<2;i++)tabs.append(command((i===tab?'● ':'')+'상태 '+(i+1),()=>{tab=i;draw();}));area.append(tabs);}
  const list=draft.type==='multi-switch'?draft.sequences[tab]:draft.children;
  for(const [i,step] of list.entries()){
   const row=document.createElement('div');row.className='ii-composite-row';
   if(draft.type==='multi')row.append(delay(step.settings?.multiBeforeMs,ms=>{step.settings.multiBeforeMs=ms;}));
   row.append(document.createTextNode((i+1)+'. '+(step.kind==='delay'?'대기 '+step.ms+'ms':ACTIONS.get(step.type)?.label||step.type)));
   if(step.kind!=='delay')row.append(command('속성',()=>edit(step)));
   row.append(command('↑',()=>{if(i>0){[list[i-1],list[i]]=[list[i],list[i-1]];draw();}}),command('↓',()=>{if(i<list.length-1){[list[i+1],list[i]]=[list[i],list[i+1]];draw();}}),command('삭제',()=>{list.splice(i,1);draw();}));area.append(row);
  }
  const pick=selectAction();area.append(pick,command('추가',()=>{if(pick.value){list.push(newAction(pick.value));draw();}}));
  if(draft.type==='multi'){draft.settings.rowDelays=true;area.append(document.createTextNode('마지막 대기 (ms)'),delay(draft.settings.multiTrailingMs,ms=>draft.settings.multiTrailingMs=ms));}
  else if(draft.type==='multi-switch')area.append(document.createTextNode('동작 간격 (ms)'),delay(draft.settings.nextActionMs||100,ms=>draft.settings.nextActionMs=ms));
 };
 draw();
};
// All three press slots use the same heading, even before assignment.
function actionHeading(root,item,host=null){
 const row=document.createElement('div');row.className='ii-action-controls';
 const glyph=document.createElement('span');glyph.className='ii-current-action-icon';glyph.setAttribute('aria-hidden','true');
 if(isExternal(item)){const info=externalInfo(item);if(info?.a.iconData){const img=document.createElement('img');img.src=info.a.iconData;img.alt='';img.style.cssText='width:20px;height:20px;object-fit:contain';glyph.append(img);}else glyph.append(sourceMark(item.settings.runtime==='elgato-original'?'streamdeck':'ulanzi'));}
 else if(item)glyph.append(window.D200XPanelIcons.create(item.type));else{glyph.textContent='—';glyph.classList.add('ii-empty-action-icon');}
 const name=document.createElement('strong');name.dataset.actionType=item?.type||'';name.textContent=item?(isExternal(item)?item.settings.actionName||item.title:ACTIONS.get(item.type)?.label||item.type):'미등록 액션';name.title=name.textContent;
 const button=document.createElement('button');button.type='button';button.id='ii-action-settings';button.textContent='속성편집';button.disabled=!item||(isExternal(item)?!!window.IIExternalAssignments.availability(item)||!externalInfo(item)?.a.propertyInspector:!supported(item.type));
 if(!item)button.title='액션을 등록한 후 속성을 편집할 수 있습니다.';
 const notice=document.createElement('span');notice.id='ii-action-status';notice.setAttribute('role','status');notice.hidden=true;
 row.append(glyph,name,button,notice);
 const toolbar=root.querySelector(':scope > .action-layout-toolbar');if(host)host.append(row);else if(toolbar)toolbar.before(row);else root.prepend(row);
 return {row,button,notice};
}
window.iconLabEmptyPressInspector=root=>{
 actionHeading(root,null);
 const visual=root.querySelector(':scope > .inspector-visual-placeholder'),message=root.querySelector(':scope > .press-empty-message');
 if(visual){
  message?.remove();root.classList.add('state-title-inspector');visual.removeAttribute('aria-hidden');visual.className='state-title-layout';
  const section=document.createElement('section');section.className='inspector-icon-section';const cards=document.createElement('div');cards.className='sdk-state-icons';
  for(const name of ['Key Up','Key Down']){
   const {card,heading,preview}=createStateIconCard(name,'sdk-state-icon single-basic-disabled-card');card.inert=true;card.setAttribute('aria-disabled','true');
   const row=document.createElement('div');row.className='state-title-control';
   const check=document.createElement('input');check.type='checkbox';check.className='state-title-visible';check.disabled=true;const input=document.createElement('input');input.className='state-title-input';input.disabled=true;const style=document.createElement('button');style.type='button';style.className='state-title-style';style.textContent='T⌄';style.disabled=true;row.append(check,input,style);
   const palette=document.createElement('button');palette.type='button';palette.className='key-background-trigger ii-key-palette';palette.innerHTML=II_KEY_COLOR_ICON;palette.disabled=true;preview.append(palette);
   card.append(heading,row,iiKeyPreviewCell(preview),createStateIconButtons());cards.append(card);
  }
  section.append(cards);const preview=document.createElement('div');preview.className='preview';preview.inert=true;preview.setAttribute('aria-disabled','true');const card=document.createElement('div');card.className='action-preview-card';const title=document.createElement('strong');title.textContent='미리보기';const image=document.createElement('div');image.className='preview-key';card.append(title,image);const test=createInspectorCommand('▶ 실행',()=>{});test.className='action-preview-test';test.dataset.blocked='true';test.disabled=true;preview.append(card,test);visual.append(section,preview);
 }
 window.iconLabArrangeInspector(root);
};
// Resolve only existing named shortcuts; unknown combinations keep their titles.
function iiHotkeyTitleName(keys){
 const api=window.DeckHotkeys,id=api.matchPreset(keys,HOTKEY_PRESETS);
 const label=HOTKEY_PRESET_LABELS.find(([key])=>key&&key===id)?.[1];
 return label||api.advisory(keys,HOTKEY_PRESETS).replace(/^Windows 전역 단축키 · /,'');
}
function iiApplyHotkeyTitle(item,previousKeys){
 if(item.type!=='hotkey')return;
 const label=iiHotkeyTitleName(item.settings.keys);
 if(!label)return;
 const previous=iiHotkeyTitleName(previousKeys);
 const eligible=value=>!value||value==='단축키'||(!!previous&&value===previous);
 if(eligible(item.title))item.title=label;
 for(const entry of Object.values(item.settings.stateTitles||{}))
  if(entry&&eligible(entry.title))entry.title=label;
}
window.iconLabBindAction=(root,item,executeButton,host=null)=>{
 const {row,button,notice}=actionHeading(root,item,host);
 if(window.IIPopInspectorActive()){button.onclick=()=>popInline.editor.editSettings();executeButton.dataset.blocked='true';executeButton.disabled=true;executeButton.title='POP 명령 실행은 아직 지원하지 않습니다.';return;}
 if(item.type==='github-multi')window.IIGitHub.syncInspector(window.IIGitHub.visual(item,state.selected),state.selected);
 if(isExternal(item)){const slot=state.selected;button.onclick=()=>void openExternalInspector(slot,item).catch(e=>status(String(e.message||e)));executeButton.dataset.blocked=String(!!window.IIExternalAssignments.availability(item));executeButton.disabled=executeButton.dataset.blocked==='true';return;}
 button.addEventListener('click',async event=>{
  event.preventDefault();event.stopPropagation();const session=inspectorSession;
  if(item.type==='pop-menu'&&inspectorSession?.dirty){status('먼저 변경 사항을 저장하세요.');return;}
  if(item.type==='indicator'){openIndicatorProperties(root,item,session);return;}
  if(item.type==='fusion-command'){try{if(await window.IISettings.needsFusion()){if(!inspectorTargetCurrent(session,item))return;window.IISettings.open('fusion',()=>{if(inspectorTargetCurrent(session,item))button.click();});return;}}catch(e){status(String(e.message||e));return;}if(!inspectorTargetCurrent(session,item))return;try{await window.IIFusion.open(item,session);}catch(e){status(String(e.message||e));}return;}
  if(haKinds.has(item.type)||window.IIGitHub.isGitHub(item)){const gh=window.IIGitHub.isGitHub(item);try{if(await (gh?window.IISettings.needsGitHub():window.IISettings.needsHA())){if(!inspectorTargetCurrent(session,item))return;window.IISettings.open(gh?'github':'ha',()=>{if(inspectorTargetCurrent(session,item))button.click();});return;}}catch(e){status(String(e.message||e));return;}if(!inspectorTargetCurrent(session,item))return;}
  if(document.querySelector('dialog.ii-action-dialog[open]'))return;
  for(const stale of document.querySelectorAll('dialog.ii-action-dialog:not([open])'))stale.remove();
  try{
   log({event:'action-settings-open',slot:state.selected,type:item.type});
   orderedMultiDialog(item,(draft,keepOpen=false)=>{
    const pop=item.type==='pop-menu';
    if(pop?(!popInline||popInline.item!==item||popInline.scope!==scope()||!inspectorTargetCurrent(popInline.session,item)):!inspectorTargetCurrent(session,item))return pop?false:undefined;
    const appearance={};for(const key of ['keyPressIcons','sdkStateIcons','stateTitles','keyBackgrounds','iconScales','iconPositions'])if(item.settings?.[key]!==undefined)appearance[key]=item.settings[key];
    const priorName=item.settings?.commandName,priorEntity=item.settings?.entityId,priorHAName=item.settings?.autoEntityTitle||item.settings?.selectedDeviceName||haStates.get(priorEntity)?.name;
    const previousHotkey=item.type==='hotkey'?item.settings?.keys:undefined;
    if(item.type==='pop-menu'&&popInline){
     const editing=popInline,previous=item.settings,previousShared=state.sharedPopMenu;
     // Keep the saved profile independent from the still-editable dialog draft.
     DeckCore.setSharedPopMenu(state,draft);
     item.settings=clone({...item.settings,...appearance});
     editing.committing=true;
     persistInspectorChange();
     saveInspector();
     if(inspectorSession?.dirty){
      item.settings=previous;
      if(previousShared)state.sharedPopMenu=previousShared;else delete state.sharedPopMenu;
      persistInspectorChange();
      editing.committing=false;
      updateInspectorSaveButtons();
      status('POP 설정 저장 실패 · 다시 확인하세요.');
      return false;
     }
     editing.session=inspectorSession;
     editing.committing=false;
     if(!keepOpen)editing.close(false);
     render();log({event:keepOpen?'pop-settings-apply':'action-settings-confirm',slot:state.selected,type:item.type});
     return true;
    }
    item.settings={...draft.settings,...appearance};
    if(item.type==='ha-temp-humidity'){
     const selectedName=String(item.settings.selectedDeviceName||'').trim();
     if(selectedName){
      const previousAuto=priorHAName||item.settings.autoEntityTitle||'';
      const pair=item.settings.stateTitles;
      if(pair&&item.settings.haTitlePairVersion!==1){
       const first=pair.first,second=pair.second;
       if(second&&second.enabled===false&&(!second.title||second.title===first?.title)){
        second.enabled=true;
        second.title=first?.title||selectedName;
        second.style??={...(first?.style||item.titleStyle||{})};
       }
       item.settings.haTitlePairVersion=1;
      }
      const canReplace=value=>!value||value===previousAuto||value===ACTIONS.get(item.type)?.label;
      if(canReplace(item.title))item.title=selectedName;
      if(pair)for(const key of ['first','second']){
       const entry=pair[key];
       if(entry&&canReplace(entry.title))entry.title=selectedName;
      }
      item.settings.autoEntityTitle=selectedName;
     }
    }
    iiApplyHotkeyTitle(item,previousHotkey);
    if(haKinds.has(item.type)&&item.settings.entityId){const selectedName=item.settings.selectedEntityName||haStates.get(item.settings.entityId)?.name;if(selectedName&&(!item.title||item.title===priorHAName||item.title===ACTIONS.get(item.type)?.label)){const oldTitle=item.title;item.title=selectedName;item.settings.autoEntityTitle=selectedName;for(const entry of Object.values(item.settings.stateTitles||{})){if(entry&&(!entry.title||entry.title===oldTitle||entry.title===priorHAName))entry.title=selectedName;}}}
    if(item.type==='fusion-command'&&item.settings.commandName&&(!item.title||item.title===priorName||item.title===ACTIONS.get(item.type)?.label))item.title=item.settings.commandName;
    const selectedPath=item.settings.app||item.settings.path;
    if(['open','open-app','file-open','folder-shortcut'].includes(item.type)&&selectedPath&&(!item.title||item.title===item.settings.autoAppTitle)){
      const label=String(selectedPath).split(/[/\\\\]/).filter(Boolean).pop()||String(selectedPath);
      item.title=label.replace(/\\.(exe|lnk|bat|cmd)$/i,'');item.settings.autoAppTitle=item.title;
    }
    for(const key of ['children','sequences','slots'])if(composites.has(item.type)&&draft[key]!==undefined)item[key]=clone(draft[key]);
    persistInspectorChange();
    render();log({event:'action-settings-confirm',slot:state.selected,type:item.type});
    if(['open','open-app','file-open'].includes(item.type)&&selectedPath){
     window.iconLabArtworkPending=true;
     void updateApplicationArtwork(item,selectedPath,inspectorSession).catch(e=>status('프로그램 아이콘 확인 실패: '+String(e.message||e))).finally(()=>{window.iconLabArtworkPending=false;});
    }
   },true);
  }catch(e){status('속성편집 실패: '+String(e.message||e));log({event:'action-settings-error',type:item.type,error:String(e.stack||e)});}
 });
 if(composites.has(item.type)){
  const key=DeckCore.runtimeActionKey(state,state.selected,'down'),record=activeRuns.get(key);
  const pause=createInspectorCommand(record?.gate?.paused?'재개':'일시정지',()=>{if(!record?.gate)return;if(record.gate.paused)record.gate.resume();else record.gate.pause();pause.textContent=record.gate.paused?'재개':'일시정지';});pause.disabled=!record?.gate;
  const stop=createInspectorCommand('중단',()=>record?.controller.abort());stop.disabled=!record?.controller;row.append(pause,stop);
 }
 if(item.type==='open-app'&&item.settings?.app){const selected=String(item.settings.app);notice.title=selected;notice.textContent='선택: '+selected.split(/[/\\\\]/).pop()+' · 확인 후 저장';}
 if(item.type==='logic'){const select=document.createElement('select');select.id='ii-logic-gesture';for(const [value,label] of [['single','한 번'],['double','두 번'],['hold','길게']])select.add(new Option(label,value));row.append(select);}
 if(deviceKinds.has(item.type)&&(!deviceOnline||item.type==='gesture-test')){executeButton.dataset.blocked='true';executeButton.disabled=true;executeButton.title='D200X 실기 연결 후 실행 검증';notice.textContent='실기 연결 후 검증';}
 else executeButton.title='Ulanzi SDK 실행 이벤트를 통해 저장된 동작을 실행합니다';
};
window.iiUpdateSafe=()=>!popInline&&!inspectorSession?.dirty&&!busy&&!activeRuns.size&&!document.querySelector('dialog.ii-action-dialog[open],#ii-pop-knob-warning[open]');
const doubleClickKey='deckforge-ii-editor-doubleclick-v1';
window.IIEditorDoubleClick={
 get(){const v=localStorage.getItem(doubleClickKey);return ['properties','execute','none'].includes(v)?v:'properties';},
 save(v){if(!['properties','execute','none'].includes(v))throw Error('잘못된 더블클릭 설정');localStorage.setItem(doubleClickKey,v);return v;},
 activate(index){
  const mode=this.get();if(mode==='none'||index===13||!Number.isInteger(index)||index<0||index>18)return;
  if(state.selected!==index){
   if(inspectorSession?.dirty){showInspectorLeaveDialog(()=>{choose(index);this.activate(index);});return;}
   choose(index);
  }
  if(state.selected!==index)return;
  const item=index<13?DeckCore.visibleActions(state)[index]:DeckCore.controlBinding(state,index)?.down;
  if(mode==='properties'){
   const button=document.querySelector('#inspector #ii-action-settings');
   if(button&&!button.disabled){button.click();return;}
   if(index>=14)document.getElementById('inspector')?.scrollIntoView({block:'nearest'});
  }else if(index>=14||item)runActionPreview('down');
 }
};
function openIndicatorProperties(root,item,session){
 if(document.querySelector('dialog.ii-action-dialog[open]')||!inspectorTargetCurrent(session,item))return;
 const before=clone(state),dirty=session.dirty,holder=root.querySelector('.ii-indicator-number-settings');
 if(!holder)return;
 let confirmed=false;
 orderedMultiDialog(item,()=>{confirmed=true;},true,{
  fields(fields){
   fields.classList.add('ii-indicator-dialog-fields');
   fields.append(...Array.from(holder.children));
  },
  onClose(){
   if(!confirmed){state=DeckCore.migrateState(before);inspectorSession=session;session.dirty=dirty;}
   render();
  }
 });
}
window.iconLabKnobProperties=(root,item,test,gesture)=>{
 const host=document.createElement('div');host.className='control-action-editor ii-knob-properties';root.append(host);
 if(!item||!test){actionHeading(root,null,host);return;}
 if(isExternal(item)){window.iconLabBindAction(root,item,test,host);return;}
 const {button}=actionHeading(root,item,host),index=state.selected;
 button.onclick=()=>{
  const session=inspectorSession;
  if(document.querySelector('dialog.ii-action-dialog[open]'))return;
  if(item.type==='fusion-command'){void window.IIFusion.open(item,session).catch(e=>status(String(e.message||e)));return;}
  orderedMultiDialog(item,draft=>{
   if(state.selected!==index||DeckCore.controlAction(DeckCore.controlBinding(state,index),gesture)!==item||inspectorSession!==session)return;
   item.settings=clone(draft.settings);persistInspectorChange();renderControlInspector();
  },true);
 };
};
window.iconLabArrangeInspector=root=>{const toolbar=root.querySelector(':scope > .action-layout-toolbar'),grid=toolbar?.querySelector('.press-tabs-grid'),save=toolbar?.querySelector('.inspector-save-bar');if(root.classList.contains('indicator-inspector')){
 const holder=document.createElement('div');holder.className='ii-indicator-number-settings';holder.hidden=true;
 for(const [i,row] of Array.from(root.querySelectorAll('.indicator-number-row')).entries()){const title=document.createElement('strong');title.textContent=i===0?'Key Up 번호':'Key Down 번호';holder.append(title,row);}
 root.append(holder);
 }if(grid&&save&&!grid.querySelector('.ii-save-tile')){const cell=document.createElement('div');cell.className='ii-save-tile';cell.append(save);grid.append(cell);toolbar.classList.add('ii-four-tile-toolbar');}const visual=root.querySelector(':scope > .state-title-layout,:scope > .action-single-visual,:scope > .inspector-visual-placeholder');if(visual)visual.classList.add('ii-icon-outline');};
window.iconLabRunFusion=async(item,index,assertTarget=()=>{})=>{
 const initial=scope();
 if(inspectorSession?.dirty)throw Error('먼저 변경 사항을 저장하세요.');
 const needsSetup=await window.IISettings.needsFusion();
 assertTarget();
 if(scope()!==initial||inspectorSession?.dirty)throw Error('동작 대상이 변경되었습니다.');
 if(needsSetup){
  status('Fusion 연결 설정이 필요합니다.');
  window.IISettings.open('fusion',()=>{if(state.selected===index&&scope()===initial)document.querySelector('#ii-action-settings')?.click();});
  return false;
 }
 if(!await window.IIFusion.run(item))throw Error('Fusion 실행 실패');
 status('Fusion 명령 실행 요청 완료');return true;
};
// Narrow LCD POP trigger; no executable command enters the popup.
let popTriggerPending=false,popSelectionSerial=0,popSelection=null;
window.IIPopTriggerIdle=()=>!popTriggerPending;
// POP input is returned only to the trusted main callback for a native foreground check.
const popExecutionTypes=new Set(DeckCore.POP_SLOT_TYPES);
 const wideHoldPopRoot=()=>{if(DeckCore.wideHoldConfig(state.wideDisplay,state.page).navigation!=='pop-menu')return null;DeckCore.normalizeSharedPopMenu(state);const buttons=DeckCore.activePopButtons(state);return buttons.find(b=>[1,2,3].includes(Number(DeckCore.sharedPopAction(state,b)?.settings.popKnob)))||buttons[0]||DeckCore.makeSideAction({navigation:'pop-menu'});};const popTriggerIndex=i=>i===21?13:i>=19?i-5:i;
 const validPopTrigger=i=>Number.isInteger(i)&&(i>=0&&i<13||[14,15,19,20,21].includes(i));
 const popRoot=i=>i===21?wideHoldPopRoot():i<13?DeckCore.visibleActions(state)[i]:DeckCore.controlBinding(state,popTriggerIndex(i))?.[i>=19?'sideHold':'down'];
 const popEnabled=(i,root)=>i>=14||pressEnabled(root,'single');
 const popSignature=root=>JSON.stringify(DeckCore.sharedPopAction(state,root));
window.IIPopTriggerSnapshot=index=>{
 if(!validPopTrigger(index)||!window.iiUpdateSafe?.()||window.D200XPageEntryPending?.()||window.D200XUnsavedWarning?.())return null;
 DeckCore.normalizeSharedPopMenu(state);const root=popRoot(index),token=window.D200XPageEntryToken?.(),menu=DeckCore.sharedPopAction(state,root);
 if(!menu||!popEnabled(index,root)||![1,2,3].includes(Number(menu.settings.popKnob))||typeof token!=='string'||!token)return null;
 const slots=menu.settings.popSlots.map(item=>{if(!item)return null;const visual=popSlotVisual(item);return {title:popSlotLabel(item),glyph:popGlyphs[item.type]||'•',image:visual?.icon?.kind==='file'?visual.icon.value:null};});
 return {token,knob:Number(menu.settings.popKnob),slots};
};
window.IIPopDisplaySnapshot=async (index,appPath=null,verifiedFusion=false)=>{
 const initial=window.IIPopTriggerSnapshot(index);
 if(!initial)return null;
 const root=popRoot(index),signature=popSignature(root);
 const {items,matched}=DeckCore.selectPopMenu(DeckCore.sharedPopAction(state,root),appPath,verifiedFusion);
 const slots=await Promise.all(items.map(async item=>item?{title:popSlotLabel(item),glyph:popGlyphs[item.type]||'•',image:await popSlotFrame(item)}:null));
 const current=window.IIPopTriggerSnapshot(index);
 if(!current||current.token!==initial.token||current.knob!==initial.knob||popRoot(index)!==root||popSignature(root)!==signature)return null;
 const revision=++popSelectionSerial;
 popSelection={revision,index,token:current.token,knob:current.knob,root,signature,items,generation:physicalGeneration};
 return {...current,slots,revision,matched,hasHotkey:items.some(item=>item?.type==='hotkey'),hasText:items.some(item=>item?.type==='text'),guardedSlots:items.map(item=>!!item&&['system-scroll','edit-history','system-zoom','clipboard-edit','window-state','window-monitor','brush-size','timeline-step','timeline-zoom'].includes(item.type))};
};
window.IIPopHotkeyResult=(revision,ok)=>{if(revision===popSelectionSerial)status(ok===true?'POP 단축키 실행 완료':'POP 단축키 실행 실패 · 대상 창 또는 입력 상태를 확인하세요.');};
window.IIPopTextResult=(revision,ok)=>{if(revision===popSelectionSerial)status(ok===true?'POP 상용구 입력 완료':'POP 상용구 입력 실패 · 대상 창 또는 입력 상태를 확인하세요.');};
window.IIPopFusionResult=(revision,ok)=>{if(revision===popSelectionSerial)status(ok===true?'POP Fusion 명령 실행 완료':'POP Fusion 명령 실행 실패 · 활성 Fusion 창 및 연결을 확인하세요.');};
window.IIPopExecuteSelection=async(index,token,knob,revision,selected)=>{
 const captured=popSelection;
 if(!captured||captured.revision!==revision||captured.index!==index||captured.token!==token||captured.knob!==knob||!Number.isInteger(selected)||selected<0||selected>=captured.items.length)return false;
 popSelection=null; // Consume exactly once, even on a rejected selection.
 const target=()=>deviceOnline&&captured.generation===physicalGeneration&&!inspectorSession?.dirty&&!popInline&&!window.D200XPageEntryPending?.()&&!window.D200XUnsavedWarning?.()&&window.D200XPageEntryToken?.()===token&&popRoot(index)===captured.root&&popSignature(captured.root)===captured.signature&&popEnabled(index,captured.root);
 if(!window.iiUpdateSafe?.()||!target())return false;
 const action=captured.items[selected];
 if(!action)return false;
 if(!popExecutionTypes.has(action.type)){status('POP: 지원하지 않는 액션입니다.');return false;}
 const settings=clone(action.settings||{});
 for(const key of ['keyPressIcons','sdkStateIcons','stateTitles','keyBackgrounds','iconScales','iconPositions'])delete settings[key];
 const runKey=DeckCore.runtimeActionKey(state,popTriggerIndex(index),index>=19?'hold':'down'),controller=new AbortController();
 activeRuns.set(runKey,{controller,gate:null,physical:true});
 try{
  const received=await window.deckBridge.labRun(popTriggerIndex(index),action.type,settings);
  if(controller.signal.aborted||!target()||received.type!==action.type)return false;
  if(action.type==='hotkey'){
   const outcome=DeckCore.planAction({...action,settings:received.settings},state.page,state.pages.length);
   if(outcome.kind!=='windows-hotkey'||typeof outcome.keys!=='string'||!outcome.keys)return false;
   return {kind:'pop-hotkey',keys:outcome.keys};
  }
  if(action.type==='text'){
   const outcome=DeckCore.planAction({...action,settings:received.settings},state.page,state.pages.length);
   if(outcome.kind!=='type-text'||typeof outcome.text!=='string'||outcome.text.length>2048||typeof outcome.enter!=='boolean'||!['typing','clipboard'].includes(outcome.mode))return false;
   return {kind:'pop-text',text:outcome.text,enter:outcome.enter,mode:outcome.mode};
  }
  if(action.type==='fusion-command'){
   const id=received.settings?.commandId;
   if(typeof id!=='string'||!id||id!==settings.commandId)return false;
   return {kind:'pop-fusion',commandId:id};
  }
  const result=await executeMultiStep({...action,settings:received.settings},controller.signal,'ii-pop:'+index+':'+selected);
  if(result===false)throw Error('실행 함수가 실패를 반환했습니다.');
  status('POP 명령 실행 완료');log({event:'pop-action-result',slot:index,selection:selected,type:action.type,ok:true});
  return true;
 }catch(error){status('POP 실행 실패: '+String(error.message||error));log({event:'pop-action-result',slot:index,selection:selected,type:action.type,ok:false});return false;}
 finally{activeRuns.delete(runKey);}
};
function invokePopTrigger(index,slot,physical,root){
 if(slot!=='single'||!popEnabled(index,root))return true;
 DeckCore.normalizeSharedPopMenu(state);if(![1,2,3].includes(Number(DeckCore.sharedPopAction(state,root)?.settings.popKnob))){
  status('POP 메뉴 속성에서 노브를 지정하세요.');
  if(!document.querySelector('#ii-pop-knob-warning[open]')){
   const dialog=document.createElement('dialog');dialog.id='ii-pop-knob-warning';dialog.className='inspector-unsaved-dialog';
   const title=document.createElement('strong');title.textContent='POP 메뉴 노브 미설정';
   const message=document.createElement('p');message.textContent='POP 메뉴 속성에서 사용할 노브를 지정하고 저장한 후 다시 실행하세요.';
   const footer=document.createElement('div');footer.className='inspector-unsaved-actions';footer.append(createInspectorCommand('확인',()=>dialog.close(),'primary'));dialog.append(title,message,footer);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();if(physical)void window.deckBridge.popKnobWarning().catch(error=>status(String(error.message||error)));
  }return true;
 }
 if(popTriggerPending){status('POP 호출 중입니다.');return true;}
 const target=window.IIPopTriggerSnapshot(index);
 if(!target){status('노브를 지정하고 변경 사항을 저장한 후 다시 시험하세요.');return true;}
 const signature=popSignature(root),initialScope=scope(),generation=physicalGeneration;
 popTriggerPending=true;
 void(async()=>{
  try{
   const received=await window.deckBridge.labRun(popTriggerIndex(index),'pop-menu',{popKnob:target.knob});
   const latest=window.IIPopTriggerSnapshot(index);
   if(received.type!=='pop-menu'||received.settings?.popKnob!==target.knob||!latest||latest.token!==target.token||latest.knob!==target.knob||scope()!==initialScope||popRoot(index)!==root||popSignature(root)!==signature||(physical&&generation!==physicalGeneration)||(!physical&&state.selected!==popTriggerIndex(index)))return;
   const opened=await window.deckBridge.popTestOpen(index,target.knob,target.token);
   status(opened==='closed'?'POP 메뉴 닫기':opened?'POP 메뉴 호출 · 명령 선택':'POP 호출 불가 · 장치 상태를 확인하세요.');
  }catch(error){status('POP 호출 실패: '+String(error.message||error));}
  finally{popTriggerPending=false;}
 })();
 return true;
}
window.IIPopInvokeSide=(index,gesture,root,physical)=>index===13&&gesture==='hold'?invokePopTrigger(21,'single',physical,wideHoldPopRoot()):invokePopTrigger(gesture==='hold'?index+5:index,'single',physical,root);
 window.IIPopOpenSideSettings=item=>{
  if(popInline||inspectorSession?.dirty||!inspectorTargetCurrent(inspectorSession,item))return;
  orderedMultiDialog(item,(draft,keepOpen=false)=>{
   const editing=popInline;if(!editing||editing.item!==item||!inspectorTargetCurrent(editing.session,item))return false;
   const previous=item.settings,previousShared=state.sharedPopMenu;DeckCore.setSharedPopMenu(state,draft);editing.committing=true;persistInspectorChange();saveInspector();
   if(inspectorSession?.dirty){item.settings=previous;if(previousShared)state.sharedPopMenu=previousShared;else delete state.sharedPopMenu;persistInspectorChange();editing.committing=false;return false;}
   editing.session=inspectorSession;editing.committing=false;if(!keepOpen)editing.close(false);render();return true;
  },true);
 };
 window.iconLabRunAction=(index=state.selected,slot=activePressTab,fromPress=false,githubMode='refresh')=>{
 const physical=fromPress==='physical',initialScope=scope();
 const root=DeckCore.visibleActions(state)[index],item=pressIsOrdinary(root)?pressSlotAction(root,slot):root;
 if(root?.type==='pop-menu')return invokePopTrigger(index,slot,physical,root);
 if(item?.type==='pop-menu'){status('POP는 일반 LCD 버튼의 한 번 누르기 전용입니다.');return true;}
 if(window.IIMarqueeTest?.isTest(root)){if(inspectorSession?.dirty){status('먼저 변경 사항을 저장하세요.');return true;}window.IIMarqueeTest.toggle(root,index);return true;}
 const fixedMultiOpen=root?.type==='github-multi'&&githubMode==='open';
 if(root?.type==='github-multi'&&slot!=='single')return true;
 if(pressIsOrdinary(root)&&!pressEnabled(root,slot)&&!fixedMultiOpen){status('비활성 동작입니다.');return true;}
 if(!item||(!executable(item.type)&&!(deviceOnline&&deviceKinds.has(item.type)&&item.type!=='gesture-test'))){status('아직 연결되지 않은 동작입니다.');return true;}
 if(inspectorSession?.dirty){status('먼저 변경 사항을 저장하세요.');return true;}
 const fixedTarget=fixedMultiOpen?window.IIGitHub.captureTarget(root,index):null;
 const runKey=DeckCore.runtimeActionKey(state,index,'down');
 if((!physical&&busy)||activeRuns.has(runKey)){status('이미 실행 중입니다.');return true;}
 const folder=DeckCore.activeFolder(state);
 const outcome=DeckCore.planAction(item,folder?(folder.pageIndex||0):state.page,folder?DeckCore.folderPageCount(state):state.pages.length);
  // Direct integrations bypass the legacy action planner; log the actual dispatch kind.
  const dispatchKind=haKinds.has(item.type)||window.IIGitHub.isGitHub(item)||item.type==='fusion-command'?item.type:outcome.kind;
 const focusKinds=new Set(['windows-hotkey','windows-hotkey-switch','type-text','system-shortcut','windows-switch','edit-history','scroll','zoom-reset']);
 const delay=!fromPress&&(composites.has(item.type)||focusKinds.has(outcome.kind)||(outcome.kind==='adjust'&&outcome.target==='zoom'));
 if(!physical)busy=true;const start=performance.now(),controller=new AbortController(),record={controller,gate:null,physical};activeRuns.set(runKey,record);
 const currentTarget=()=>scope()===initialScope&&(physical||state.selected===index)&&!inspectorSession?.dirty&&DeckCore.visibleActions(state)[index]===root&&(!pressIsOrdinary(root)||((fixedMultiOpen||pressEnabled(root,slot))&&pressSlotAction(root,slot)===item));
 const assertTarget=()=>{if(controller.signal.aborted)throw Error('실행 취소');if(!currentTarget())throw Error('동작 대상이 바뀌었습니다.');};
 void(async()=>{
  try{
   status('SDK 실행 요청 중…');
   log({event:'action-test-request',slot:index,gesture:slot,type:item.type,actionKind:dispatchKind});
   if(delay){for(let n=3;n>0;n--){status('실행까지 '+n+'초 · 대상 창으로 전환하세요');await new Promise(r=>setTimeout(r,1000));}}
   assertTarget();
   const settings=clone(item.settings||{});
   if(haKinds.has(item.type)||window.IIGitHub.isGitHub(item))for(const key of ['keyPressIcons','sdkStateIcons','stateTitles','keyBackgrounds','iconScales','iconPositions'])delete settings[key];
   if(item.type==='open-app'){
    if(typeof settings.app!=='string'||!settings.app.trim())throw Error('프로그램 경로를 지정하고 저장하세요.');
    // Appearance data is unrelated to execution; do not send large image/GIF bytes.
    for(const key of ['keyPressIcons','sdkStateIcons','stateTitles','keyBackgrounds','iconScales','iconPositions'])delete settings[key];
   }
   const received=await window.deckBridge.labRun(index,item.type,settings);
   assertTarget();
   if(received.type!==item.type)throw Error('동작 대상이 바뀌었습니다.');
   const action={...item,settings:received.settings};
   if(action.type==='fusion-command'){if(!await window.iconLabRunFusion(action,index,assertTarget))return;}
    else if(window.IIGitHub.isGitHub(action)){const needsSetup=await window.IISettings.needsGitHub();assertTarget();if(needsSetup){status('GitHub 인증 설정이 필요합니다.');window.IISettings.open('github',()=>{if(currentTarget()&&state.selected===index)document.querySelector('#ii-action-settings')?.click();});return;}const value=await window.IIGitHub.run(action,index,githubMode,fixedTarget);status(githubMode==='open'?'GitHub 빌드 열기':'GitHub 상태 갱신 · '+value.status);}
    else if(haKinds.has(action.type)){const needsSetup=await window.IISettings.needsHA();assertTarget();if(needsSetup){status('Home Assistant 연결 설정이 필요합니다.');window.IISettings.open('ha',()=>{if(currentTarget()&&state.selected===index)document.querySelector('#ii-action-settings')?.click();});return;}const value=await window.deckBridge.haRun(action.type,action.settings);status(value?'HA 요청 완료 · '+value.state:'HA 요청 완료');}
    else if(deviceKinds.has(action.type)){if(outcome.kind==='device-sleep')await window.deckBridge.sleepDisplay();else if(outcome.kind==='device-brightness-set')await window.deckBridge.setBrightness(outcome.value);else if(outcome.kind==='device-brightness')await window.deckBridge.adjustBrightness(outcome.direction,outcome.count||1);else throw Error('실기 입력으로 검증하세요.');status('장치 동작 요청 완료');}
   else if(navKinds.has(action.type)){
    if(outcome.kind==='invalid')throw Error(outcome.message);
    if(action.type==='folder'){if(!DeckCore.enterFolder(state,index))throw Error('폴더 열기 실패');}
    else if(action.type==='profile'){
     const names=state.profileNames,pos=names.findIndex(p=>p.id===state.profileId),target=outcome.profile;
     const id=target==='next'?names[(pos+1)%names.length]?.id:target==='previous'?names[(pos-1+names.length)%names.length]?.id:target;
     if(!id||!DeckCore.switchProfile(state,id))throw Error('프로필을 찾을 수 없습니다.');
    }else if(action.type==='indicator'){const message=executeSideNavigation(index,'single',null);status(message||'페이지 표시');}
    else if(outcome.kind==='page'){if(folder)DeckCore.changeFolderPage(state,outcome.page);else{state.page=outcome.page;state.selected=null;}}
    cancelFolderAutoExit();persist();render();status('탐색 동작 실행 완료');
   }else if(composites.has(action.type)){
    const position=action.settings?.activeState===1?1:0,options={state:position,random:Math.random(),gesture:fromPress?slot:(document.querySelector('#ii-logic-gesture')?.value||'single')};
    const plan=DeckCore.planComposite(action,options);
    if(plan.kind!=='composite'||!plan.steps.length)throw Error(plan.message||'하위 액션을 등록하세요.');
    if(plan.steps.some(s=>s.kind!=='delay'&&!simple(s.type)))throw Error('연결되지 않은 하위 액션이 있습니다.');
    let n=0;const gate=DeckCore.createMultiPauseGate(controller.signal);record.gate=gate;
    runningMultiActions.add(runKey);
    const progress={controller,gate,step:1,total:plan.steps.filter(x=>x.kind!=='delay').length};
    if(action.type==='multi')runningMultiProgress.set(runKey,progress);
    if(state.selected===index)renderInspector();
    const refresh=()=>{renderGrid();window.refreshSelectedVisual?.();window.scheduleDeckSync?.(0);};
    try{await DeckCore.runComposite(action,{...options,signal:controller.signal,wait:ms=>gate.wait(ms),nextActionMs:action.settings.nextActionMs||0,onStep:(step,total)=>{progress.step=step;progress.total=total;refresh();},execute:async step=>{
     await gate.ready();const result=await executeMultiStep(step,controller.signal,JSON.stringify([runKey,options.state,options.gesture,n++]));if(result===false)throw Error('하위 액션 실행 실패');
    }});}finally{runningMultiActions.delete(runKey);if(runningMultiProgress.get(runKey)===progress)runningMultiProgress.delete(runKey);refresh();}
    if(action.type==='multi-switch'){item.settings.activeState=1-position;persist();render();}
    status('SDK 복합 동작 실행 완료');
   }else if(action.type==='timer'){executeHardwareAction(DeckCore.previewHardwareEvent(index,'down'),true,true,item,true);status('SDK 타이머 실행 요청 · 실제 알림 확인');}
   else{
    const result=await executeMultiStep(action,undefined,'ii-test:'+index+':'+slot);
    if(result===false)throw Error('실행 함수가 실패를 반환했습니다.');
    status('SDK 실행 요청 완료 · 대상 프로그램의 실제 반응 확인');
   }
   if(!navKinds.has(action.type)&&scope()===initialScope)scheduleFolderExitAfterAction();
   log({event:'action-test-result',slot:index,gesture:slot,type:item.type,actionKind:dispatchKind,ms:performance.now()-start,ok:true});
  }catch(e){status('실행 실패: '+String(e.message||e));log({event:'action-test-result',slot:index,type:item.type,ok:false,error:String(e.message||e),ms:performance.now()-start});}
  finally{activeRuns.delete(runKey);if(!physical)busy=false;if(composites.has(item.type)&&state.selected===index&&!inspectorSession?.dirty)renderInspector();}
 })();
 return true;
};
const timingKey='deckforge-ii-press-times';
let times={doubleMs:200,holdMs:600};
try{const saved=JSON.parse(localStorage.getItem(timingKey)||'{}');for(const key of Object.keys(times))if(Number.isInteger(saved[key])&&saved[key]>=50&&saved[key]<=5000)times[key]=saved[key];}catch{}
function scope(){return JSON.stringify([state.profileId,state.page,state.folderPath||[],DeckCore.activeFolder(state)?.pageIndex||0]);}
function snapshot(index,physical=false){
 const root=DeckCore.visibleActions(state)[index];
 if(!root||inspectorSession?.dirty)return null;
 const active=slot=>root.type!=='pop-menu'&&(root.type==='gesture-test'||(root.type==='logic'?!!root.slots?.[slot]:pressIsOrdinary(root)&&pressEnabled(root,slot)&&!!pressSlotAction(root,slot)));
 if(root.type==='github-multi')return {index,root,physical,scope:scope(),signature:JSON.stringify(root),hasDouble:window.IIGitHub.canStep(root),hasHold:true,legacyHold:false};
 const legacyHold=root.type==='open-app'&&!active('hold')&&['close','force'].includes(root.settings?.hold);
 return {index,root,physical,scope:scope(),signature:JSON.stringify(root),hasDouble:active('double')||(root.type==='github-multi'&&pressEnabled(root,'double')&&!pressSlotAction(root,'double')),hasHold:active('hold')||legacyHold||(window.IIGitHub.isGitHub(root)&&pressEnabled(root,'hold')&&!pressSlotAction(root,'hold')),legacyHold};
}
const makeRecognizer=()=>window.IIKeyPress.create({
 current:s=>!!s&&(s.physical||state.selected===s.index)&&scope()===s.scope&&DeckCore.visibleActions(state)[s.index]===s.root&&!inspectorSession?.dirty&&JSON.stringify(s.root)===s.signature,
 fire:(s,slot)=>{
  log({event:'press-gesture',slot:s.index,gesture:slot});
  if(s.root.type==='gesture-test'){const target=s.root.settings?.[slot]||'none';if(s.root.settings?.logEnabled!==false)log({event:'gesture-test-result',slot:s.index,gesture:slot,target});status('입력 검증 · '+({single:'한 번',double:'두 번',hold:'길게'}[slot])+' · 실제 실행 없음');return;}
  if(s.root.type==='github-multi'){
   if(slot==='double'){window.IIGitHub.step(s.root,s.index,1);return;}
   if(slot==='hold'){window.iconLabRunAction(s.index,'single',s.physical?'physical':true,'open');return;}
  }
  if(window.IIGitHub.isGitHub(s.root)&&slot!=='single'&&!pressSlotAction(s.root,slot)&&pressEnabled(s.root,slot)){
   if(slot==='hold'){window.iconLabRunAction(s.index,'single',s.physical?'physical':true,'open');return;}
  }
   if(slot==='hold'&&s.legacyHold){
   if(busy)return;busy=true;
   void window.deckBridge.labRun(s.index,'open-app',{app:s.root.settings.app,hold:s.root.settings.hold}).then(received=>window.deckBridge.closeLocalApp(received.settings.app,received.settings.hold==='force')).then(()=>status('길게 누르기: 프로그램 종료 요청 완료'),e=>status('실행 실패: '+String(e.message||e))).finally(()=>{busy=false;});return;
  }
  window.iconLabRunAction(s.index,slot,s.physical?'physical':true);
 }
});
const recognizer=makeRecognizer(),physicalRecognizer=makeRecognizer();let physicalGeneration=0,physicalQueue=Promise.resolve();
const physicalFolderDown=new Set();
window.iconLabCancelPhysical=()=>{physicalGeneration++;physicalFolderDown.clear();physicalRecognizer.cancelAll();for(const record of activeRuns.values())if(record.physical)record.controller.abort();};
window.iconLabPhysicalInput=(index,pressed)=>{
 const generation=physicalGeneration,root=pressed?DeckCore.visibleActions(state)[index]:null;
 const folder=root?.type==='folder',folderScope=folder?scope():null;
 const s=pressed&&!folder?snapshot(index,true):null;
 const trace=stage=>{if(folder)void log({event:'folder-input-ii',slot:index,stage});};
 physicalQueue=physicalQueue.then(async()=>{
  if(generation!==physicalGeneration){trace('generation-before-sdk');return;}
  if(folder){
   if(physicalFolderDown.has(index)){trace('duplicate-down');return;}
   if(inspectorSession?.dirty){trace('dirty-before-sdk');return;}
   if(scope()!==folderScope||DeckCore.visibleActions(state)[index]!==root){trace('target-before-sdk');return;}
   physicalFolderDown.add(index);
  }
  if(!pressed)physicalFolderDown.delete(index);
  trace('sdk-press');
  const event=await window.deckBridge.labPress(index,pressed);
  if(generation!==physicalGeneration){trace('generation-after-sdk');return;}
  if(event.slot!==index||event.pressed!==pressed)throw Error('SDK 입력 불일치');
  if(folder){
   if(inspectorSession?.dirty){trace('dirty-after-sdk');return;}
   if(window.D200XPageEntryPending?.()||scope()!==folderScope||DeckCore.visibleActions(state)[index]!==root){trace('target-after-sdk');return;}
   trace('single-dispatch');
   window.iconLabRunAction(index,'single','physical');
   return;
  }
  if(DeckCore.visibleActions(state)[index]?.type==='indicator'){window.executeD200XKey?.({kind:1,index,state:pressed?1:0,pressed});return;}
  physicalRecognizer.input(index,pressed,s,times);
 }).catch(e=>{trace('sdk-or-dispatch-error');window.iconLabCancelPhysical();status('실기 입력 오류: '+String(e.message||e));});return physicalQueue;
};
let pressQueue=Promise.resolve();
window.iconLabPressInput=(index,pressed)=>{
 const s=pressed?snapshot(index):null;
 pressQueue=pressQueue.then(async()=>{
  const event=await window.deckBridge.labPress(index,pressed);
  if(event.slot!==index||event.pressed!==pressed)throw Error('SDK 입력 불일치');
  recognizer.input(index,pressed,s,times);
 }).catch(e=>{recognizer.cancelAll();status('누름 시험 실패: '+String(e.message||e));});
 return pressQueue;
};
window.IISettingsPress={get:()=>({...times}),save:value=>{const next={doubleMs:Number(value.doubleMs),holdMs:Number(value.holdMs)};if(!Object.values(next).every(v=>Number.isInteger(v)&&v>=50&&v<=5000))throw Error('누름 판정 시간은 50~5000ms 사이의 정수로 입력하세요.');if(activeRuns.size)throw Error('실행 중인 액션을 먼저 종료하세요.');localStorage.setItem(timingKey,JSON.stringify(next));times=next;recognizer.cancelAll();window.iconLabCancelPhysical();return {...times};}};
window.iconLabPressReady=()=>{window.addEventListener('blur',()=>recognizer.cancelAll());};

})();
