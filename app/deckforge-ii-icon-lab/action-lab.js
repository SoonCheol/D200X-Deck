'use strict';
(()=>{
const pendingKinds=new Set(['brightness','sleep','device-brightness','virtual','folder','profile','previous','next','goto','indicator','gesture-test','multi','multi-switch','random','logic','ha-toggle','sd-plugin']);
const supported=id=>MULTI_ALLOWED.includes(id)&&!pendingKinds.has(id);
let busy=false;
window.iconLabSupports=supported;
function status(message){window.d200xActionStatus?.(message);const node=document.getElementById('ii-action-status');if(node)node.textContent=message;}
const log=record=>window.deckBridge.labLog(record).catch(()=>{});
window.iconLabAssignAction=(id,index=state.selected,drop=false,confirmed=false)=>{
 if(!supported(id)||!Number.isInteger(index)||index<0||index>=13)return;
 if(busy){status('실행 시험 중에는 액션을 바꿀 수 없습니다.');return;}
 if(inspectorSession?.dirty){showInspectorLeaveDialog(()=>window.iconLabAssignAction(id,index,drop,confirmed));return;}
 const old=currentPage()[index],occupied=DeckCore.visibleActions(state)[index],next=newAction(id);
 if(drop&&occupied&&!confirmed){
  if(document.querySelector('#ii-replace-action'))return;
  const dialog=document.createElement('dialog');dialog.id='ii-replace-action';dialog.className='inspector-unsaved-dialog';
  const title=document.createElement('strong');title.textContent='액션 변경 확인';
  const message=document.createElement('p');message.textContent='기존 '+(ACTIONS.get(occupied.type)?.label||occupied.type)+' 액션을 '+(ACTIONS.get(id)?.label||id)+'(으)로 변경하시겠습니까?';
  const footer=document.createElement('div');footer.className='inspector-unsaved-actions';
  const page=currentPage();
  footer.append(createInspectorCommand('취소',()=>dialog.close()),createInspectorCommand('변경',()=>{
   dialog.close();if(currentPage()===page&&DeckCore.visibleActions(state)[index]===occupied)window.iconLabAssignAction(id,index,true,true);
  },'primary'));
  dialog.append(title,message,footer);document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();return;
 }
 if(old?.type===id){choose(index);return;}
 if(old){
  next.title=old.title;next.titleStyle=clone(old.titleStyle);
  if(old.icon)next.icon=clone(old.icon);
  for(const name of ['keyPressIcons','sdkStateIcons','stateTitles','keyBackgrounds'])if(old.settings?.[name]!==undefined)next.settings[name]=clone(old.settings[name]);
 }
 // Explicit catalogue assignment after the unsaved-edit guard.
 const page=currentPage(),previous=page[index],previousSelected=state.selected,previousSession=inspectorSession,previousTab=activePressTab;
 inspectorSession=null;activePressTab='single';page[index]=next;state.selected=index;
 if(!persist(false)){page[index]=previous;state.selected=previousSelected;inspectorSession=previousSession;activePressTab=previousTab;render();return;}
 render();
 log({event:'action-select',slot:index,type:id});
};
window.iconLabRenderLibrary=()=>{
 const root=document.getElementById('library-list');root.replaceChildren();
 const query=document.getElementById('action-search').value.trim().toLocaleLowerCase();
 for(const [category,entries] of CATALOG){
  if(category==='플러그인 · Home Assistant')continue;
  const visible=entries.filter(([id,label])=>actionSearchMatches(id,category+' '+label+' '+(PANEL_SHORTCUTS[id]||''),query));
  if(!visible.length)continue;
  const section=document.createElement('section');section.className='group';
  const title=document.createElement('button');title.type='button';title.className='group-title ii-group-title';title.textContent=category;
  const body=document.createElement('div');title.setAttribute('aria-expanded','true');title.onclick=()=>{body.hidden=!body.hidden;title.setAttribute('aria-expanded',String(!body.hidden));};
  for(const [id,label] of visible){
   const entry=document.createElement('button');entry.type='button';entry.className='action-item ii-library-action';entry.dataset.actionId=id;
   const icon=document.createElement('span');icon.className='action-icon';icon.append(window.D200XPanelIcons.create(id));
   const name=document.createElement('span');name.className='action-caption';name.textContent=label;entry.append(icon,name);
   if(supported(id)){
    entry.draggable=true;entry.title=label+' · 클릭 또는 버튼으로 드래그';entry.onclick=()=>window.iconLabAssignAction(id);
    entry.ondragstart=e=>{e.dataTransfer.setData('application/x-d200x-action',id);e.dataTransfer.effectAllowed='copy';};
   }else{
    entry.disabled=true;entry.title='실기·탐색·복합 동작 연결 단계에서 구현';
    const note=document.createElement('small');note.textContent='연결 예정';entry.append(note);
   }
   body.append(entry);
  }
  section.append(title,body);root.append(section);
 }
};
window.iconLabBindAction=(root,item,executeButton)=>{
 const row=document.createElement('div');row.className='ii-action-controls';
 const name=document.createElement('strong');name.dataset.actionType=item.type;name.textContent=ACTIONS.get(item.type)?.label||item.type;
 const button=document.createElement('button');button.type='button';button.id='ii-action-settings';button.textContent='속성편집';button.disabled=!supported(item.type);
 button.addEventListener('click',event=>{
  event.preventDefault();event.stopPropagation();const session=inspectorSession;
  if(document.querySelector('dialog.ii-action-dialog[open]'))return;
  for(const stale of document.querySelectorAll('dialog.ii-action-dialog:not([open])'))stale.remove();
  try{
   log({event:'action-settings-open',slot:state.selected,type:item.type});
   orderedMultiDialog(item,draft=>{
    if(!inspectorTargetCurrent(session,item))return;
    const appearance={};for(const key of ['keyPressIcons','sdkStateIcons','stateTitles','keyBackgrounds'])if(item.settings?.[key]!==undefined)appearance[key]=item.settings[key];
    item.settings={...draft.settings,...appearance};
    persistInspectorChange();render();log({event:'action-settings-confirm',slot:state.selected,type:item.type});
   },true);
  }catch(e){status('속성편집 실패: '+String(e.message||e));log({event:'action-settings-error',type:item.type,error:String(e.stack||e)});}
 });
 const notice=document.createElement('span');notice.id='ii-action-status';notice.setAttribute('role','status');notice.textContent=supported(item.type)?'설정 후 저장 · 실행 테스트':'연결 예정';
 row.append(name,button,notice);
 if(item.type==='open-app'&&item.settings?.app){const selected=String(item.settings.app);notice.title=selected;notice.textContent='선택: '+selected.split(/[/\\\\]/).pop()+' · 확인 후 저장';}
 const toolbar=root.querySelector('.action-layout-toolbar');if(toolbar)toolbar.before(row);else root.prepend(row);
 if(!supported(item.type)){executeButton.dataset.blocked='true';executeButton.disabled=true;}
 else executeButton.title='Ulanzi SDK 실행 이벤트를 통해 저장된 동작을 실행합니다';
};
window.iconLabRunAction=()=>{
 const index=state.selected,root=DeckCore.visibleActions(state)[index],item=pressIsOrdinary(root)?pressSlotAction(root,activePressTab):root;
 if(!item||!supported(item.type)){status('아직 연결되지 않은 동작입니다.');return true;}
 if(inspectorSession?.dirty){status('먼저 변경 사항을 저장하세요.');return true;}
 if(busy){status('이미 실행 중입니다.');return true;}
 const outcome=DeckCore.planAction(item,state.page,state.pages.length);
 const focusKinds=new Set(['windows-hotkey','windows-hotkey-switch','type-text','system-shortcut','windows-switch','edit-history','scroll','zoom-reset']);
 const delay=focusKinds.has(outcome.kind)||(outcome.kind==='adjust'&&outcome.target==='zoom');
 busy=true;const start=performance.now();
 void(async()=>{
  try{
   status('SDK 실행 요청 중…');
   log({event:'action-test-request',slot:index,type:item.type,kind:outcome.kind});
   if(delay){for(let n=3;n>0;n--){status('실행까지 '+n+'초 · 대상 창으로 전환하세요');await new Promise(r=>setTimeout(r,1000));}}
   if(state.selected!==index||DeckCore.visibleActions(state)[index]!==root||inspectorSession?.dirty)throw Error('시험 액션이 변경되어 취소했습니다.');
   const settings=clone(item.settings||{});
   if(item.type==='open-app'){
    if(typeof settings.app!=='string'||!settings.app.trim())throw Error('프로그램 경로를 지정하고 저장하세요.');
    // Appearance data is unrelated to execution; do not send large image/GIF bytes.
    for(const key of ['keyPressIcons','sdkStateIcons','stateTitles','keyBackgrounds'])delete settings[key];
   }
   const received=await window.deckBridge.labRun(index,item.type,settings);
   if(received.type!==item.type||state.selected!==index||DeckCore.visibleActions(state)[index]!==root||inspectorSession?.dirty)throw Error('시험 대상이 바뀌었습니다.');
   const action={...item,settings:received.settings};
   if(action.type==='timer'){runActionPreview('down',true);status('SDK 타이머 실행 요청 · 실제 알림 확인');}
   else{
    const result=await executeMultiStep(action,undefined,'ii-test:'+index);
    if(result===false)throw Error('실행 함수가 실패를 반환했습니다.');
    status('SDK 실행 요청 완료 · 대상 프로그램의 실제 반응 확인');
   }
   log({event:'action-test-result',slot:index,type:item.type,ms:performance.now()-start,ok:true});
  }catch(e){status('실행 실패: '+String(e.message||e));log({event:'action-test-result',slot:index,type:item.type,ok:false,error:String(e.message||e),ms:performance.now()-start});}
  finally{busy=false;}
 })();
 return true;
};
})();
