'use strict';
(()=>{
const kinds=new Set(['github-build','github-multi']),colors={success:'#39D98A',failure:'#FF6262',running:'#FFD35A',queued:'#80C4FF',neutral:'#FFFFFF'},results=new Map(),positions=new Map();
const isGitHub=item=>kinds.has(item?.type||item);
const targets=item=>item.type==='github-multi'?(Array.isArray(item.settings?.targets)?item.settings.targets:[]):[item.settings||{}];
const signature=t=>JSON.stringify([t?.repository||'',t?.workflow||'',t?.branch||'']);
const positionKey=(item,index)=>JSON.stringify([state.profileId,state.page,state.folderPath||[],index,targets(item).map(signature)]);
const chosen=(item,index)=>{const rows=targets(item);return rows[(positions.get(positionKey(item,index))||0)%Math.max(1,rows.length)];};
const valid=t=>!!(t?.repository&&t.workflow);
function visual(item,index){const t=chosen(item,index),v=valid(t)?results.get(signature(t)):null,name=t?.label||t?.repository?.split('/').at(-1)||'GitHub';const value=v||{status:valid(t)?'조회 준비':'설정 확인',kind:'neutral'};return {...item,title:name,titleStyle:{...item.titleStyle,align:'top',visible:true,marquee:item.settings?.marquee!==false,marqueeSpeed:Number(item.settings?.marqueeSpeed)||1000},sensorDisplay:true,ghDisplay:{status:value.status,number:value.number?'#'+value.number:'',color:colors[value.kind]||colors.neutral}};}
function redraw(slots){if(slots.length){renderGrid(slots);window.refreshSelectedVisual?.();window.scheduleNativeDeckSync?.(slots);}}
let polling=false;
async function tick(){if(polling||typeof state==='undefined')return;polling=true;try{const info=await window.deckBridge.githubInfo();window.IISettings.updateGitHub(info);if(!info.configured)return;const slots=DeckCore.visibleActions(state).flatMap((root,i)=>{const item=root?.pressMeta?pressDisplayAction(root):root;return isGitHub(item)?[{item,i,t:chosen(item,i)}]:[];});const before=new Map(results);await Promise.allSettled([...new Map(slots.filter(x=>valid(x.t)).map(x=>[signature(x.t),x.t])).values()].map(async t=>{results.set(signature(t),await window.deckBridge.githubPoll(t));}));const changed=slots.filter(x=>JSON.stringify(before.get(signature(x.t)))!==JSON.stringify(results.get(signature(x.t)))).map(x=>x.i);if(changed.length)redraw(changed);}finally{polling=false;}}
window.addEventListener('DOMContentLoaded',()=>{setInterval(()=>void tick().catch(()=>{}),1000);});
function fields(root,draft){
 const section=document.createElement('div'),notice=document.createElement('p');notice.className='hint';const list=document.createElement('div');section.append(notice,list);root.append(section);
 const command=(label,fn)=>createInspectorCommand(label,fn);
 const rows=draft.type==='github-multi'?(draft.settings.targets??=[]):[draft.settings];let repositories=[],revision=0;
 const select=(rows,current,placeholder)=>{const s=document.createElement('select');s.add(new Option(placeholder,''));for(const x of rows)s.add(new Option(x.label,x.value));if(current&&!rows.some(x=>x.value===current))s.add(new Option(current,current));s.value=current||'';return s;};
 const fill=(s,rows,current,placeholder)=>{const next=select(rows,current,placeholder);s.replaceChildren(...Array.from(next.options));s.value=current||'';};
 function draw(){const rev=++revision;list.replaceChildren();rows.forEach((row,i)=>{
  const box=document.createElement('div');box.className='ii-github-target';const repo=select(repositories,row.repository,'저장소 선택'),branch=select([],row.branch,'전체 브랜치'),workflow=select([],row.workflow,'빌드 종류 선택'),label=document.createElement('input');label.value=row.label||'';label.placeholder='표시 이름';label.oninput=()=>row.label=label.value;
  const load=async()=>{if(!row.repository)return;const selected=row.repository;try{const data=await window.deckBridge.githubCatalog(selected);if(rev!==revision||selected!==row.repository||!box.isConnected)return;fill(branch,data.branches,row.branch,'전체 브랜치');fill(workflow,data.workflows,row.workflow,'빌드 종류 선택');notice.textContent=data.truncated?'목록 일부만 표시됨':'목록 조회 완료';}catch(e){notice.textContent=String(e.message||e);}};
  repo.onchange=()=>{const old=row.repository?.split('/').at(-1)||'';row.repository=repo.value;row.branch='';row.workflow='';if(!row.label||row.label===old){row.label=repo.value.split('/').at(-1)||'';label.value=row.label;}fill(branch,[],'','전체 브랜치');fill(workflow,[],'','빌드 종류 선택');void load();};branch.onchange=()=>row.branch=branch.value;workflow.onchange=()=>row.workflow=workflow.value;
  for(const [name,input] of [['저장소',repo],['브랜치',branch],['빌드 종류',workflow],['표시 이름',label]]){const field=document.createElement('label');field.append(document.createTextNode(name+' '),input);box.append(field);}
  if(draft.type==='github-multi')box.append(command('↑',()=>{if(i>0){[rows[i-1],rows[i]]=[rows[i],rows[i-1]];draw();}}),command('↓',()=>{if(i<rows.length-1){[rows[i+1],rows[i]]=[rows[i],rows[i+1]];draw();}}),command('삭제',()=>{rows.splice(i,1);draw();}));
  list.append(box);void load();
 });if(draft.type==='github-multi')list.append(command('저장소 추가',()=>{rows.push({repository:'',branch:'',workflow:'',label:''});draw();}));}
 const marquee=document.createElement('input');marquee.type='checkbox';marquee.checked=draft.settings.marquee!==false;marquee.onchange=()=>draft.settings.marquee=marquee.checked;const speed=select([{value:'1000',label:'빠르게'},{value:'2000',label:'보통'},{value:'3000',label:'느리게'}],String(draft.settings.marqueeSpeed||1000),'속도');speed.onchange=()=>draft.settings.marqueeSpeed=Number(speed.value);section.append(marquee,document.createTextNode(' 긴 저장소명 흐르기 '),speed);
 const refresh=async()=>{notice.textContent='목록 조회 중';try{const data=await window.deckBridge.githubCatalog('');repositories=data.repositories;notice.textContent=data.truncated?'저장소 목록 일부만 표시됨':'저장소 목록 조회 완료';draw();}catch(e){notice.textContent=String(e.message||e);draw();}};section.append(command('목록 새로고침',()=>void refresh()));if(draft.type==='github-multi')section.append(document.createTextNode(' 한 번: 빌드 열기 · 두 번: 다음 · 길게: 이전 (개별 누름 액션 우선)'));draw();void refresh();
}
async function run(item,index){const t=chosen(item,index);if(!valid(t))throw Error('저장소와 빌드 종류를 설정하세요.');await window.deckBridge.githubOpen(t);}
function step(item,index,direction){const rows=targets(item);if(!rows.length)return;const key=positionKey(item,index);positions.set(key,((positions.get(key)||0)+direction+rows.length)%rows.length);redraw([index]);void tick().catch(()=>{});}
window.IIGitHub={isGitHub,visual,fields,run,step};
})();
