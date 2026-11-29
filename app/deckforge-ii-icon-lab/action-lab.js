'use strict';
(()=>{
const pendingKinds=new Set(['brightness','sleep','device-brightness','virtual','folder','profile','previous','next','goto','indicator','gesture-test','multi','multi-switch','random','logic','ha-toggle','sd-plugin']);
let busy=false;
function status(message){window.d200xActionStatus?.(message);const node=document.getElementById('ii-action-status');if(node)node.textContent=message;}
const log=record=>window.deckBridge.labLog(record).catch(()=>{});
window.iconLabBindAction=(root,item,executeButton)=>{
 const toolbar=root.querySelector('.action-layout-toolbar');if(!toolbar)return;
 const row=document.createElement('div');row.className='ii-action-controls';
 const select=document.createElement('select');select.id='ii-action-type';select.setAttribute('aria-label','시험할 기본 액션');
 const supported=[...new Set(MULTI_ALLOWED)].filter(id=>!pendingKinds.has(id));
 for(const id of supported.sort((a,b)=>(ACTIONS.get(a)?.label||a).localeCompare(ACTIONS.get(b)?.label||b,'ko'))){select.append(new Option(ACTIONS.get(id)?.label||id,id));}
 if(!supported.includes(item.type))select.append(new Option((ACTIONS.get(item.type)?.label||item.type)+' (별도 시험)',item.type));
 select.value=item.type;
 select.onchange=()=>{
  const id=select.value,index=state.selected;
  const assign=()=>{
   if(!supported.includes(id)||state.selected!==index)return;
   const next=newAction(id);
   // Preserve all edited appearance data; replace action-specific settings only.
   next.title=item.title;next.titleStyle=clone(item.titleStyle);
   if(item.icon)next.icon=clone(item.icon);
   for(const name of ['keyPressIcons','sdkStateIcons','stateTitles','keyBackgrounds'])if(item.settings?.[name])next.settings[name]=clone(item.settings[name]);
   currentPage()[index]=next;persistInspectorChange();render();
   log({event:'action-select',slot:index,type:id});
  };
  if(inspectorSession?.dirty){select.value=item.type;showInspectorLeaveDialog(assign);}else assign();
 };
 const button=document.createElement('button');button.type='button';button.id='ii-action-settings';button.textContent='액션 속성 설정';button.disabled=pendingKinds.has(item.type);
 button.onclick=()=>orderedMultiDialog(item,draft=>{
  if(!inspectorTargetCurrent(inspectorSession,item))return;
  // The modal owns a detached draft; copy only action settings on confirmation.
  const appearance={};for(const name of ['keyPressIcons','sdkStateIcons','stateTitles','keyBackgrounds'])if(item.settings?.[name]!==undefined)appearance[name]=item.settings[name];
  item.settings={...draft.settings,...appearance};
  persistInspectorChange();render();log({event:'action-settings-confirm',slot:state.selected,type:item.type});
 },true);
 const notice=document.createElement('span');notice.id='ii-action-status';notice.setAttribute('role','status');notice.textContent=pendingKinds.has(item.type)?'별도 단계에서 시험':'설정 후 저장 · 실행 테스트';
 row.append(select,button,notice);toolbar.prepend(row);
 if(pendingKinds.has(item.type)){executeButton.dataset.blocked='true';executeButton.disabled=true;}
 else executeButton.title='저장된 동작을 실제 실행합니다';
};
window.iconLabRunAction=()=>{
 const index=state.selected,root=DeckCore.visibleActions(state)[index],item=pressIsOrdinary(root)?pressSlotAction(root,activePressTab):root;
 if(!item||pendingKinds.has(item.type)){status('별도 단계에서 시험하는 동작입니다.');return true;}
 if(inspectorSession?.dirty){status('먼저 변경 사항을 저장하세요.');return true;}
 if(item.type==='timer'){log({event:'timer-test-request',slot:index});return false;}
 if(busy){status('이미 실행 중입니다.');return true;}
 const outcome=DeckCore.planAction(item,state.page,state.pages.length);
 const focusKinds=new Set(['windows-hotkey','windows-hotkey-switch','type-text','system-shortcut','windows-switch','edit-history','scroll','zoom-reset']);
 const delay=focusKinds.has(outcome.kind)||(outcome.kind==='adjust'&&outcome.target==='zoom');
 busy=true;
 const start=performance.now();
 void(async()=>{
  try{
   log({event:'action-test-request',slot:index,type:item.type,kind:outcome.kind});
   if(delay){
    for(let n=3;n>0;n--){status('실행까지 '+n+'초 · 대상 창으로 전환하세요');await new Promise(r=>setTimeout(r,1000));}
   }
   if(DeckCore.visibleActions(state)[index]!==root)throw Error('시험 액션이 변경되어 취소했습니다.');
   const result=await executeMultiStep(item,undefined,'ii-test:'+index);
   if(result===false)throw Error('실행 함수가 실패를 반환했습니다.');
   status('실행 요청 완료 · 대상 프로그램의 실제 반응 확인');
   log({event:'action-test-result',slot:index,type:item.type,ms:performance.now()-start,ok:true});
  }catch(e){status('실행 실패: '+String(e.message||e));log({event:'action-test-result',slot:index,type:item.type,ok:false,error:String(e.message||e),ms:performance.now()-start});}
  finally{busy=false;}
 })();
 return true;
};
})();
