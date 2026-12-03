'use strict';
// Browser-compatible independent sequence planner; fields follow the surviving
// II action-lab.js editor and execution contract. Never mutate saved actions.
(function(root){
 const clone=v=>JSON.parse(JSON.stringify(v));
 const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const time=(v=0)=>{if(!Number.isSafeInteger(v)||v<0)throw Error('대기 시간 오류');return v;};
 const nested=new Set(['multi','multi-switch','random','logic']);
 const action=v=>{
  if(!isObject(v)||typeof v.type!=='string'||!v.type||nested.has(v.type)||v.kind==='delay'||!isObject(v.settings??{}))throw Error('하위 액션 형식 또는 중첩 오류');
  return clone(v);
 };
 function multiRows(item){
  if(item?.type!=='multi'||!Array.isArray(item.children))throw Error('순차 동작 형식 오류');
  const rows=[];let pending=0;
  for(const entry of item.children){
   if(entry?.kind==='delay'){
    pending=time(pending+time(entry.ms));continue;
   }
   const a=action(entry),before=time(pending+time(a.settings?.multiBeforeMs??0));pending=0;
   rows.push({...a,settings:{...a.settings,multiBeforeMs:before}});
  }
  return {rows,tail:time(pending+time(item.settings?.multiTrailingMs??0))};
 }
 function setMultiRows(item,rows,tail=0){
  if(item?.type!=='multi'||!Array.isArray(rows))throw Error('순차 동작 편집 오류');
  const children=rows.map(v=>{const a=action(v);return {...a,settings:{...a.settings,multiBeforeMs:time(a.settings?.multiBeforeMs??0)}};});
  const settings={...item.settings,rowDelays:true,multiTrailingMs:time(tail)};
  Object.assign(item,{children,settings});return item;
 }
 const delay=ms=>({kind:'delay',ms:time(ms)});
 function fromList(list){
  if(!Array.isArray(list))throw Error('하위 액션 목록 오류');
  return list.map(v=>v?.kind==='delay'?delay(v.ms):action(v));
 }
 function planComposite(item,{state=0,random=0,gesture='single'}={}){
  try{
   let steps=[];
   if(item?.type==='multi'){
    const {rows,tail}=multiRows(item);
    for(const a of rows){if(a.settings.multiBeforeMs)steps.push(delay(a.settings.multiBeforeMs));steps.push(a);}
    if(tail)steps.push(delay(tail));
   }else if(item?.type==='multi-switch'){
    if(state!==0&&state!==1)throw Error('순차 스위치 상태 오류');
    const sequences=item.sequences??[item.children??[],[]];
    if(!Array.isArray(sequences)||sequences.length!==2)throw Error('순차 스위치 목록 오류');
    steps=fromList(sequences[state]);
   }else if(item?.type==='random'){
    const list=fromList(item.children??[]);
    if(list.some(v=>v.kind==='delay'))throw Error('무작위 동작에는 단일 액션을 등록하세요.');
    if(!Number.isFinite(random)||random<0||random>=1)throw Error('난수 범위 오류');
    if(list.length)steps=[list[Math.floor(random*list.length)]];
   }else if(item?.type==='logic'){
    if(!['single','double','hold'].includes(gesture))throw Error('누르기 유형 오류');
    const selected=item.slots?.[gesture];
    if(selected!=null)steps=[action(selected)];
   }else throw Error('지원하지 않는 복합 동작');
   if(!steps.some(v=>v.kind!=='delay'))throw Error('하위 액션을 등록하세요.');
   return {kind:'composite',steps};
  }catch(error){return {kind:'invalid',steps:[],message:String(error.message||error)};}
 }
 function check(signal){if(signal?.aborted)throw Error('실행 취소');}
 // An abortable, pause-aware monotonic clock. Remaining time is charged only
 // while running; pause/resume must not create an extra execution.
 function createMultiPauseGate(signal,{clock=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout}={}){
  let paused=false,closed=false;const listeners=new Set();
  function checkOpen(){check(signal);if(closed)throw Error('실행 종료');}
  function notify(){for(const fn of [...listeners])fn();}
  function change(value){checkOpen();if(paused!==value){paused=value;notify();}}
  function until(ms){
   checkOpen();let remaining=time(ms);
   return new Promise((resolve,reject)=>{
    let timer=null,started=null,settled=false;
    function clear(){if(timer!==null){cancel(timer);timer=null;}if(started!==null){remaining=Math.max(0,remaining-(clock()-started));started=null;}}
    function finish(error){if(settled)return;settled=true;clear();listeners.delete(update);signal?.removeEventListener('abort',abort);error?reject(error):resolve();}
    function abort(){finish(Error('실행 취소'));}
    function update(){
     clear();
     if(signal?.aborted||closed){finish(Error('실행 취소'));return;}
     if(paused)return;
     if(remaining<=0){finish();return;}
     started=clock();
     timer=schedule(update,Math.min(2147483647,Math.max(1,Math.ceil(remaining))));
    }
    listeners.add(update);signal?.addEventListener('abort',abort,{once:true});update();
   });
  }
  return {get paused(){return paused;},pause:()=>change(true),resume:()=>change(false),ready:()=>until(0),wait:until,close(){closed=true;notify();}};
 }
 async function runComposite(item,options={}){
  const {signal,wait,execute,onStep=()=>{}}=options;
  if(typeof wait!=='function'||typeof execute!=='function')throw Error('복합 실행부 미연결');
  const plan=planComposite(item,options);
  if(plan.kind!=='composite')throw Error(plan.message);
  // Explicit row delays already define the timing in a multi sequence.
  // The separate interval belongs to the two-state sequence.
  const interval=item.type==='multi-switch'?time(options.nextActionMs??item.settings?.nextActionMs??0):0;
  const total=plan.steps.filter(v=>v.kind!=='delay').length;let step=0;
  for(const v of plan.steps){
   check(signal);
   if(v.kind==='delay'){await wait(v.ms);check(signal);continue;}
   if(step>0&&interval)await wait(interval);
   check(signal);onStep(++step,total);
   if(await execute(clone(v))===false)throw Error('하위 액션 실행 실패');
   check(signal);
  }
  return {executed:step};
 }
 const api={multiRows,setMultiRows,planComposite,createMultiPauseGate,runComposite};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.IICompositeCore=api;
})(typeof globalThis==='object'?globalThis:this);
