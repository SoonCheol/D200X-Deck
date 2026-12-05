'use strict';
(()=>{
const kinds=new Set(['github-build','github-multi']),colors={success:'#39D98A',failure:'#FF6262',running:'#FFD35A',queued:'#80C4FF',neutral:'#FFFFFF'},results=new Map(),positions=new Map(),manual=new Map(),revisions=new Map();
const isGitHub=item=>kinds.has(item?.type||item);
const targets=item=>item.type==='github-multi'?(Array.isArray(item.settings?.targets)?item.settings.targets:[]):[item.settings||{}];
const signature=t=>JSON.stringify([t?.repository||'',t?.workflow||'',t?.branch||'']);
const positionKey=(item,index)=>JSON.stringify([state.profileId,state.page,state.folderPath||[],index,targets(item).map(signature)]);
const chosen=(item,index)=>{const rows=targets(item);return rows[(positions.get(positionKey(item,index))||0)%Math.max(1,rows.length)];};
const valid=t=>!!(t?.repository&&t.workflow);
const canStep=item=>item?.type==='github-multi'&&targets(item).length>1;
const captureTarget=(item,index)=>{const t=chosen(item,index);return t?{repository:t.repository,branch:t.branch,workflow:t.workflow,label:t.label}:null;};
function syncInspector(visual,index){if(visual?.type!=='github-multi'||state.selected!==index||typeof document==='undefined')return;const root=document.getElementById('inspector'),input=root?.querySelector('#key-title');if(input){input.value=visual.title;input.readOnly=true;}const preview=root?.querySelector('.single-basic-edit-card .sdk-state-preview');if(preview)void window.iconLabPaint?.(preview,visual,index,false);}
function rawVisual(item,index){const t=chosen(item,index),v=valid(t)?results.get(signature(t)):null,name=t?.label||t?.repository?.split('/').at(-1)||'GitHub';const value=valid(t)&&manual.has(signature(t))?{status:'조회 중',kind:'neutral',number:v?.number}:v||{status:valid(t)?'조회 준비':'설정 확인',kind:'neutral'};return {...item,title:name,titleStyle:{...item.titleStyle,align:'top',visible:true,marquee:item.settings?.marquee!==false,marqueeSpeed:Number(item.settings?.marqueeSpeed)||1000},sensorDisplay:true,ghDisplay:{status:value.progress?.phase||value.status,number:[value.number?'#'+value.number:'',value.progress?.total>0?value.progress.done+'/'+value.progress.total:''].filter(Boolean).join(' '),color:colors[value.kind]||colors.neutral,progress:value.kind==='success'?1:value.progress?.total>0?Math.min(1,Math.max(0,value.progress.done/value.progress.total)):null,detail:value.progress?.detail||''}};}
function visual(item,index){const v=rawVisual(item,index);if(window.iiMultiMarqueeBlocked?.(v,index))return {...v,titleStyle:{...v.titleStyle,marquee:false}};return v;}
function redraw(slots){if(slots.length){renderGrid(slots);window.refreshSelectedVisual?.();window.scheduleNativeDeckSync?.(slots);}}
const visibleTargets=()=>DeckCore.visibleActions(state).flatMap((root,i)=>{const item=root?.pressMeta?pressDisplayAction(root):root;return isGitHub(item)?[{item,i,t:chosen(item,i)}]:[];});
function redrawTarget(key){if(typeof state!=='undefined')redraw(visibleTargets().filter(x=>signature(x.t)===key).map(x=>x.i));}
function refresh(t){
 const key=signature(t);if(manual.has(key))return manual.get(key);
 revisions.set(key,(revisions.get(key)||0)+1);
 const task=Promise.resolve().then(()=>window.deckBridge.githubPoll({...t,force:true})).then(value=>{results.set(key,value);return value;}).finally(()=>{if(manual.get(key)===task){manual.delete(key);redrawTarget(key);}});
 manual.set(key,task);redrawTarget(key);return task;
}
let polling=false;
async function tick(){if(polling||typeof state==='undefined')return;polling=true;try{const info=await window.deckBridge.githubInfo();window.IISettings.updateGitHub(info);if(!info.configured)return;const slots=visibleTargets();const before=new Map(results);await Promise.allSettled([...new Map(slots.filter(x=>valid(x.t)).map(x=>[signature(x.t),x.t])).values()].map(async t=>{const key=signature(t),rev=revisions.get(key);if(manual.has(key))return;const value=await window.deckBridge.githubPoll(t);if(!manual.has(key)&&revisions.get(key)===rev)results.set(key,value);}));const changed=slots.filter(x=>JSON.stringify(before.get(signature(x.t)))!==JSON.stringify(results.get(signature(x.t)))).map(x=>x.i);if(changed.length)redraw(changed);}finally{polling=false;}}
window.addEventListener('DOMContentLoaded',()=>{setInterval(()=>void tick().catch(()=>{}),1000);});
function fields(root,draft){
 const section=document.createElement('div'),notice=document.createElement('p');notice.className='hint';const list=document.createElement('div');section.className='ii-github-fields';list.className='ii-github-list';section.append(notice,list);root.append(section);
 const command=(label,fn)=>createInspectorCommand(label,fn);
 const multi=draft.type==='github-multi',blank=()=>({repository:'',branch:'',workflow:'',label:''});
 const rows=multi?(draft.settings.targets??=[]):[draft.settings];
 if(multi){section.classList.add('ii-github-multi-fields');if(!rows.length)rows.push(blank());}
 let repositories=[],revision=0,dragged=null,repoControls=[],refreshing=false;
 function clearDrag(){dragged=null;for(const box of list.querySelectorAll('.ii-github-target'))box.classList.remove('ii-github-dragging','ii-github-drop-before','ii-github-drop-after');}
 function move(row,target,after){const from=rows.indexOf(row),to=rows.indexOf(target);if(from<0||to<0||from===to)return;rows.splice(from,1);rows.splice(rows.indexOf(target)+(after?1:0),0,row);draw();}
 const select=(rows,current,placeholder)=>{const s=document.createElement('select');s.add(new Option(placeholder,''));for(const x of rows)s.add(new Option(x.label,x.value));if(current&&!rows.some(x=>x.value===current))s.add(new Option(current,current));s.value=current||'';return s;};
 const fill=(s,rows,current,placeholder)=>{const next=select(rows,current,placeholder);s.replaceChildren(...Array.from(next.options));s.value=current||'';};
 function draw(){clearDrag();const rev=++revision;list.replaceChildren();repoControls=[];rows.forEach((row,i)=>{
  const box=document.createElement('div'),inputs=document.createElement('div');box.className='ii-github-target';inputs.className='ii-github-inputs';box.append(inputs);const repo=select(repositories,row.repository,'저장소 선택'),branch=select([],row.branch,'전체 브랜치'),workflow=select([],row.workflow,'빌드 종류 선택'),label=document.createElement('input');label.value=row.label||'';label.placeholder='표시 이름';label.oninput=()=>row.label=label.value;repoControls.push({repo,row});
  const load=async()=>{if(multi){branch.disabled=workflow.disabled=!row.repository;}if(!row.repository)return;const selected=row.repository;try{const data=await window.deckBridge.githubCatalog(selected);if(rev!==revision||selected!==row.repository||!box.isConnected)return;fill(branch,data.branches,row.branch,'전체 브랜치');fill(workflow,data.workflows,row.workflow,'빌드 종류 선택');notice.textContent=data.truncated?'목록 일부만 표시됨':'목록 조회 완료';}catch(e){if(rev===revision&&selected===row.repository&&box.isConnected)notice.textContent=String(e.message||e);}};
  repo.onchange=()=>{const old=row.repository?.split('/').at(-1)||'';row.repository=repo.value;row.branch='';row.workflow='';if(!row.label||row.label===old){row.label=repo.value.split('/').at(-1)||'';label.value=row.label;}fill(branch,[],'','전체 브랜치');fill(workflow,[],'','빌드 종류 선택');void load();};branch.onchange=()=>row.branch=branch.value;workflow.onchange=()=>row.workflow=workflow.value;
  for(const [name,input] of [['저장소',repo],['브랜치',branch],['빌드 종류',workflow],['표시 이름',label]]){
   const field=document.createElement('label');field.append(document.createTextNode(name+' '));
   if(multi&&input===label){const wrap=document.createElement('div'),clear=command('×',()=>{if(!label.value)return;label.value='';label.dispatchEvent(new Event('input',{bubbles:true}));label.dispatchEvent(new Event('change',{bubbles:true}));label.focus();});wrap.className='ii-clear-field';clear.className='ii-clear-input';clear.title='입력값 지우기';clear.setAttribute('aria-label','표시 이름 지우기');clear.addEventListener('mousedown',e=>e.preventDefault());wrap.append(label,clear);field.append(wrap);}else field.append(input);
   inputs.append(field);
  }
  if(draft.type==='github-multi'){
   box.classList.add('ii-github-multi-target');
   const rail=document.createElement('div');rail.className='ii-github-row-tools';
   const handle=command('⠿',()=>{}),remove=command('×',()=>{const index=rows.indexOf(row);if(index>=0){rows.splice(index,1);if(!rows.length)rows.push(blank());draw();}});
   handle.className='ii-github-drag-handle';handle.draggable=true;handle.title='드래그하여 저장소 순서 변경 (↑/↓ 키도 가능)';handle.setAttribute('aria-label','저장소 순서 이동');
   remove.className='ii-github-remove';remove.title='저장소 삭제';remove.setAttribute('aria-label','저장소 삭제');
   handle.addEventListener('dragstart',e=>{clearDrag();dragged=row;box.classList.add('ii-github-dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-deckforge-ii-github-row',String(i));});
   handle.addEventListener('dragend',clearDrag);
   handle.addEventListener('keydown',e=>{if(!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const index=rows.indexOf(row),next=index+(e.key==='ArrowUp'?-1:1);if(next>=0&&next<rows.length){move(row,rows[next],next>index);list.querySelectorAll('.ii-github-drag-handle')[next]?.focus();}});
   const after=e=>e.clientY>=box.getBoundingClientRect().top+box.getBoundingClientRect().height/2;
   box.addEventListener('dragover',e=>{if(!dragged||dragged===row)return;e.preventDefault();e.dataTransfer.dropEffect='move';for(const other of list.querySelectorAll('.ii-github-target'))other.classList.remove('ii-github-drop-before','ii-github-drop-after');box.classList.add(after(e)?'ii-github-drop-after':'ii-github-drop-before');});
   box.addEventListener('dragleave',e=>{if(!box.contains(e.relatedTarget))box.classList.remove('ii-github-drop-before','ii-github-drop-after');});
   box.addEventListener('drop',e=>{if(!dragged)return;e.preventDefault();e.stopPropagation();const source=dragged,insertAfter=after(e);clearDrag();move(source,row,insertAfter);});
   rail.append(handle,remove);box.append(rail);
  }
  list.append(box);void load();
 });if(multi)section.dispatchEvent(new Event('ii-marquee-budget-change'));}
 if(multi){const add=command('저장소 추가',()=>{rows.push(blank());draw();});add.className='ii-github-add';list.before(add);}
 const marquee=document.createElement('input');marquee.type='checkbox';marquee.checked=draft.settings.marquee!==false;marquee.onchange=()=>draft.settings.marquee=marquee.checked;const speed=select([{value:'1000',label:'빠르게'},{value:'2000',label:'보통'},{value:'3000',label:'느리게'}],String(draft.settings.marqueeSpeed||1000),'속도');speed.onchange=()=>draft.settings.marqueeSpeed=Number(speed.value);const options=document.createElement('div'),marqueeLabel=document.createElement('label');options.className='ii-github-options';marqueeLabel.append(marquee,document.createTextNode('긴 저장소명 흐르기'));speed.setAttribute('aria-label','마퀴 속도');options.append(marqueeLabel,speed);section.append(options);
 const updateMarqueeControls=()=>{if(!multi)return;const blocked=!!window.iiMultiMarqueeBlocked?.(rawVisual(draft,state.selected),state.selected);marquee.checked=!blocked&&draft.settings.marquee!==false;marquee.disabled=blocked;speed.disabled=blocked;const title=blocked?'GIF 300KB 초과 · 표시 이름 또는 글꼴을 변경하면 다시 확인':'마퀴 속도';marquee.title=blocked?title:'';speed.title=title;};
 if(multi){section.addEventListener('input',updateMarqueeControls);section.addEventListener('change',updateMarqueeControls);section.addEventListener('ii-marquee-budget-change',updateMarqueeControls);updateMarqueeControls();}
 const refresh=async()=>{if(refreshing)return;refreshing=true;refreshButton.disabled=true;notice.textContent='저장소 목록 조회 중';try{const data=await window.deckBridge.githubCatalog('');repositories=data.repositories;if(multi){for(const {repo,row} of repoControls)fill(repo,repositories,row.repository,'저장소 선택');}else draw();notice.textContent=data.truncated?'저장소 목록 일부만 표시됨':'저장소 목록 조회 완료';}catch(e){notice.textContent=String(e.message||e);if(!multi)draw();}finally{refreshing=false;refreshButton.disabled=false;}};const refreshButton=command('목록 새로고침',()=>void refresh());refreshButton.className='ii-github-refresh';section.append(refreshButton);if(!multi){const hint=document.createElement('p');hint.className='ii-github-gesture-hint hint';hint.textContent=draft.type==='github-multi'?'한 번: 상태 갱신 · 두 번: 다음 · 길게: 빌드 열기':'한 번: 상태 갱신 · 길게: 빌드 열기';const detail=document.createElement('span');detail.textContent='개별 누름 액션 우선';hint.append(detail);section.append(hint);}draw();void refresh();
}
async function run(item,index,mode='refresh',captured=null){const t=mode==='open'&&captured?captured:chosen(item,index);if(!valid(t))throw Error('저장소와 빌드 종류를 설정하세요.');if(mode==='open'){await window.deckBridge.githubOpen(t);return true;}return refresh(t);}
function step(item,index,direction){const rows=targets(item);if(!canStep(item))return;const key=positionKey(item,index);positions.set(key,((positions.get(key)||0)+direction+rows.length)%rows.length);redraw([index]);void tick().catch(()=>{});}
window.IIGitHub={isGitHub,visual,fields,run,step,canStep,captureTarget,syncInspector};
})();
