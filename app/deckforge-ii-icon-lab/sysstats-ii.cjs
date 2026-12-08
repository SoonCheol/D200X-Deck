'use strict';
const os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
function helperPath(root=__dirname){
 return path.join(path.basename(root)==='app.asar'?root+'.unpacked':root,'ii-gpu-stats.exe');
}
function createStats({platform=process.platform,launch=()=>spawn(helperPath(),[String(process.pid)],{windowsHide:true,stdio:['pipe','pipe','pipe']}),
 cpuRead=()=>os.cpus(),totalmem=()=>os.totalmem(),freemem=()=>os.freemem(),now=Date.now,
 intervalMs=1000,startupMs=4000,responseMs=3000,retryMs=5000,stopMs=200,diagnostic=()=>{}}={}){
 let previous=null,timer=null,worker=null,active=false,retryAt=0;
 let state={cpu:0,mem:0,gpu:0,gpuStatus:'inactive',gpuError:null,gpuUpdatedAt:null};
 const clamp=v=>Number.isFinite(v)?Math.max(0,Math.min(100,Math.round(v))):0;
 function cpuPercent(){
  const current=cpuRead().map(({times:t})=>[t.idle,t.user+t.nice+t.sys+t.idle+t.irq]);
  const prior=previous;previous=current;
  if(!prior||prior.length!==current.length)return 0;
  let idle=0,total=0;
  for(let i=0;i<current.length;i++){idle+=current[i][0]-prior[i][0];total+=current[i][1]-prior[i][1];}
  return total>0&&idle>=0?clamp(100*(1-idle/total)):state.cpu;
 }
 function memPercent(){const total=totalmem();return total>0?clamp(100*(1-freemem()/total)):0;}
 function report(status,value=0,error=null){
  const changed=state.gpuStatus!==status||state.gpuError!==error;
  state={...state,gpu:clamp(value),gpuStatus:status,gpuError:error,gpuUpdatedAt:status==='ok'||status==='idle'?now():null};
  if(changed)try{diagnostic({gpuStatus:status,gpuError:error});}catch{}
 }
 function terminate(w,force=false){
  if(!w)return;
  if(!w.closing){
   w.closing=true;clearTimeout(w.timeout);w.timeout=null;
   w.reader?.close();
   try{w.child.stdin.end('QUIT\n');}catch{}
  }
  if(force){clearTimeout(w.killTimer);try{w.child.kill();}catch{}}
  else if(!w.killTimer){w.killTimer=setTimeout(()=>terminate(w,true),stopMs);w.killTimer.unref?.();}
 }
 function fail(w,status,reason){
  if(worker!==w||w.closing)return;
  if(active){report(status,0,reason);retryAt=now()+retryMs;}
  terminate(w);
 }
 function arm(w,ms,reason){
  clearTimeout(w.timeout);w.timeout=setTimeout(()=>fail(w,'error',reason),ms);w.timeout.unref?.();
 }
 function open(){
  let child;
  try{child=launch();}catch(e){report('error',0,String(e.code||e.message));retryAt=now()+retryMs;return;}
  const w={child,ready:false,readyAt:0,pending:false,closing:false,timeout:null,killTimer:null,reader:null};
  worker=w;
  const gone=()=>{
   clearTimeout(w.timeout);clearTimeout(w.killTimer);w.reader?.close();
   if(worker!==w)return;
   worker=null;
   if(active&&!w.closing){report('error',0,'worker-exit');retryAt=now()+retryMs;}
  };
  child.once('close',gone);
  child.on('error',e=>fail(w,'error',String(e.code||e.message)));
  child.stdin.on('error',e=>fail(w,'error',String(e.code||e.message)));
  child.stdout.on('error',e=>fail(w,'error',String(e.code||e.message)));
  child.stderr.resume();
  w.reader=createInterface({input:child.stdout,crlfDelay:Infinity});
  w.reader.on('line',line=>{
   if(worker!==w||w.closing||!active)return;
   if(!w.ready){
    if(line==='READY'){clearTimeout(w.timeout);w.ready=true;w.readyAt=now();report('warming');return;}
    if(/^UNAVAILABLE\|[A-Za-z0-9_-]+$/.test(line))return fail(w,'unavailable',line.slice(12));
    return fail(w,'error',line.slice(0,120));
   }
   if(!w.pending)return fail(w,'error','unexpected-response');
   w.pending=false;clearTimeout(w.timeout);
   if(/^OK\|(?:100|[0-9]{1,2})$/.test(line))report('ok',Number(line.slice(3)));
   else if(line==='IDLE')report('idle');
   else if(/^UNAVAILABLE\|[A-Za-z0-9_-]+$/.test(line))report('unavailable',0,line.slice(12));
   else fail(w,'error',line.slice(0,120));
  });
  arm(w,startupMs,'startup-timeout');
 }
 function gpuPercent(callback){
  if(active&&platform==='win32'){
   if(!worker&&now()>=retryAt)open();
   const w=worker;
   if(w?.ready&&!w.closing&&!w.pending&&now()-w.readyAt>=intervalMs){
    w.pending=true;w.readyAt=now();arm(w,responseMs,'sample-timeout');
    try{w.child.stdin.write('SAMPLE\n');}catch(e){fail(w,'error',String(e.code||e.message));}
   }
  }
  if(callback)callback(state.gpu);
 }
 function tick(){if(!active)return;state.cpu=cpuPercent();state.mem=memPercent();gpuPercent();}
 function start(){
  if(active)return;
  active=true;previous=null;retryAt=0;
  report(platform==='win32'?'warming':'unavailable',0,platform==='win32'?null:'unsupported-platform');
  tick();timer=setInterval(tick,intervalMs);timer.unref?.();
 }
 function stop(force=false){
  active=false;clearInterval(timer);timer=null;previous=null;
  terminate(worker,force);report('inactive');state.cpu=0;state.mem=0;
 }
 // Preview sampling must not start a native worker when stats is not selected.
 function sample(callback){if(active)tick();if(callback)callback({...state});}
 return {start,stop,sample,latest:()=>({...state}),cpuPercent,memPercent,gpuPercent};
}
const stats=createStats({diagnostic:v=>{if(v.gpuStatus==='error'||v.gpuStatus==='unavailable')console.warn('[II GPU stats]',v.gpuStatus,v.gpuError);}});
process.once('exit',()=>stats.stop(true));
module.exports={...stats,createStats,helperPath};
