'use strict';
const {execFile}=require('node:child_process');
const {validateDisplayPolicy}=require('./device-policy-ii.cjs');
const {installSleepTrace}=require('./sleep-trace-ii.cjs');
const {EventEmitter}=require('node:events');
const {buildPage,buildKeyUpdate}=require('./page-ii.cjs');
const {WIDE_GIF_LIMIT}=require('./gif-budget-ii.js');
// Independent of the user's normal idle/detach policy: a host-loss safety timeout.
const CONNECTED_SLEEP_SECONDS=300,CONNECTED_SLEEP_RENEW_MS=60_000;
// Exempt only the known non-USB color helper.
function isConflictingApp(n){
 return typeof n==='string'&&!/^DeckForgeColor\.exe$/i.test(n)&&/^(?:(?:ulanzi|deckforge)(?![ _-]*ii(?:[ _.-]|$))|D200X Animation Test)/i.test(n);
}
function conflictingApps(){
 if(process.platform!=='win32')return Promise.resolve([]);
 return new Promise((resolve,reject)=>execFile('tasklist.exe',['/FO','CSV','/NH'],{windowsHide:true,timeout:5000,maxBuffer:2*1024*1024},(err,out)=>{
  if(err)return reject(err);
  resolve(out.split(/\r?\n/).map(s=>/^"([^"]+)"/.exec(s)?.[1]).filter(isConflictingApp));
 }));
}
function createDeviceHost({send,log,check=conflictingApps,displayPolicy={idleSeconds:0,detachSeconds:0},lockRecovery=null,renewTimers={setTimeout,clearTimeout}}){
 let policy=validateDisplayPolicy(displayPolicy),idleTimer=null,renewTimer=null,trace=null;
 let probe=null,recoveryPending=false,probeActionUntil=0;
 const probeHeld=new Set();
 const needsUnlock=()=>recoveryPending||!!lockRecovery?.pending();
 function markUnlock(value){if(value){lockRecovery?.set(true);recoveryPending=true;}else{try{lockRecovery?.set(false);recoveryPending=false;}catch(e){recoveryPending=true;log('usb-lock-recovery-error',{message:String(e.message||e)});}}}
 function clearProbe(reason){const p=probe;if(!p)return;probe=null;clearTimeout(p.timer);clearTimeout(p.restoreTimer);p.t.wakeDisplay=p.wake;probeActionUntil=Date.now()+10000;trace?.('lock-probe-ended',{reason,delayMs:p.delayMs,mode:p.mode,elapsedMs:Date.now()-p.startedAt});}
 function restoreProbe(p,reason){
  if(probe!==p||p.restoring)return false;
  if(transport!==p.t||p.t.closed||!p.t.deck.connected||p.session!==p.t.session){clearProbe('stale-session');return false;}
  p.restoring=true;clearTimeout(p.timer);const t=p.t;
  try{trace?.('lock-probe-unlock-request',{reason,delayMs:p.delayMs,mode:p.mode,elapsedMs:Date.now()-p.startedAt});t.deck.sendFrame(0,0x10,Buffer.alloc(0));trace?.('lock-probe-unlock-return',{reason,delayMs:p.delayMs});markUnlock(false);}
  catch(e){clearProbe('unlock-error');log('usb-lock-probe-error',{message:String(e.message||e)});send('error-message','잠금 해제 실패 · USB 재연결 또는 프로그램 재실행 필요');if(t.deck.connected)t.deck.disconnect('잠금 해제 실패');return false;}
  const finish=()=>{
   if(probe!==p||transport!==t||t.closed||!t.deck.connected||p.session!==t.session)return;
   trace?.('lock-probe-restore-request',{reason,delayMs:p.delayMs});clearProbe(reason);
   t.sleeping=false;t.directBase=null;t.incrementalBase=null;t.incrementalCount=0;t.lastWriteAt=t.now();
   try{t.deck._scheduleClock?.();if(t.currentImages)t.schedule(t.currentImages,t.wideMode,false,t.currentPageToken);armIdle(t);}catch(e){log('usb-lock-probe-error',{message:String(e.message||e)});send('error-message','잠금 해제 후 화면 복원 요청 실패');}
  };
  if(p.delayMs)p.restoreTimer=setTimeout(finish,p.delayMs);else finish();return true;
 }
 function startProbe(delayMs,mode='timed'){
  if(![0,50].includes(delayMs)||!['timed','observe','input'].includes(mode))throw Error('잠금 진단 설정 오류');
  const timeoutMs=mode==='timed'?15000:60000;
  const t=requireDevice();if(probe||t.sleeping||t.inputSuspended||t.inFlight||t.pending||!t.currentImages||t.forwardedDown.size||probeHeld.size)throw Error('화면 동기화 완료 및 모든 키 해제 후 다시 시험하세요.');
  // Persist a recovery marker before the only experimental write; no change to user settings.
  markUnlock(true);clearIdle();clearRenew();const p={t,session:t.session,wake:t.wakeDisplay,delayMs,mode,timeoutMs,startedAt:Date.now(),restoring:false,timer:null,restoreTimer:null};probe=p;
  // Keep all physical input gated and record presses without normal wake/SLEEP(0).
  t.wakeDisplay=function(){trace?.('lock-probe-wake-suppressed');return true;};
  t.sleeping=true;t.suspendInput();t.directBase=null;t.incrementalBase=null;t.incrementalCount=0;
  try{t.deck._stopClock?.();trace?.('lock-probe-start',{delayMs,timeoutMs,mode});t.deck.sendFrame(0,0x0f,Buffer.alloc(0));trace?.('lock-probe-lock-return',{delayMs,mode});p.timer=setTimeout(()=>restoreProbe(p,'timeout'),timeoutMs);return {timeoutMs,delayMs};}
  catch(e){if(probe===p&&t.deck.connected)restoreProbe(p,'lock-error');else clearProbe('lock-error');throw e;}
 }
 function clearIdle(){clearTimeout(idleTimer);idleTimer=null;}
 function clearRenew(){if(renewTimer!==null)renewTimers.clearTimeout(renewTimer);renewTimer=null;}
 const canRenew=t=>transport===t&&!probe&&t.deck.connected&&!t.sleeping&&!t.closed;
 function scheduleRenew(t,delay=CONNECTED_SLEEP_RENEW_MS){
  const timer=renewTimers.setTimeout(()=>{
   if(renewTimer!==timer)return;renewTimer=null;
   if(!canRenew(t))return;
   if(t.inFlight){scheduleRenew(t,1000);return;}
   ensureConnectedSleep(t);
  },delay);renewTimer=timer;
 }
 function ensureConnectedSleep(t){
  if(!canRenew(t)||renewTimer!==null)return;
  try{t.deck.setSleepTime(CONNECTED_SLEEP_SECONDS);}catch(e){log('usb-host-loss-sleep-error',{message:String(e.message||e)});}
  if(canRenew(t))scheduleRenew(t);
 }
 function sleepNow(t){clearRenew();try{return t.sleepDisplay();}finally{if(!t.sleeping)ensureConnectedSleep(t);}}
 function armIdle(t){
  clearIdle();ensureConnectedSleep(t);if(transport!==t||probe||!t.deck.connected||t.sleeping||!policy.idleSeconds)return;
  idleTimer=setTimeout(()=>{idleTimer=null;if(transport!==t||!t.deck.connected)return;try{trace?.('idle-fired',{idleSeconds:policy.idleSeconds});sleepNow(t);}catch(e){log('usb-sleep-error',{message:String(e.message||e)});}},policy.idleSeconds*1000);
 }
 function applyConnectedPolicy(t){
  if(!t.deck.connected)return;
  clearRenew();if(t.sleeping)t.wakeDisplay();
  armIdle(t);
 }
 function setDisplayPolicy(v){
  if(probe)throw Error('잠금 진단을 먼저 종료하세요.');
  const next=validateDisplayPolicy(v);policy=next;
  trace?.('display-policy',{...next});
  clearIdle();if(transport?.deck.connected)applyConnectedPolicy(transport);return {...policy};
 }
 let transport=null,monitor=null,generation=0,checking=false,paused=false,attaching=false;
 const status=()=>transport?{...transport.deck.status(),enabled:true,paused,inputSuspended:transport.inputSuspended,brightness:transport.brightness}:{connected:false,message:attaching?'연결 준비 중':'연결 버튼을 누르세요.',enabled:attaching,paused:false};
 function detach(message='연결 해제'){
  ++generation;attaching=false;paused=false;clearInterval(monitor);monitor=null;clearIdle();clearRenew();
  const old=transport,oldTrace=trace;probeHeld.clear();
  if(probe){oldTrace?.('lock-probe-detach',{reason:message==='연결 해제'?'normal':'conflict',detachSeconds:policy.detachSeconds});clearProbe('detach');}
  transport=null;trace=null;
  oldTrace?.('detach-before',{detachSeconds:policy.detachSeconds,normal:message==='연결 해제'});
  // Only a requested normal stop may set firmware sleep before releasing HID.
  if(old?.deck.connected&&message==='연결 해제'){
   try{old.deck.setSleepTime(policy.detachSeconds);log('usb-detach-sleep',{seconds:policy.detachSeconds});}catch(e){log('usb-detach-sleep-error',{message:String(e.message||e)});}
  }
  old?.stop();oldTrace?.('detach-after');log('usb-detach',{message});send('status',{connected:false,message,enabled:false});
 }
 async function attach(fakeDeck=null){
  if(transport||attaching)return status();
  const mine=++generation;attaching=true;paused=false;send('status',status());
  try{if(!fakeDeck){const conflicts=await check();if(mine!==generation)return status();if(conflicts.length)throw Error('먼저 기존 DeckForge 및 Ulanzi Studio를 종료하세요: '+conflicts.join(', '));}}catch(e){if(mine===generation)detach(String(e.message||e));throw e;}
  if(mine!==generation)return status();attaching=false;
  const {D200XTransport}=require('./editor/transport.cjs');
  const deck=fakeDeck||new (require('./lib/deck.js').Deck)();
  if(!fakeDeck){deck._wideMode='blank';deck._clockMs=0;const open=deck.connectAsync.bind(deck);deck.connectAsync=async()=>{const conflicts=await check();if(mine!==generation)return false;if(conflicts.length)throw Error('다른 편집기가 실행 중입니다: '+conflicts.join(', '));return open();};}
  const t=new D200XTransport({deck,directImages:true,guardWakeInput:true,buildPage,buildKeyUpdate});transport=t;
  if(!fakeDeck)trace=installSleepTrace(t,log,mine);
  for(const event of ['status','key','synced','error-message'])t.on(event,value=>{if(transport!==t||paused&&event==='key')return;
   if(event==='key'&&(probe||probeHeld.has(value.index))){trace?.('lock-probe-forward-blocked',{index:value.index,state:value.state,keyKind:value.kind,held:probeHeld.has(value.index)});return;}
   log('usb-'+event,typeof value==='object'?value:{message:value});send(event,event==='status'?{...value,enabled:true,paused,inputSuspended:t.inputSuspended}:value);});
  t.on('input-suspended',()=>{if(transport===t)send('status',status());});
  let wasOnline=false;
  // Listen after transport's own input handler so a wake-only press also resets idle.
  deck.on('key',event=>{
   if(transport!==t)return;
   // Runs AFTER the existing transport gate, so the wake event can never execute an action.
   const p=probe;
   if(p?.t===t){
    const knob=event.knob===true&&event.index>=17&&event.index<=19;
    const down=event.state===1,release=event.state===0,rotation=knob&&[2,3,4,5].includes(event.state);
    if(down||knob&&[4,5].includes(event.state))probeHeld.add(event.index);
    if(release)probeHeld.delete(event.index);
    trace?.('lock-probe-input',{mode:p.mode,elapsedMs:Date.now()-p.startedAt,keyKind:event.kind,index:event.index,state:event.state,gesture:event.gesture,pressed:event.pressed,restoring:p.restoring,held:probeHeld.has(event.index),transportSuppressed:t.suppressedKeys.has(String(event.kind)+':'+String(event.index))});
    if(p.mode==='input'&&!p.restoring&&(down||rotation))restoreProbe(p,'physical-input');
   }else if(event.state===0&&probeHeld.delete(event.index))trace?.('lock-probe-held-release',{index:event.index,state:event.state});
   armIdle(t);
  });
  t.on('status',value=>{
   if(transport!==t)return;
   if(!value.connected){wasOnline=false;clearIdle();clearRenew();probeHeld.clear();if(probe?.t===t)clearProbe('usb-disconnect');return;}
   if(!wasOnline){wasOnline=true;try{
    if(needsUnlock()){trace?.('lock-probe-reconnect-unlock');deck.sendFrame(0,0x10,Buffer.alloc(0));trace?.('lock-probe-reconnect-unlock-return');markUnlock(false);}
    deck.setSleepTime(0);ensureConnectedSleep(t);queueMicrotask(()=>armIdle(t));
   }catch(e){log('usb-sleep-policy-error',{message:String(e.message||e)});}}
  });
  t.on('diagnostic',value=>log('usb-diagnostic',value));
  let conflictCheckFailures=0;
  if(!fakeDeck)monitor=setInterval(async()=>{if(checking||transport!==t)return;checking=true;try{const conflicts=await check();if(transport!==t)return;conflictCheckFailures=0;if(conflicts.length){log('usb-conflict',{processes:conflicts});detach('다른 편집기 실행 감지 · USB 연결 해제: '+conflicts.join(', '));}}catch(e){if(transport===t){conflictCheckFailures++;log('usb-conflict-check-error',{message:String(e.message||e),consecutiveFailures:conflictCheckFailures});if(conflictCheckFailures>=3)detach('다른 편집기 실행 여부 연속 확인 실패 · USB 연결 해제');}}finally{checking=false;}},15000);
  try{await t.start();}catch(e){if(transport===t)detach(String(e.message||e));throw e;}return status();
 }
 function sync(images,mode,live,token){
  if(!transport)return false;
  if(!Array.isArray(images)||images.length!==14||!['blank','clock','stats'].includes(mode)||typeof token!=='string'||!token)throw Error('잘못된 화면 전송 요청');
  const seen=new Set();const values=images.map(({index,png,format='png'})=>{
   if(!Number.isInteger(index)||index<0||index>13||seen.has(index)||typeof png!=='string')throw Error('잘못된 이미지 슬롯');
   seen.add(index);const bytes=Buffer.from(png,'base64');
   const valid=format==='png'?bytes.length>=24&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&bytes.readUInt32BE(16)===(index===13?392:196)&&bytes.readUInt32BE(20)===196:format==='gif'&&(index<13||(mode==='blank'&&bytes.length<=WIDE_GIF_LIMIT))&&bytes.length>=14&&/^GIF8[79]a$/.test(bytes.subarray(0,6).toString())&&bytes.readUInt16LE(6)===(index===13?392:196)&&bytes.readUInt16LE(8)===196&&bytes.at(-1)===0x3b;
   if(!valid)throw Error('잘못된 장치 이미지 형식 또는 크기');
   return {index,png:bytes,format};
  });
  transport.schedule(values,mode,false,token);return true;
 }
 function requireDevice(){if(!transport?.deck.connected)throw Error('D200X 미연결');return transport;}
 function setPaused(value){if(!transport)throw Error('D200X 미연결');paused=!!value;const current=status();send('status',current);log('usb-input-pause',{paused});return current;}
 function traceProbeAction(name){if(probe||Date.now()<probeActionUntil)trace?.('lock-probe-action-request',{action:String(name).slice(0,80)});}
 function normalDevice(){if(probe)throw Error('잠금 진단을 먼저 종료하세요.');return requireDevice();}
 return {attach,detach,sync,status,setPaused,traceProbeAction,lockProbeStart:startProbe,lockProbeUnlock:()=>{if(!probe)throw Error('진행 중인 잠금 진단 없음');if(!restoreProbe(probe,'manual'))throw Error('잠금 해제 요청 실패 · 연결 상태를 확인하세요.');return true;},brightness:value=>normalDevice().setSafeBrightness(value),adjust:(direction,count)=>normalDevice().adjustBrightness(direction,count),sleep:()=>{const t=normalDevice();clearIdle();return sleepNow(t);},wake:()=>{const t=normalDevice();const result=t.wakeDisplay();armIdle(t);return result;},displayPolicy:()=>({...policy}),setDisplayPolicy};
}
class TestDeck extends EventEmitter{
 constructor(){super();this.connected=false;this.pages=[];this.keys=[];this.sleepTimes=[];}
 status(){return {connected:this.connected,message:'CI 가상 HID'};}
 async connectAsync(){this.connected=true;this.emit('status',this.status());return true;}
 disconnect(){this.connected=false;this.emit('status',this.status());}
 setWideMode(){} sendFrame(){} setBrightness(){} setSleepTime(value){this.sleepTimes.push(value);}
 pushPage(zip){this.pages.push(zip);}
 pushKey(zip){this.keys.push(zip);}
}
module.exports={createDeviceHost,TestDeck,isConflictingApp,validateDisplayPolicy};
