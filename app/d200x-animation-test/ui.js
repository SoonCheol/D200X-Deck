'use strict';
(()=>{
const mixedSpecs=[
 ['정적 PNG','static',0,6],
 ['GIF 전체 페이지','gif-page',0,6],
 ['GIF 단일 키','gif-key',0,6],
 ['네이티브 Text/Font','text',0,6],
 ['마퀴 GIF 단일 키','gif-marquee',0,6],
 ['기존 글자 이동 · PAGE','legacy',1,6],
 ['픽셀 10 FPS · PAGE','page',10,6],
 ['픽셀 5 FPS · KEY','key',5,6],
 ['픽셀 10 FPS · KEY','key',10,6],
 ['픽셀 15 FPS · KEY','key',15,6],
 ['픽셀 20 FPS · KEY','key',20,6],
 ['픽셀 10 FPS · STORE','key',10,0],
 ['픽셀 10 FPS · Level 1','key',10,1]
];
const specs=mixedSpecs.slice();
const multiSpecs=Array.from({length:13},()=>['마퀴 GIF 단일 키','gif-marquee',0,6]);
let mode='mixed',switching=false,stableSince=performance.now();
const $=id=>document.getElementById(id),lab=window.lab;
const active=specs.map(()=>false),next=specs.map(()=>0),cards=[],gifCache=new Map(),stillCache=new Map(),lastStats=new Map();
const observations=['미확인','정상','느림','끊김','정지','검은 화면','다른 버튼 영향'];
let connected=false,frozen=false,busy=false,revision=0,applied=-1,forceFullAt=0,appliedState=specs.map(()=>false),epoch=performance.now(),writes=[],timer=null,lastMessage='',total=0,kaCount=0;
const gifActive=state=>state.some((on,i)=>on&&specs[i][1].startsWith('gif'));
const pageBlocked=state=>gifActive(state)&&!$('mix-page').checked;
function forceRestore(){forceFullAt=++revision;}
const message='D200X MARQUEE 0123456789',palette=['#080c14','#ffffff','#4bdcbe','#ffbe41'];
function canvas(width=196){const c=document.createElement('canvas');c.width=width;c.height=196;return c;}
function render(c,i,on,t=0,kind=specs[i]?.[1],preview=false){
 const x=c.getContext('2d'),w=c.width;
 x.fillStyle=palette[0];x.fillRect(0,0,w,196);
 x.fillStyle=palette[2];x.font='bold 25px Arial';x.textAlign='left';x.fillText(i===13?'D200X TEST':String(i+1).padStart(2,'0')+' '+(on?'ON':'OFF'),12,31);
 if(i===13){x.font='20px Arial';x.fillStyle=palette[1];x.fillText('ANIMATION TEST',12,105);return;}
 if(!on){x.fillStyle=palette[1];x.font='24px Arial';x.fillText('OFF',12,108);return;}
 x.fillStyle=palette[1];x.font='bold 17px Arial';x.fillText(kind.toUpperCase(),12,57);
 if(kind==='text'){x.fillStyle=palette[3];x.fillRect(75,75,46,46);if(preview){x.save();x.beginPath();x.rect(8,132,180,54);x.clip();x.fillStyle=palette[1];x.font='bold 26px Arial';x.fillText(message,8,160);x.restore();}return;}
 if(kind==='static'){x.fillStyle=palette[3];x.fillRect(52,76,92,72);return;}
 const phase=t/1000;
 if(kind==='gif-page'||kind==='gif-key'){
  x.strokeStyle=palette[2];x.lineWidth=3;x.beginPath();x.arc(98,115,42,0,Math.PI*2);x.stroke();x.fillStyle=palette[3];x.beginPath();x.arc(98+42*Math.cos(phase*Math.PI),115+42*Math.sin(phase*Math.PI),12,0,Math.PI*2);x.fill();return;
 }
 x.fillStyle=palette[3];x.fillRect(12,91,172,2);
 x.save();x.beginPath();x.rect(8,119,180,56);x.clip();x.font='bold 26px Arial';x.fillStyle=palette[1];
 if(kind==='legacy'){
  const loop=message+'   ',offset=Math.floor(phase)%loop.length;
  x.fillText((loop.slice(offset)+loop.slice(0,offset)).slice(0,10),8,155);
 }else{
  const distance=x.measureText(message).width+180;
  x.fillText(message,188-(phase*48%distance),155);
 }
 x.restore();
}
function png(i,on,t=0){
 const key=i+':'+on;
 if((!on||i===13||['static','text'].includes(specs[i]?.[1]))&&stillCache.has(key))return stillCache.get(key);
 const c=canvas(i===13?392:196);render(c,i,on,t);
 const value={index:i,format:'png',data:c.toDataURL('image/png').split(',')[1],...(on&&specs[i]?.[1]==='text'?{text:message}:{})};
 if(!on||i===13||['static','text'].includes(specs[i]?.[1]))stillCache.set(key,value);
 return value;
}
async function gif(i){
 if(gifCache.has(i))return gifCache.get(i);
 const c=canvas(),ctx=c.getContext('2d',{willReadFrequently:true}),frames=[],delay=100,kind=specs[i][1];
 const measure=ctx;measure.font='bold 26px Arial';
 const count=kind==='gif-marquee'?Math.ceil((measure.measureText(message).width+180)/48*1000/delay):40;
 for(let k=0;k<count;k++){
  render(c,i,true,k*delay,kind);
  const rgba=ctx.getImageData(0,0,196,196).data,idx=new Uint8Array(196*196);
  for(let j=0;j<idx.length;j++){const r=rgba[j*4],g=rgba[j*4+1],b=rgba[j*4+2];idx[j]=r>160&&g>140&&b>140?1:r>120&&r>g&&b<130?3:g>105&&g>r+25?2:0;}
  frames.push(idx);
 }
 const data=await lab.gif(frames,delay),item={index:i,format:'gif',data};gifCache.set(i,item);return item;
}
function change(i,on=!active[i]){
 if(active[i]===on)return;
 active[i]=on;revision++;next[i]=0;drawCard(i);void lab.mark('toggle',{slot:i+1,on,mode,activeCount:active.filter(Boolean).length});kick();
}
function drawCard(i){
 const card=cards[i];card.title.textContent=String(i+1).padStart(2,'0')+' · '+specs[i][0];card.root.classList.toggle('active',active[i]);card.button.textContent=active[i]?'ON':'OFF';card.button.setAttribute('aria-pressed',String(active[i]));render(card.canvas,i,active[i],performance.now()-epoch,specs[i][1],true);
}
for(const [i,spec] of specs.entries()){
 const root=document.createElement('section');root.className='card';const title=document.createElement('h2');title.textContent=String(i+1).padStart(2,'0')+' · '+spec[0];
 const c=canvas(),controls=document.createElement('div');controls.className='controls';const button=document.createElement('button');button.id='toggle-'+i;button.onclick=()=>change(i);c.onclick=()=>change(i);const obs=document.createElement('select');obs.setAttribute('aria-label','실기 관찰 결과 '+(i+1));for(const value of observations){const o=document.createElement('option');o.textContent=value;obs.append(o);}obs.onchange=()=>{void lab.note(i,obs.value);void lab.mark('load-observation',{mode,slot:i+1,value:obs.value,activeCount:active.filter(Boolean).length,settled:applied===revision&&!busy,elapsedMs:Math.round(performance.now()-stableSince)});};controls.append(button,obs);const stat=document.createElement('div');stat.className='stat';stat.textContent='전송 없음';root.append(title,c,controls,stat);$('grid').append(root);cards.push({root,title,canvas:c,button,stat,obs});drawCard(i);
}
const wide=document.createElement('section');wide.className='card wide';wide.innerHTML='<strong>와이드 화면 · 정적 기준 이미지</strong><p>실기에서 ON/OFF 및 움직임 관찰</p><span>FPS는 호스트 완료 전송 횟수이며 실기 화면 FPS가 아닙니다.</span>';$('grid').append(wide);
function stateUI(){
 $('next-on').disabled=mode!=='multi'||switching||active.every(Boolean);$('next-off').disabled=mode!=='multi'||switching||!active.some(Boolean);$('mode').disabled=switching;
 $('load-status').textContent=mode==='multi'?'GIF ON '+active.filter(Boolean).length+'/13 · '+(applied===revision&&!busy?'전송 완료':'전송 대기'):'혼합 방식 비교';
 $('transfer-status').textContent=!connected?'이미지 전송: 미연결':frozen?'이미지 전송: 정지':'이미지 전송: 활성';
 $('keepalive-status').textContent='연결 유지: '+($('keepalive').checked?'ON':'OFF')+' · 송신 '+kaCount+'회';
 $('connect').disabled=connected;$('disconnect').disabled=!connected;$('freeze').disabled=!connected||frozen;$('resume').disabled=!connected||!frozen;
}
function recordWrite(result,renderMs){
 const row={...result,renderMs,at:performance.now()};writes.push(row);writes=writes.filter(x=>row.at-x.at<=5000);total++;
 for(const slot of row.slots){const i=slot-1;if(i===13)continue;const stat=lastStats.get(i)||[];stat.push(row);lastStats.set(i,stat.filter(x=>row.at-x.at<=5000));}
 const line=row.proto+' · '+row.slots.join(',')+' · '+row.zipBytes+' B · ZIP '+row.zipMs.toFixed(1)+'ms · USB '+row.writeMs.toFixed(1)+'ms';
 $('history').textContent=(line+'\n'+$('history').textContent).slice(0,4000);updateStats();
}
function updateStats(){
 stateUI();
 const now=performance.now(),recent=writes.filter(x=>now-x.at<=5000),sum=recent.reduce((n,x)=>n+x.hidBytes,0);
 $('summary').textContent='최근 5초 '+(recent.length/5).toFixed(1)+' 전송/s · '+Math.round(sum/5/1024)+' KiB/s · 총 '+total+' 패킷 · '+(frozen?'전송 정지':'')+lastMessage;
 for(let i=0;i<13;i++){
  if(active[i]&&pageBlocked(active)&&['legacy','page'].includes(specs[i][1])){cards[i].stat.textContent='GIF 보호 · 전체 갱신 대기';continue;}
  const xs=(lastStats.get(i)||[]).filter(x=>now-x.at<=5000);const last=xs.at(-1);cards[i].stat.textContent=last?(xs.length/5).toFixed(1)+' 송신/s · '+last.writeMs.toFixed(1)+'ms':'전송 없음';
 }
}
function kick(){if(timer!==null||busy||!connected||frozen)return;timer=setTimeout(()=>{timer=null;void tick();},8);}
async function send(items,kind,level,renderMs){
 if(!connected||frozen)return false;
 const result=await lab.send({items,kind,level,naming:$('naming').value});recordWrite(result,renderMs);return true;
}
async function page(snapshot,t,initial){
 const start=performance.now(),items=[];
 for(let i=0;i<14;i++){
  const on=i===13||snapshot[i],type=specs[i]?.[1];
  if(on&&type?.startsWith('gif')&&!(initial&&type!=='gif-page'))items.push(await gif(i));
  else items.push(png(i,on,t));
 }
 return send(items,'page',6,performance.now()-start);
}
async function tick(){
 if(busy||!connected||frozen)return;busy=true;
 try{
  const now=performance.now(),snapshot=active.slice(),rev=revision,t=now-epoch;
  if(applied!==rev){
   const changed=snapshot.map((on,i)=>on!==appliedState[i]?i:-1).filter(i=>i>=0);
   const full=applied<0||applied<forceFullAt||(mode==='mixed'&&changed.includes(1));
   if(full){
    if(!await page(snapshot,t,true))return;
    for(let i=0;i<13;i++)if(snapshot[i]&&['gif-key','gif-marquee'].includes(specs[i][1])){
     const start=performance.now(),item=await gif(i);
     if(!await send([item],'key',6,performance.now()-start))return;
    }
   }else{
    for(const i of changed){
     const start=performance.now(),type=specs[i][1],item=snapshot[i]&&type.startsWith('gif')?await gif(i):png(i,snapshot[i],t);
     if(!await send([item],'key',specs[i][3],performance.now()-start))return;
    }
   }
   appliedState=snapshot;applied=rev;stableSince=performance.now();
   if(mode==='multi')void lab.mark('load-settled',{mode,activeCount:snapshot.filter(Boolean).length,slots:snapshot.flatMap((on,i)=>on?[i+1]:[])});
   for(let i=0;i<13;i++)if(full||changed.includes(i))next[i]=performance.now()+(specs[i][2]?1000/specs[i][2]:Infinity);
   return;
  }
  const due=specs.map((s,i)=>snapshot[i]&&s[2]&&now>=next[i]?i:-1).filter(i=>i>=0);
  const pageDue=pageBlocked(snapshot)?[]:due.filter(i=>['legacy','page'].includes(specs[i][1]));
  if(pageDue.length){
   if(!await page(snapshot,t,false))return;
   for(const i of pageDue)next[i]=now+1000/specs[i][2];
  }
  for(const i of due.filter(i=>specs[i][1]==='key')){
   if(revision!==rev||frozen||!connected)break;
   const start=performance.now(),item=png(i,true,performance.now()-epoch);
   if(!await send([item],'key',specs[i][3],performance.now()-start))break;
   next[i]=now+1000/specs[i][2];
  }
 }catch(e){lastMessage=' · 오류: '+e.message;frozen=true;stateUI();void lab.mark('error',String(e.message));}
 finally{busy=false;updateStats();kick();}
}
async function switchMode(value){
 if(switching||!['mixed','multi'].includes(value)||value===mode)return;
 switching=true;const wasFrozen=frozen;frozen=true;stateUI();
 try{
  while(busy)await new Promise(r=>setTimeout(r,20));
  mode=value;specs.splice(0,13,...(mode==='multi'?multiSpecs:mixedSpecs));
  active.fill(false);next.fill(0);gifCache.clear();stillCache.clear();lastStats.clear();
  for(let i=0;i<13;i++){cards[i].obs.value='미확인';drawCard(i);}
  if(mode==='multi')$('mix-page').checked=false;
  forceRestore();stableSince=performance.now();
  await lab.mark('test-mode',{mode,activeCount:0});
 }finally{switching=false;frozen=connected?false:wasFrozen;stateUI();kick();}
}
$('mode').onchange=()=>{void switchMode($('mode').value).catch(e=>{lastMessage=' · '+e.message;});};
$('next-on').onclick=()=>{const i=active.indexOf(false);if(i>=0)change(i,true);};
$('next-off').onclick=()=>{const i=active.lastIndexOf(true);if(i>=0)change(i,false);};
$('load-note').onchange=()=>{const value=$('load-note').value;if(value!=='미확인')void lab.mark('load-observation',{mode,value,activeCount:active.filter(Boolean).length,settled:applied===revision&&!busy,elapsedMs:Math.round(performance.now()-stableSince)});$('load-note').value='미확인';};
$('connect').onclick=async()=>{try{$('status').textContent='연결 중';const r=await lab.connect();connected=r.connected;frozen=false;applied=-1;kaCount=0;epoch=performance.now();$('status').textContent=r.message;stateUI();kick();}catch(e){$('status').textContent=e.message;}};
$('disconnect').onclick=async()=>{frozen=true;connected=false;stateUI();await lab.disconnect();};
$('all-on').onclick=()=>{for(let i=0;i<13;i++)change(i,true);};
$('all-off').onclick=()=>{for(let i=0;i<13;i++)change(i,false);if(connected){frozen=false;stateUI();kick();}};
$('freeze').onclick=()=>{frozen=true;stateUI();void lab.mark('freeze',{pending:busy});updateStats();};
$('resume').onclick=()=>{frozen=false;lastMessage='';forceRestore();stateUI();void lab.mark('resume',{forceFull:true});kick();};
$('keepalive').onchange=async()=>{try{await lab.keepalive($('keepalive').checked);stateUI();}catch(e){lastMessage=' · '+e.message;}};
$('mix-page').onchange=()=>{void lab.mark('mix-page',{enabled:$('mix-page').checked});kick();updateStats();};
$('naming').onchange=()=>{forceRestore();kick();};
$('save').onclick=async()=>{try{const result=await lab.save();if(result)$('status').textContent='로그 저장: '+result;}catch(e){$('status').textContent=e.message;}};
lab.onKeepalive(s=>{kaCount=s.count;stateUI();});
lab.onStatus(s=>{connected=s.connected;$('status').textContent=s.message;if(!connected)frozen=true;stateUI();});
lab.onKey(i=>{if(i>=0&&i<13)change(i);});
setInterval(()=>{for(let i=0;i<13;i++)if(active[i]&&!frozen)render(cards[i].canvas,i,true,performance.now()-epoch,specs[i][1],true);updateStats();},100);
stateUI();
// Only called by the --self-test main process, with a mock HID device.
window.animationSelfTest=async()=>{
 const wait=async(predicate)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>25000)throw Error('animation GUI test timeout: '+lastMessage);await new Promise(r=>setTimeout(r,20));}};
 $('connect').click();await wait(()=>connected&&applied===revision&&!busy);
 for(const i of [1,2,3,4])$('toggle-'+i).click();await wait(()=>applied===revision&&!busy);
 $('all-off').click();await wait(()=>applied===revision&&!busy);
 $('toggle-8').click();await wait(()=>applied===revision&&!busy&&(lastStats.get(8)||[]).some(x=>x.kind==='key'));
 if(active.filter(Boolean).length!==1)throw Error('single slot isolation failed');
 $('all-off').click();await wait(()=>applied===revision&&!busy);
 $('toggle-4').click();await wait(()=>applied===revision&&!busy);
 $('freeze').click();await wait(()=>!busy);
 return true;
};
window.animationResumeSelfTest=async()=>{
 const wait=async(predicate)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>25000)throw Error('resume test timeout: '+lastMessage);await new Promise(r=>setTimeout(r,20));}};
 $('resume').click();await wait(()=>applied===revision&&!busy);
 $('toggle-6').click();await wait(()=>applied===revision&&!busy);
 await new Promise(r=>setTimeout(r,350));if(!cards[6].stat.textContent.includes('GIF 보호'))throw Error('PAGE protection missing');
 $('freeze').click();await wait(()=>!busy);
};
window.animationMultiSelfTest=async()=>{
 const wait=async(predicate)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>25000)throw Error('multi test timeout: '+lastMessage);await new Promise(r=>setTimeout(r,20));}};
 $('mode').value='multi';await switchMode('multi');await wait(()=>applied===revision&&!busy);
 for(let i=0;i<13;i++){
  $('next-on').click();await wait(()=>applied===revision&&!busy);
  if(active.filter(Boolean).length!==i+1)throw Error('incorrect GIF count');
 }
 $('toggle-6').click();await wait(()=>applied===revision&&!busy);
 if(active.filter(Boolean).length!==12)throw Error('independent OFF failed');
 $('freeze').click();await wait(()=>!busy);
 return true;
};
})();
