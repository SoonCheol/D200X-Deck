'use strict';
(()=>{
const names={general:'일반',auth:'인증 관리',ha:'Home Assistant',fusion:'Fusion',github:'GitHub'};
let active=null,haStatus={configured:false,online:false},githubStatus={configured:false,online:false},fusionStatus={configured:false,online:false};
function element(tag,txt,cls){const el=document.createElement(tag);if(txt)el.textContent=txt;if(cls)el.className=cls;return el;}
function button(label,fn){const b=element('button',label);b.type='button';b.onclick=fn;return b;}
function statusLabel(s){return s.online?'연결 정상':s.configured?'연결 오류 / 확인 중':'미설정';}
function update(s){haStatus={configured:!!s.configured,online:!!s.online};for(const x of document.querySelectorAll('[data-ii-ha-status]')){x.dataset.state=haStatus.online?'online':haStatus.configured?'offline':'unset';x.textContent=statusLabel(haStatus);}}
window.deckBridge.onHA(update);
function updateGitHub(s){githubStatus={configured:!!s.configured,online:!!s.online,login:s.login||''};for(const x of document.querySelectorAll('[data-ii-github-status]')){x.dataset.state=s.online?'online':s.configured?'offline':'unset';x.textContent=statusLabel(githubStatus);}}
function updateFusion(s){fusionStatus={configured:!!s.configured,online:!!s.online};for(const x of document.querySelectorAll('[data-ii-fusion-status]')){x.dataset.state=s.online?'online':s.configured?'offline':'unset';x.textContent=statusLabel(fusionStatus);}}
window.IISettings={
 update,updateFusion,fusionStatus:()=>({...fusionStatus}),async needsFusion(){const s=await window.deckBridge.fusionInfo();updateFusion(s);return !s.configured;},updateGitHub,githubStatus:()=>({...githubStatus}),async needsGitHub(){const s=await window.deckBridge.githubInfo();updateGitHub(s);return !s.configured;},haStatus:()=>({...haStatus}),statusLabel:()=>statusLabel(haStatus),
 async needsHA(){const s=await window.deckBridge.haInfo();update(s);return !s.configured;},
 open(page='general',after=null){
  if(active){active.show(page);return;}
  const dialog=element('dialog',null,'deckforge-input-dialog ii-settings-dialog');dialog.id='ii-settings-dialog';
  const header=element('header',null,'ii-action-title'),title=element('strong','설정'),close=button('×',()=>dialog.close());close.setAttribute('aria-label','닫기');header.append(title,close);
  const body=element('div',null,'ii-settings-body'),nav=element('nav'),panel=element('section',null,'ii-settings-panel');body.append(nav,panel);
  const footer=element('div',null,'inspector-save-bar');footer.append(button('닫기',()=>dialog.close()));dialog.append(header,body,footer);
  let saved=false,busy=false,revision=0;
  const finish=()=>{saved=true;dialog.close();};
  let fusionProgress=null;window.IISettings.fusionProgress=v=>{if(dialog.open&&fusionProgress?.isConnected){const a=v.artwork;fusionProgress.textContent=v.phase==='metadata'?'명령 '+v.descriptions.scanned+'개 · 설명 '+v.descriptions.collected+'개 수집':'원본 아이콘 '+a.done+' / '+a.total+' · 신규 '+a.saved+' · 기존 '+a.cached+' · 없음 '+a.missing+' · 실패 '+a.failed;}};
  async function show(id){
   if(busy)return;const rev=++revision;
   panel.replaceChildren(element('h3',names[id]||names.general));
   for(const x of nav.children)x.setAttribute('aria-current',String(x.dataset.page===id));
   if(id==='general'){panel.append(element('p','프로그램 공통 설정'),button('누름 판정 시간',()=>{dialog.close();document.getElementById('ii-press-settings').click();}));return;}
   if(id==='auth'){panel.append(element('p','인증정보는 기능별로 암호화 저장되며 버튼과 프로필에 포함하지 않습니다.'));
    const ha=button('Home Assistant 인증 설정',()=>show('ha')),badge=element('span');badge.dataset.iiHaStatus='';const gh=button('GitHub 인증 설정',()=>show('github')),ghBadge=element('span');ghBadge.dataset.iiGithubStatus='';panel.append(ha,badge,gh,ghBadge,button('Fusion 연결 설정',()=>show('fusion')));update(haStatus);updateGitHub(githubStatus);return;}
   if(id==='fusion'){
    const msg=element('p','Fusion 실행 및 애드인 연결을 확인하세요.','hint');msg.id='ii-fusion-message';
    const apply=s=>{updateFusion(s);msg.textContent=statusLabel(s)+(s.version?' · '+s.version:'');};
    const doWork=async fn=>{if(busy)return;busy=true;try{await fn();}catch(e){msg.textContent=String(e.message||e);}finally{busy=false;}};
    const install=button('애드인 설치',()=>void doWork(async()=>{const result=await window.deckBridge.fusionInstall();msg.textContent=result.message||result.status;}));
    const enable=button('연결 확인 및 사용',()=>void doWork(async()=>{const info=await window.deckBridge.fusionEnable();apply(info);try{const result=await window.deckBridge.fusionCollect(false);msg.textContent='연결 정상 · 명령 '+result.descriptions.scanned+'개';}catch(e){msg.textContent='연결 정상 · 데이터 수집 확인 필요: '+String(e.message||e);}if(info.online&&after)finish();}));enable.id='ii-fusion-enable';
    const progress=element('p','','hint');fusionProgress=progress;const collect=button('명령 설명 및 원본 아이콘 수집',()=>void doWork(async()=>{progress.textContent='수집 시작';const result=await window.deckBridge.fusionCollect(true);progress.textContent=(result.cancelled?'중단 · ':'완료 · ')+'명령 '+result.descriptions.scanned+'개 · 신규 아이콘 '+result.artwork.saved+' · 기존 '+result.artwork.cached+' · 없음 '+result.artwork.missing+' · 실패 '+result.artwork.failed;}));const cancel=button('수집 중단',()=>void window.deckBridge.fusionCancel());
    panel.append(element('p','Fusion의 기존 로컬 애드인을 사용합니다. 별도 토큰 입력은 없습니다.'),msg,install,button('연결 확인',()=>void doWork(async()=>apply(await window.deckBridge.fusionCheck()))),enable,collect,cancel,progress,button('Fusion 명령 관리자',()=>void window.deckBridge.fusionManager().catch(e=>msg.textContent=String(e.message||e))));
    try{const info=await window.deckBridge.fusionInfo();if(rev===revision&&dialog.open)apply(info);}catch(e){msg.textContent=String(e.message||e);}return;
   }
   if(id==='github'){
    const msg=element('p','연결 상태 확인 중','hint'),token=element('input');token.type='password';token.id='ii-github-token';token.autocomplete='off';token.placeholder='기존 토큰 유지 시 비워 두세요';
    const label=element('label','GitHub 액세스 토큰');label.append(token);
    const showInfo=s=>{updateGitHub(s);msg.textContent=statusLabel(s)+(s.login?' · '+s.login:'');};
    const save=button('연결 확인 및 저장',async()=>{if(busy)return;busy=true;save.disabled=true;try{const info=await window.deckBridge.githubSave({token:token.value});token.value='';showInfo(info);if(info.online&&after)finish();}catch(e){msg.textContent=String(e.message||e);}finally{busy=false;save.disabled=false;}});save.id='ii-github-save';
    const check=button('연결 확인',async()=>{if(busy)return;try{showInfo(await window.deckBridge.githubCheck());}catch(e){msg.textContent=String(e.message||e);}});
    panel.append(element('p','저장소와 Actions 읽기 권한이 있는 토큰을 사용합니다.'),label,msg,save,check);
    try{const info=await window.deckBridge.githubInfo();if(rev===revision&&dialog.open)showInfo(info);}catch(e){msg.textContent=String(e.message||e);}return;
   }
   if(id!=='ha'){panel.append(element('p','내장 기능 구현 후 연결 설정을 제공합니다.'));return;}
   const msg=element('p','연결 상태 확인 중','hint');msg.setAttribute('role','status');
   const url=element('input');url.type='url';url.id='ii-ha-url';url.placeholder='http://homeassistant.local:8123';
   const token=element('input');token.type='password';token.id='ii-ha-token';token.autocomplete='off';token.placeholder='기존 토큰 유지 시 비워 두세요';
   const field=(label,input)=>{const row=element('label',label);row.append(input);return row;};
   const save=button('연결 확인 및 저장',async()=>{if(busy)return;busy=true;save.disabled=true;try{const info=await window.deckBridge.haSave({url:url.value,token:token.value});update(info);token.value='';msg.textContent=statusLabel(info);if(info.online&&after)finish();}catch(e){msg.textContent=String(e.message||e);}finally{busy=false;save.disabled=false;}});save.id='ii-ha-save';
   const check=button('연결 확인',async()=>{if(busy)return;try{const info=await window.deckBridge.haRefresh();update(info);msg.textContent=statusLabel(info);}catch(e){msg.textContent=String(e.message||e);}});
   const legacy=button('기존 DeckForge 연결 가져오기',async()=>{if(busy||!confirm('기존 연결 정보를 복사하시겠습니까? DeckForge I은 변경하지 않습니다.'))return;busy=true;try{const info=await window.deckBridge.haImportLegacy();update(info);url.value=info.url;token.value='';msg.textContent=statusLabel(info);if(info.online&&after)finish();}catch(e){msg.textContent=String(e.message||e);}finally{busy=false;}});panel.append(field('서버 주소',url),field('장기 액세스 토큰',token),msg,save,check,legacy);
   try{const info=await window.deckBridge.haInfo();if(rev!==revision||!dialog.open)return;url.value=info.url;update(info);msg.textContent=statusLabel(info);}catch(e){msg.textContent=String(e.message||e);}
  }
  for(const [id,label] of Object.entries(names)){const b=button(label,()=>void show(id));b.dataset.page=id;nav.append(b);}
  active={show};dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  dialog.addEventListener('close',()=>{dialog.remove();active=null;window.IISettings.fusionProgress=null;if(saved&&after)after();},{once:true});document.body.append(dialog);dialog.showModal();void show(page);
 }
};
window.deckBridge.onFusionCollect(value=>window.IISettings.fusionProgress?.(value));
window.addEventListener('DOMContentLoaded',()=>{document.getElementById('ii-settings').onclick=()=>window.IISettings.open();void window.deckBridge.haInfo().then(update).catch(()=>{});void window.deckBridge.githubInfo().then(updateGitHub).catch(()=>{});});
})();
