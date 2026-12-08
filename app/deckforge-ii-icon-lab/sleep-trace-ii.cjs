'use strict';
// Temporary II diagnostics. No device I/O, new timers, or state transitions.
const MAX_RECORDS=4096,WAKE_WINDOW_MS=10000;
function statusFields(s){
 return {connected:!!s?.connected,enabled:!!s?.enabled,paused:!!s?.paused,inputSuspended:!!s?.inputSuspended,message:String(s?.message||'').slice(0,240)};
}
function installSleepTrace(t,log,generation){
 const d=t.deck;let sequence=0,until=0;
 const active=()=>t.sleeping||t.inputSuspended||Date.now()<until;
 const state=()=>({generation,session:t.session,connected:d.connected,sleeping:t.sleeping,inputSuspended:t.inputSuspended,hasPage:!!t.currentImages,pending:!!t.pending,inFlight:t.inFlight,closed:t.closed});
 function record(event,fields={}){
  if(event==='lock-probe-unlock-request'||event==='lock-probe-ended'||event==='lock-probe-reconnect-unlock')until=Date.now()+WAKE_WINDOW_MS;
  if(sequence>=MAX_RECORDS)return;
  try{log('usb-sleep-trace',{event,seq:++sequence,...state(),...fields});}catch{/* diagnostics must never interrupt device control */}
 }
 const protect=fn=>(...args)=>{try{fn(...args);}catch{/* observation only */}};
 d._iiTraceRx=protect((data,frame)=>{
  if(!active())return;
  const id=data[0]===0?1:0;
  // Do not record INFO payload bytes, including truncated INFO frames.
  const key=frame?.cmd===1&&(frame.proto===1||frame.proto===2);
  const infoHeader=data[id]===0x7c&&data[id+1]===0x7c&&data[id+2]===3&&data[id+3]===3;
  record('rx',{bytes:data.length,head:data.subarray(0,infoHeader?8+id:16).toString('hex'),decoded:!!frame,cmd:frame?.cmd,proto:frame?.proto,payloadBytes:frame?.payload.length,...(key?{keyBytes:frame.payload.subarray(0,4).toString('hex')}:{})});
 });
 d._iiTraceTx=protect((cmd,proto,payload,reports)=>{
  if(cmd!==0||!([0x0f,0x10,26].includes(proto)||active()))return;
  // Header only for images; sleep payload is ASCII decimal.
  record('tx-frame',{cmd,proto,payloadBytes:payload.length,reports:reports.length,head:reports[0]?.subarray(0,proto===26?16:9).toString('hex'),...(proto===26?{secondsText:payload.toString('ascii')}:{})});
 });
 function wrap(obj,name,should,extra=()=>({}),extend=false){
  const original=obj[name];
  if(typeof original!=='function')return;
  obj[name]=function(...args){
   let observed=false,fields={};
   try{observed=should(...args);if(observed){if(extend)until=Date.now()+WAKE_WINDOW_MS;fields=extra(...args);record(name+':before',fields);}}catch{}
   try{const result=original.apply(this,args);if(observed)record(name+':after',{...fields,...(typeof result==='boolean'?{result}:{})});return result;}
   catch(error){if(observed)record(name+':error',{...fields,error:String(error?.name||'Error')});throw error;}
  };
 }
 // Count ingress on the selected handle before any frame decoding; no raw keyboard data.
 const onReport=d._onReport;
 if(typeof onReport==='function')d._onReport=function(data){if(active())record('rx-raw',{bytes:data?.length??0});return onReport.call(this,data);};
 wrap(d,'sendFrame',(cmd,proto)=>cmd===0&&([0x0f,0x10,26].includes(proto)||active()),(cmd,proto,payload)=>({cmd,proto,payloadBytes:payload?.length||0,...(cmd===0&&proto===26?{secondsText:payload?.toString('ascii')}: {})}));
 wrap(d,'_status',()=>true,(connected,message)=>({reportedConnected:!!connected,message:String(message||'').slice(0,240)}));
 wrap(t,'sleepDisplay',()=>true,()=>({alreadySleeping:t.sleeping}),true);
 wrap(t,'wakeDisplay',()=>true,()=>({alreadyAwake:!t.sleeping}),true);
 wrap(t,'suspendInput',()=>true,()=>({guardWakeInput:t.guardWakeInput,alreadySuspended:t.inputSuspended}));
 wrap(t,'completedSync',active,details=>({slots:details?.slots,syncKind:details?.kind||'page',tokenMatches:!details?.pageToken||details.pageToken===t.currentPageToken,guardWakeInput:t.guardWakeInput}));
 d.prependListener('key',protect(e=>{if(active())record('deck-key',{keyKind:e.kind,index:e.index,flags:e.flags,state:e.state,pressed:e.pressed,gesture:e.gesture});}));
 d.prependListener('frame',protect(f=>{if(active())record('deck-frame',{cmd:f.cmd,proto:f.proto,payloadBytes:f.payload?.length||0});}));
 t.on('key',protect(e=>{if(active())record('transport-key',{keyKind:e.kind,index:e.index,state:e.state,pressed:e.pressed});}));
 t.on('input-suspended',protect(value=>record('input-suspended',{value:!!value})));
 record('trace-start',{maxRecords:MAX_RECORDS,wakeWindowMs:WAKE_WINDOW_MS});
 return record;
}
module.exports={installSleepTrace,statusFields};
