'use strict';
(()=>{
const names={general:'일반',device:'장치',profiles:'프로필',ha:'Home Assistant',fusion:'Fusion',github:'GitHub',plugins:'플러그인 관리',update:'업데이트',about:'프로그램 정보'};
let active=null,haStatus={configured:false,online:false},githubStatus={configured:false,online:false},fusionStatus={configured:false,online:false};
function element(tag,txt,cls){const el=document.createElement(tag);if(txt)el.textContent=txt;if(cls)el.className=cls;return el;}
function button(label,fn){const b=element('button',label);b.type='button';b.onclick=fn;return b;}
function primary(button){button.classList.add('ii-button-primary');return button;}
function rowButtons(...buttons){const row=element('div',null,'ii-settings-button-row');row.append(...buttons);return row;}
function statusLabel(s){return s.online?'연결 정상':s.configured?'연결 오류 / 확인 중':'미설정';}
 function haLabel(s){return s.online?(s.live?'실시간 연결 (WebSocket)':'폴링 연결 (3초)'):statusLabel(s);}
function update(s){haStatus={configured:!!s.configured,online:!!s.online,live:!!s.live};for(const x of document.querySelectorAll('[data-ii-ha-status]')){x.dataset.state=haStatus.online?'online':haStatus.configured?'offline':'unset';x.textContent=haLabel(haStatus);}}
window.deckBridge.onHA(update);
function updateGitHub(s){githubStatus={configured:!!s.configured,online:!!s.online,login:s.login||''};for(const x of document.querySelectorAll('[data-ii-github-status]')){x.dataset.state=s.online?'online':s.configured?'offline':'unset';x.textContent=statusLabel(githubStatus);}}
function updateFusion(s){fusionStatus={configured:!!s.configured,online:!!s.online};for(const x of document.querySelectorAll('[data-ii-fusion-status]')){x.dataset.state=s.online?'online':s.configured?'offline':'unset';x.textContent=statusLabel(fusionStatus);}}
window.IISettings={
 update,updateFusion,fusionStatus:()=>({...fusionStatus}),async needsFusion(){const s=await window.deckBridge.fusionInfo();updateFusion(s);return !s.configured;},updateGitHub,githubStatus:()=>({...githubStatus}),async needsGitHub(){const s=await window.deckBridge.githubInfo();updateGitHub(s);return !s.configured;},haStatus:()=>({...haStatus}),statusLabel:()=>haLabel(haStatus),
 async needsHA(){const s=await window.deckBridge.haInfo();update(s);return !s.configured;},
 open(page='general',after=null){
  if(active){active.show(page);return;}
  const dialog=element('dialog',null,'deckforge-input-dialog ii-settings-dialog');dialog.id='ii-settings-dialog';
  const header=element('header',null,'ii-action-title'),title=element('strong','설정'),close=button('×',()=>{if(!busy)dialog.close();});close.setAttribute('aria-label','닫기');header.append(title,close);
  const body=element('div',null,'ii-settings-body'),nav=element('nav'),panel=element('section',null,'ii-settings-panel');body.append(nav,panel);
  const footer=element('div',null,'inspector-save-bar');footer.append(button('닫기',()=>{if(!busy)dialog.close();}));dialog.append(header,body,footer);
  let saved=false,busy=false,revision=0;
  const finish=()=>{saved=true;dialog.close();};
  let fusionProgress=null;window.IISettings.fusionProgress=v=>{if(dialog.open&&fusionProgress?.isConnected){const a=v.artwork;fusionProgress.textContent=v.phase==='metadata'?'명령 '+v.descriptions.scanned+'개 · 설명 '+v.descriptions.collected+'개 수집':'원본 아이콘 '+a.done+' / '+a.total+' · 신규 '+a.saved+' · 기존 '+a.cached+' · 없음 '+a.missing+' · 실패 '+a.failed;}};
  async function show(id){
   if(busy)return;const rev=++revision;
   if(!Object.hasOwn(names,id))id='general';title.textContent='설정 · '+names[id];panel.replaceChildren();panel.scrollTop=0;
   for(const x of nav.children)x.setAttribute('aria-current',String(x.dataset.page===id));
   if(id==='general'){
    const group=element('div',null,'ii-settings-group'),msg=element('p','','hint');group.append(element('h4','버튼 누름 판정'));
    const values=window.IISettingsPress.get(),inputs={};for(const [key,label] of [['doubleMs','두 번 누르기 (ms)'],['holdMs','길게 누르기 (ms)']]){const row=element('label',label),input=element('input');input.type='number';input.min='50';input.max='5000';input.step='1';input.required=true;input.id='ii-'+key;input.value=values[key];inputs[key]=input;row.append(input);group.append(row);}
    const save=button('적용',()=>{try{if(!Object.values(inputs).every(x=>x.reportValidity()))return;window.IISettingsPress.save({doubleMs:inputs.doubleMs.value,holdMs:inputs.holdMs.value});msg.textContent='누름 판정 설정 적용 완료';}catch(e){msg.textContent=String(e.message||e);}});save.id='ii-press-save';
    group.append(rowButtons(button('기본값',()=>{inputs.doubleMs.value=200;inputs.holdMs.value=600;msg.textContent='적용을 누르면 저장됩니다.';}),primary(save)),msg);panel.append(group);
    const editorGroup=element('div',null,'ii-settings-group'),editorMsg=element('p','','hint'),doubleClick=element('select');doubleClick.id='ii-editor-doubleclick';
    for(const [value,name] of [['properties','속성창 열기 (기본값)'],['execute','액션 실행'],['none','사용 안 함']])doubleClick.add(new Option(name,value));
    doubleClick.value=window.IIEditorDoubleClick.get();const doubleLabel=element('label','버튼 더블클릭 동작');doubleLabel.append(doubleClick);
    editorGroup.append(element('h4','편집기 조작'),doubleLabel,rowButtons(button('기본값',()=>{doubleClick.value='properties';editorMsg.textContent='적용을 누르면 저장됩니다.';}),primary(button('적용',()=>{try{window.IIEditorDoubleClick.save(doubleClick.value);editorMsg.textContent='전체 공통 설정 저장 완료';}catch(e){editorMsg.textContent=String(e.message||e);}}))),editorMsg);panel.append(editorGroup);
    const categoryGroup=element('div',null,'ii-settings-group'),categoryMsg=element('p','','hint');categoryGroup.append(element('h4','액션 카테고리'),rowButtons(button('기본 순서 복원',()=>{categoryMsg.textContent=window.IIActionCategories.reset()?'기본 순서로 복원했습니다.':'순서 저장 실패';})),categoryMsg);panel.append(categoryGroup);
    const startup=element('div',null,'ii-settings-group'),startupMsg=element('p','','hint');startup.append(element('h4','시작 설정'));
    const login=element('input'),auto=element('input');login.type=auto.type='checkbox';login.id='ii-startup-login';auto.id='ii-startup-auto-connect';
    const checkRow=(input,label)=>{const row=element('label',null,'ii-startup-check');row.append(input,document.createTextNode(label));return row;};
    const applyStartup=button('적용',async()=>{if(busy)return;busy=true;applyStartup.disabled=true;try{const requested={openAtLogin:login.checked,autoConnect:auto.checked};const info=await window.deckBridge.startupSave(requested);login.checked=info.openAtLogin;auto.checked=info.autoConnect;if(info.openAtLogin!==requested.openAtLogin||info.autoConnect!==requested.autoConnect)throw Error('시작 설정 저장 결과가 요청과 일치하지 않습니다.');startupMsg.textContent='시작 설정 저장 완료 (다음 실행부터 적용)';}catch(e){startupMsg.textContent=String(e.message||e);}finally{busy=false;applyStartup.disabled=false;}});
    login.disabled=auto.disabled=applyStartup.disabled=true;startup.append(checkRow(login,'Windows 시작 시 실행'),checkRow(auto,'프로그램 실행 시 기기 자동 연결'),rowButtons(primary(applyStartup)),startupMsg);panel.prepend(startup);
    try{const info=await window.deckBridge.startupInfo();if(rev!==revision||!dialog.open)return;login.checked=info.openAtLogin;auto.checked=info.autoConnect;login.disabled=!info.supported;auto.disabled=applyStartup.disabled=false;}catch(e){startupMsg.textContent=String(e.message||e);}return;
   }
   if(id==='device'){
    const group=element('div',null,'ii-settings-group'),msg=element('p','연결 확인 중','hint');msg.id='ii-settings-device-status';const brightness=element('input');brightness.type='number';brightness.min='20';brightness.max='100';brightness.step='1';brightness.placeholder='현재 값 미확인';const label=element('label','밝기 (%)');label.append(brightness);
    const connect=button('연결',()=>void operation(async()=>{const info=await window.deckBridge.deviceStatus();if(info.enabled)await window.deckBridge.deviceDisconnect();else await window.deckBridge.deviceConnect();await refresh();}));const apply=button('밝기 적용',()=>void operation(async()=>{if(!brightness.value||!brightness.reportValidity())return;await window.deckBridge.setBrightness(Number(brightness.value));await refresh();msg.textContent+=' · 밝기 전송 요청 완료';}));const sleep=button('화면 절전',()=>void operation(async()=>{await window.deckBridge.sleepDisplay();msg.textContent='절전 요청 완료';}));
    async function operation(fn){if(busy)return;busy=true;try{await fn();}catch(e){msg.textContent=String(e.message||e);}finally{busy=false;}}
    async function refresh(){const info=await window.deckBridge.deviceStatus();if(!group.isConnected)return;msg.textContent=info.connected?(info.paused?'D200X 연결됨 · 입력 일시정지':'D200X 연결됨'):info.enabled?'장치 연결 대기 중':'D200X 미연결';connect.textContent=info.enabled?'연결 해제':'연결';apply.disabled=sleep.disabled=!info.connected;brightness.value=Number.isInteger(info.brightness)?String(info.brightness):'';try{void window.deckBridge.labLog({event:'usb-sleep-trace',stage:'settings-refresh',connected:!!info.connected,enabled:!!info.enabled,paused:!!info.paused,inputSuspended:!!info.inputSuspended,status:msg.textContent,button:connect.textContent}).catch(()=>{});}catch{}}
    group.append(element('h4','USB 연결'),msg,rowButtons(button('상태 새로고침',()=>void operation(refresh)),connect),label,rowButtons(sleep,primary(apply)));panel.append(group);apply.disabled=sleep.disabled=true;
    const displayGroup=element('div',null,'ii-settings-group'),displayMsg=element('p','','hint'),idle=element('select'),detach=element('select');
    idle.id='ii-display-idle';detach.id='ii-display-detach';
    for(const [value,name] of [[0,'항상 켜기 (기본값)'],[60,'1분 후'],[300,'5분 후'],[600,'10분 후'],[1800,'30분 후'],[3600,'60분 후']])idle.add(new Option(name,value));
    for(const [value,name] of [[0,'사용 안 함'],[1,'즉시'],[30,'30초 후'],[60,'1분 후'],[300,'5분 후'],[600,'10분 후']])detach.add(new Option(name,value));
    const idleLabel=element('label','기기 연결 중 화면 절전'),detachLabel=element('label','연결 해제 및 종료 후 화면 끄기');idleLabel.append(idle);detachLabel.append(detach);
    const saveDisplay=primary(button('적용',async()=>{if(busy)return;busy=true;try{const p=await window.deckBridge.deviceDisplaySave({idleSeconds:Number(idle.value),detachSeconds:Number(detach.value)});idle.value=String(p.idleSeconds);detach.value=String(p.detachSeconds);displayMsg.textContent='절전 설정 저장 완료';}catch(e){displayMsg.textContent=String(e.message||e);}finally{busy=false;}}));
    displayGroup.append(element('h4','화면 및 절전'),idleLabel,detachLabel,element('p','기기 재연결 시 화면 켜기. 연결 해제 후 절전은 기기 자체 타이머를 사용합니다.','hint'),rowButtons(button('기본값',()=>{idle.value=detach.value='0';displayMsg.textContent='적용을 누르면 저장됩니다.';}),saveDisplay),displayMsg);panel.append(displayGroup);
    idle.disabled=detach.disabled=saveDisplay.disabled=true;
    try{const p=await window.deckBridge.deviceDisplayInfo();idle.value=String(p.idleSeconds);detach.value=String(p.detachSeconds);idle.disabled=detach.disabled=saveDisplay.disabled=false;}catch(e){displayMsg.textContent=String(e.message||e);}
    const probeGroup=element('div',null,'ii-settings-group'),probeMsg=element('p','','hint'),probeDelay=element('select');
    probeDelay.add(new Option('해제 직후 복원','0'));probeDelay.add(new Option('해제 50ms 후 복원','50'));probeDelay.value='50';
    const launchProbe=mode=>void operation(async()=>{try{const r=await window.deckBridge.lockProbeStart(Number(probeDelay.value),mode);probeMsg.textContent='잠금 명령 전송 · '+r.timeoutMs/1000+'초 안전 자동 복원 · '+(mode==='input'?'수신된 버튼/노브 입력으로 조기 복원': '버튼/노브 입력 관찰만');}catch(e){probeMsg.textContent=String(e.message||e);}});
    const startProbe=button('잠금 진단 (15초)',()=>launchProbe('timed')),observeProbe=button('입력 관찰 (60초)',()=>launchProbe('observe')),inputProbe=button('입력 복귀 (60초)',()=>launchProbe('input'));
    const unlockProbe=button('지금 잠금 해제',()=>void operation(async()=>{try{await window.deckBridge.lockProbeUnlock();probeMsg.textContent='잠금 해제 및 화면 복원 요청';}catch(e){probeMsg.textContent=String(e.message||e);}}));
    probeGroup.append(element('h4','화면 잠금 진단 (임시)'),element('p','기존 절전과 별도 시험입니다. 관찰 모드는 입력을 기록만 하고, 입력 복귀 모드는 제어용 HID 입력을 받으면 해제합니다. 60초는 안전 복원 시간입니다. 기기 자체 키보드 입력은 별도이며 차단을 보장하지 않습니다. 종료 또는 USB 분리 후에는 재연결하여 복원하세요.','hint'),probeDelay,rowButtons(startProbe,unlockProbe),rowButtons(observeProbe,inputProbe),probeMsg);panel.append(probeGroup);
    await operation(refresh);return;
   }
   if(id==='profiles'){
    const group=element('div',null,'ii-settings-group'),select=element('select'),msg=element('p','','hint');select.id='ii-settings-profile-list';for(const p of state.profileNames)select.add(new Option(p.name,p.id));select.value=state.profileId;
    const apply=button('선택 프로필로 전환',()=>{if(inspectorSession?.dirty){msg.textContent='먼저 버튼 속성 변경을 저장하거나 취소하세요.';return;}if(DeckCore.switchProfile(state,select.value)){controlGesture='down';persist();render();msg.textContent='프로필 전환 완료';}});
    group.append(element('h4','현재 프로필'),select,rowButtons(primary(apply)),msg);panel.append(group);return;
   }
   if(id==='plugins'){
    const group=element('div',null,'ii-settings-group'),list=element('div'),msg=element('p','목록 확인 중','hint');
    list.id='ii-external-plugin-list';msg.id='ii-external-plugin-message';msg.setAttribute('role','status');
    const backups=element('div',null,'ii-settings-group'),backupList=element('div');backupList.id='ii-external-backup-list';backups.append(element('h4','플러그인 백업 및 복원'),element('p','원본 패키지 보존 · ZIP은 다른 PC에서도 플러그인 설치로 복원 · 실행 승인 필요 · 덮어쓰기 없음','hint'),backupList);
    const refresh=button('새로고침',()=>void operation(async()=>{})),importFolder=button('폴더 가져오기',()=>void operation(async()=>{const result=await window.deckBridge.externalImport();return result?'원본 복사 완료 · 실행 승인 필요':'취소됨';}));
    const installPackage=button('플러그인 설치',()=>void operation(async()=>{const result=await window.deckBridge.externalInstallPackage();return result?'원본 설치 완료 · 실행 승인 필요':'취소됨';}));
    installPackage.id='ii-external-install-package';installPackage.title='원본 Ulanzi ZIP / Stream Deck .streamDeckPlugin 또는 ZIP 선택';
    importFolder.id='ii-external-import';
    function draw(value){
     if(rev!==revision||!dialog.open)return;
     list.replaceChildren();
     if(!value.plugins.length)list.append(element('p','설치된 외부 플러그인이 없습니다.','hint'));
     for(const p of value.plugins){
      const row=element('div',null,'ii-settings-group');row.dataset.pluginUuid=p.uuid;
      row.append(element('h4',p.name),element('p',[p.format==='elgato'?'Stream Deck':'Ulanzi',p.version,p.author,p.runtime].filter(Boolean).join(' · '),'hint'));
      const keys=p.actions.filter(a=>a.controllers.includes('Keypad')).length,knobs=p.actions.filter(a=>a.controllers.includes('Encoder')).length;
      const stateLabel=!p.supported?'실행 환경 미지원':p.trusted?(p.running?'실행 중':'승인됨'):'승인 필요';
      row.append(element('p',stateLabel+' · 버튼 '+keys+'개 · 노브 '+knobs+'개'+(p.assignmentReady===false?' · 액션 실행 연동 예정':''),'hint'));
      const trust=button(p.trusted?'승인 해제':'실행 승인',()=>void operation(async()=>{const result=await window.deckBridge.externalTrust(p.uuid,!p.trusted);return result?'실행 승인 완료':p.trusted?'실행 승인 해제':'승인 취소';}));
      trust.dataset.pluginOp='trust';trust.disabled=!p.supported&&!p.trusted;
      const remove=button('삭제',()=>void operation(async()=>{const result=await window.deckBridge.externalRemove(p.uuid);return result?'삭제 완료 · 복구용 백업 보존':'취소됨';}));remove.dataset.pluginOp='remove';
      const backup=button('백업',()=>void operation(async()=>{await window.deckBridge.externalBackup(p.uuid);return '원본 백업 완료';}));backup.dataset.pluginOp='backup';
      row.append(rowButtons(trust,backup,remove));list.append(row);
     }
     for(const e of value.errors)list.append(element('p',e.folder+' · '+e.message,'hint'));
    }
    function drawBackups(value,installed){
     if(rev!==revision||!dialog.open)return;
     backupList.replaceChildren();
     if(!value.backups.length)backupList.append(element('p','보존된 백업이 없습니다.','hint'));
     for(const b of value.backups){
      const row=element('div',null,'ii-settings-group');row.dataset.backupId=b.id;row.append(element('h4',b.name),element('p',[b.format==='elgato'?'Stream Deck':'Ulanzi',b.version,b.author,new Date(b.createdAt).toLocaleString('ko-KR')].filter(Boolean).join(' · '),'hint'));
      const restore=button('복원',()=>void operation(async()=>{await window.deckBridge.externalRestore(b.id);return '복원 완료 · 실행 승인 필요';}));restore.dataset.pluginOp='restore';restore.disabled=installed.some(p=>p.uuid.toLowerCase()===b.uuid.toLowerCase());if(restore.disabled)restore.title='이미 설치된 플러그인';const exportZip=button('ZIP 내보내기',()=>void operation(async()=>{const result=await window.deckBridge.externalExportBackup(b.id);return result?'ZIP 백업 완료 · '+result.count+'개 파일':'취소됨';}));exportZip.dataset.pluginOp='export';row.append(rowButtons(restore,exportZip));backupList.append(row);
     }
     for(const e of value.errors)backupList.append(element('p',e.id+' · '+e.message,'hint'));
    }
    async function operation(fn){
     if(busy)return;busy=true;installPackage.disabled=importFolder.disabled=refresh.disabled=true;list.querySelectorAll('button').forEach(b=>b.disabled=true);backupList.querySelectorAll('button').forEach(b=>b.disabled=true);
     let error=null,message='';
     try{message=await fn()||'';}catch(e){error=String(e.message||e);}
     try{const value=await window.IIExternalCatalog.refresh();draw(value);drawBackups(await window.deckBridge.externalBackups(),value.plugins);}catch(e){error=error||String(e.message||e);}
     if(rev===revision&&dialog.open)msg.textContent=error||message||'목록 갱신 완료';
     busy=false;installPackage.disabled=importFolder.disabled=refresh.disabled=false;
    }
    group.append(element('h4','외부 플러그인'),rowButtons(primary(installPackage),importFolder,refresh),msg,list);panel.append(group,backups);
    await operation(async()=>{});return;
   }
   if(id==='update'){
    const group=element('div',null,'ii-settings-group'),current=element('p','현재 버전 확인 중'),latest=element('p','최신 버전 확인 중'),msg=element('p','','hint'),progress=element('progress');progress.max=100;progress.value=0;progress.hidden=true;current.id='ii-update-current';latest.id='ii-update-latest';
    let running=false;const check=button('업데이트 확인',()=>void refresh()),install=button('다운로드 및 설치',async()=>{if(running)return;running=true;install.disabled=check.disabled=true;progress.hidden=false;progress.value=0;try{const result=await window.deckBridge.updateInstall();msg.textContent=result==='deferred'?'다운로드 완료 · 설치 보류':result==='blocked'?'저장하지 않은 변경 또는 실행 중인 동작이 있습니다. 저장 후 다시 설치하세요.':result==='current'?'':result==='unavailable'?'업데이트 확인 실패':'설치 실행 요청';}catch(e){msg.textContent=String(e.message||e);}finally{running=false;check.disabled=false;install.disabled=false;}});
    install.id='ii-update-install';install.disabled=true;check.id='ii-update-check';
    const unsubscribe=window.deckBridge.onUpdateProgress(n=>{if(progress.isConnected){progress.value=n;msg.textContent='다운로드 '+n+'%';}});dialog.addEventListener('close',()=>unsubscribe?.(),{once:true});
    async function refresh(){if(running)return;running=true;check.disabled=install.disabled=true;msg.textContent='';latest.textContent='최신 버전 확인 중';try{const info=await window.deckBridge.updateStatus();current.textContent='현재 버전 '+info.currentVersion+' · Beta';latest.textContent='최신 버전 '+(info.latestVersion?info.latestVersion+' · Beta':'확인 불가');msg.textContent=info.state==='unavailable'?'업데이트 확인 실패 또는 게시된 설치본 없음':'';install.disabled=info.state!=='available';}catch(e){msg.textContent=String(e.message||e);}finally{running=false;check.disabled=false;}}
    group.append(current,latest,msg,progress,rowButtons(button('다운로드 폴더 열기',()=>void window.deckBridge.updateFolder().catch(e=>msg.textContent=String(e.message||e))),check,primary(install)));panel.append(group);void refresh();return;
   }
   if(id==='about'){
    const group=element('div',null,'ii-settings-group'),version=element('p','버전 확인 중');version.id='ii-settings-version';const data=element('p','','hint'),msg=element('p','','hint');
    const run=async fn=>{try{await fn();}catch(e){msg.textContent=String(e.message||e);}};
    group.append(element('h4','프로그램'),version,data,rowButtons(button('사용자 데이터 폴더 열기',()=>void run(()=>window.deckBridge.settingsOpenLocation('data'))),button('II 빌드 내역 보기',()=>void run(()=>window.deckBridge.settingsOpenLocation('builds'))),button('진단 로그 저장',()=>void run(async()=>{msg.textContent=await window.deckBridge.labExport()?'로그 저장 완료':'취소됨';}))),msg);panel.append(group);try{const info=await window.deckBridge.settingsAbout();if(rev===revision&&dialog.open){version.textContent='현재 버전 '+info.version+' · Beta';data.textContent=info.dataPath;}}catch(e){msg.textContent=String(e.message||e);}return;
   }
   if(id==='fusion'){
    const msg=element('p','연결 확인 중','hint');msg.id='ii-fusion-message';
    const apply=s=>{updateFusion(s);msg.textContent=s.setupMessage||((s.online&&!s.configured?'애드인 연결 가능':statusLabel(s))+(s.version?' · Fusion '+s.version:'')+(!s.online&&s.connectionError?' · '+s.connectionError:''));enable.textContent=s.configured?'다시 연결':'초기 연결';collect.disabled=!s.configured||!s.online;includeOriginal.disabled=collect.disabled;};
    const doWork=async fn=>{if(busy)return;busy=true;try{await fn();}catch(e){msg.textContent=String(e.message||e);}finally{busy=false;}};
    const enable=button('초기 연결',()=>void doWork(async()=>{enable.disabled=true;msg.textContent='Fusion 초기 연결 중…';try{const info=await window.deckBridge.fusionEnable();apply(info);if(info.online&&info.configured&&after)finish();}finally{enable.disabled=false;}}));enable.id='ii-fusion-enable';
    const progress=element('p','','hint');fusionProgress=progress;const includeOriginal=element('input');includeOriginal.type='checkbox';includeOriginal.id='ii-fusion-include-original';includeOriginal.checked=false;const includeRow=element('label',null,'ii-startup-check');includeRow.append(includeOriginal,document.createTextNode('원본 아이콘도 수집 (선택)'));const collect=button('명령 데이터 수집',()=>void doWork(async()=>{progress.textContent='수집 시작';cancel.disabled=false;collect.disabled=includeOriginal.disabled=true;const withIcons=includeOriginal.checked;let result;try{result=await window.deckBridge.fusionCollect(withIcons);}finally{cancel.disabled=true;collect.disabled=includeOriginal.disabled=false;}progress.textContent=(result.cancelled?'중단 · ':'완료 · ')+'명령 '+result.descriptions.scanned+'개 · 설명 '+result.descriptions.collected+'개'+(withIcons?' · 신규 아이콘 '+result.artwork.saved+' · 기존 '+result.artwork.cached+' · 없음 '+result.artwork.missing+' · 실패 '+result.artwork.failed:' · 원본 수집 생략')+(result.pack?' · 원본팩 '+result.pack.count+'개 등록':'')+(result.packError?' · '+result.packError:'');await refreshImportedIconPacks();await showArt();}));const cancel=button('수집 중단',()=>void window.deckBridge.fusionCancel());cancel.disabled=true;
    const connection=element('div',null,'ii-settings-group'),collection=element('div',null,'ii-settings-group');connection.append(element('h4','애드인 연결'),msg,rowButtons(primary(enable)));collection.append(element('h4','명령 데이터 수집'),element('p','내장 기본 아이콘은 수집 없이 사용할 수 있습니다.','hint'),includeRow,rowButtons(cancel,collect),progress);panel.append(connection,collection);
    const art=element('div',null,'ii-settings-group'),artMsg=element('p','','hint');const basicMode=button('기본 아이콘',()=>void doWork(async()=>{await window.deckBridge.fusionArtworkMode('basic');await showArt();})),originalMode=button('원본 아이콘',()=>void doWork(async()=>{await window.deckBridge.fusionArtworkMode('original');await showArt();}));basicMode.setAttribute('aria-pressed','false');originalMode.setAttribute('aria-pressed','false');originalMode.disabled=true;const showArt=async()=>{const info=await window.deckBridge.fusionArtworkInfo();artMsg.textContent='내장 기본 '+info.bundledCount+'개 · 추가 기본팩 '+info.basicCount+'개 · 수집 원본 '+info.count+'개';basicMode.setAttribute('aria-pressed',String(info.effective!=='original'));originalMode.setAttribute('aria-pressed',String(info.effective==='original'));originalMode.disabled=!info.count;};art.append(element('h4','Fusion 아이콘'),artMsg,rowButtons(button('수집된 원본팩 생성',()=>void doWork(async()=>{const result=await window.deckBridge.fusionBuildPack();await refreshImportedIconPacks();await showArt();})),basicMode,originalMode),rowButtons(button('원본 아이콘팩 내보내기',()=>void doWork(async()=>{try{const result=await window.deckBridge.fusionExportPack();if(result){await refreshImportedIconPacks();await showArt();artMsg.textContent+=' · '+result.count+'개 저장 완료';}}catch(e){artMsg.textContent=String(e.message||e).replace(/^Error invoking remote method .*?: Error: /,'');}}))));panel.append(art);void showArt().catch(e=>artMsg.textContent=String(e.message||e));
    collect.disabled=includeOriginal.disabled=true;const refreshConnection=async()=>{if(busy||rev!==revision||!dialog.open)return;try{const info=await window.deckBridge.fusionCheck();if(!busy&&rev===revision&&dialog.open)apply(info);}catch(e){if(rev===revision)msg.textContent=String(e.message||e).replace(/^Error invoking remote method .*?: Error: /,'');}};await refreshConnection();const timer=setInterval(()=>{if(rev!==revision||!dialog.open){clearInterval(timer);return;}void refreshConnection();},5000);dialog.addEventListener('close',()=>clearInterval(timer),{once:true});return;
   }
   if(id==='github'){
    const msg=element('p','연결 상태 확인 중','hint'),token=element('input');token.type='password';token.id='ii-github-token';token.autocomplete='off';token.placeholder='기존 토큰 유지 시 비워 두세요';
    const label=element('label','GitHub 액세스 토큰');label.append(token);
    const showInfo=s=>{updateGitHub(s);msg.textContent=statusLabel(s)+(s.login?' · '+s.login:'');};
    const save=button('연결 확인 및 저장',async()=>{if(busy)return;busy=true;save.disabled=true;try{const info=await window.deckBridge.githubSave({token:token.value});token.value='';showInfo(info);if(info.online&&after)finish();}catch(e){msg.textContent=String(e.message||e);}finally{busy=false;save.disabled=false;}});save.id='ii-github-save';
    const check=button('연결 확인',async()=>{if(busy)return;try{showInfo(await window.deckBridge.githubCheck());}catch(e){msg.textContent=String(e.message||e);}});
    token.title='저장소와 Actions 읽기 권한 필요';panel.append(label,msg,rowButtons(check,primary(save)));
    try{const info=await window.deckBridge.githubInfo();if(rev===revision&&dialog.open)showInfo(info);}catch(e){msg.textContent=String(e.message||e);}return;
   }
   if(id!=='ha')return;
   const msg=element('p','연결 상태 확인 중','hint');msg.setAttribute('role','status');msg.dataset.iiHaStatus='';
   const url=element('input');url.type='url';url.id='ii-ha-url';url.placeholder='http://homeassistant.local:8123';
   const token=element('input');token.type='password';token.id='ii-ha-token';token.autocomplete='off';token.placeholder='기존 토큰 유지 시 비워 두세요';
   const field=(label,input)=>{const row=element('label',label);row.append(input);return row;};
   const save=button('연결 확인 및 저장',async()=>{if(busy)return;busy=true;save.disabled=true;try{const info=await window.deckBridge.haSave({url:url.value,token:token.value});update(info);token.value='';msg.textContent=haLabel(info);if(info.online&&after)finish();}catch(e){msg.textContent=String(e.message||e);}finally{busy=false;save.disabled=false;}});save.id='ii-ha-save';
   const check=button('연결 확인',async()=>{if(busy)return;try{const info=await window.deckBridge.haRefresh();update(info);msg.textContent=haLabel(info);}catch(e){msg.textContent=String(e.message||e);}});
   const legacy=button('기존 연결 가져오기',async()=>{if(busy||!confirm('기존 연결 정보를 복사하시겠습니까? DeckForge I은 변경하지 않습니다.'))return;busy=true;try{const info=await window.deckBridge.haImportLegacy();update(info);url.value=info.url;token.value='';msg.textContent=haLabel(info);if(info.online&&after)finish();}catch(e){msg.textContent=String(e.message||e);}finally{busy=false;}});panel.append(field('서버 주소',url),field('장기 액세스 토큰',token),msg,rowButtons(legacy,check,primary(save)));
   try{const info=await window.deckBridge.haInfo();if(rev!==revision||!dialog.open)return;url.value=info.url;update(info);msg.textContent=haLabel(info);}catch(e){msg.textContent=String(e.message||e);}
  }
  for(const [id,label] of Object.entries(names)){if(id==='ha'||id==='update')nav.append(element('hr'));const b=button(label,()=>void show(id));b.dataset.page=id;nav.append(b);}
  active={show};dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  dialog.addEventListener('close',()=>{dialog.remove();active=null;window.IISettings.fusionProgress=null;if(saved&&after)after();},{once:true});document.body.append(dialog);dialog.showModal();void show(page);
 }
};
window.deckBridge.onFusionCollect(value=>window.IISettings.fusionProgress?.(value));
window.addEventListener('DOMContentLoaded',()=>{const gear=document.getElementById('settings-trigger');gear.onclick=()=>window.IISettings.open();gear.title='설정';gear.setAttribute('aria-label','설정');gear.removeAttribute('aria-expanded');gear.removeAttribute('aria-controls');void window.deckBridge.haInfo().then(update).catch(()=>{});void window.deckBridge.githubInfo().then(updateGitHub).catch(()=>{});});
})();
