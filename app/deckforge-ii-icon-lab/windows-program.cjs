'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const {validatePath}=require('./windows-file-open.cjs');
function helperPath(directory=__dirname){
 const parent=path.dirname(directory);
 const physical=path.basename(directory)==='app.asar'?directory+'.unpacked':path.basename(parent)==='app.asar'?path.join(parent+'.unpacked',path.basename(directory)):directory;
 return path.join(physical,'ii-program-helper.exe');
}
// A launched program may keep the helper's inherited stdio open. Completion
// requires the helper's own exit and its framed result, never descendant EOF.
function nativeRequest(request,{exe=helperPath(),execute=spawn,signal,onDispatched=()=>{},diagnostic=()=>{}}={}){
 const payload=[request.file,request.args||'',request.cwd||''].map(x=>Buffer.from(x,'utf8').toString('base64')).join('\n')+'\n';
 const nonce=randomBytes(16).toString('hex'),prefix='II_PROGRAM '+nonce+' ';
 return new Promise((resolve,reject)=>{
  const started=performance.now(),child=execute(exe,[request.mode,request.foreground?'1':'0',request.preventDuplicate?'1':'0',String(process.pid),nonce],{windowsHide:true,stdio:['pipe','pipe','pipe'],shell:false});
  let settled=false,exited=false,exitCode=null,result=null,dispatched=false,buffer='',stderr='',deadline,drainTimer,stopReason=null;
  const note=(stage,extra={})=>{try{diagnostic('ii-program-helper',{mode:request.mode,stage,ms:Math.round(performance.now()-started),...extra});}catch{}};
  const finish=(error,value)=>{
   if(settled)return;settled=true;clearTimeout(deadline);clearTimeout(drainTimer);signal?.removeEventListener('abort',abort);
   child.stdin.destroy();child.stdout.destroy();child.stderr.destroy();note('result',{ok:!error,status:error?error.message:value});
   if(error)reject(error);else resolve(value);
  };
  const complete=()=>{
   if(!exited||settled)return;
   if(stopReason)return finish(Error(stopReason));
   if(exitCode!==0)return finish(Error(stderr.trim()||'PROGRAM_HELPER_EXIT_'+exitCode));
   if(result!==null)finish(null,result);
  };
  const stop=reason=>{
   if(settled||exited||stopReason)return;stopReason=reason;note('stop',{reason});
   try{if(!child.kill())note('kill-unconfirmed');}catch(e){note('kill-error',{message:String(e.message||e)});}
  };
  const abort=()=>{if(request.mode==='open'&&dispatched&&result===null)stop('OPEN_SUPERSEDED_BY_CLOSE');};
  child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
  child.stdout.on('data',chunk=>{
   buffer+=chunk;if(buffer.length>65536){stop('PROGRAM_HELPER_OUTPUT_LIMIT');return;}
   let newline;
   while((newline=buffer.indexOf('\n'))>=0){
    const line=buffer.slice(0,newline).replace(/\r$/,'');buffer=buffer.slice(newline+1);
    if(!line.startsWith(prefix))continue;
    const value=line.slice(prefix.length);
    if(value==='OPEN_DISPATCHED'){
     if(request.mode==='open'&&!dispatched){dispatched=true;note('dispatched');onDispatched();if(signal?.aborted)abort();}
    }else if(/^[A-Z_]+$/.test(value)&&result===null){result=value;note('reply',{status:value});}
   }
   complete();
  });
  child.stderr.on('data',chunk=>{if(stderr.length<65536)stderr+=chunk.slice(0,65536-stderr.length);});
  child.on('error',error=>finish(error));
  child.on('exit',(code,reason)=>{
   exited=true;exitCode=code;clearTimeout(deadline);clearTimeout(drainTimer);note('exit',{code,signal:reason});
   complete();if(!settled)drainTimer=setTimeout(()=>finish(Error('PROGRAM_HELPER_RESULT_MISSING')),1000);
  });
  child.on('close',()=>{if(exited&&!settled){complete();if(!settled)finish(Error('PROGRAM_HELPER_RESULT_MISSING'));}});
  child.stdin.on('error',error=>{if(!exited&&!settled){note('stdin-error',{message:String(error.message||error)});stop('PROGRAM_HELPER_STDIN_FAILED');}});
  signal?.addEventListener('abort',abort,{once:true});
  deadline=setTimeout(()=>{stop('PROGRAM_HELPER_TIMEOUT');drainTimer=setTimeout(()=>finish(Error('PROGRAM_HELPER_EXIT_UNCONFIRMED')),2000);},20000);
  note('start');child.stdin.end(payload);
 });
}
function createProgramActions({platform=process.platform,stat=fs.stat,realpath=fs.realpath,lstat=fs.lstat,localAppData=process.env.LOCALAPPDATA,shell,request=nativeRequest,diagnostic=()=>{},ownExe=process.execPath}={}){
 const pending=new Map(),activeOpen=new Map(),closing=new Map();
 function interruptOpen(key){const op=activeOpen.get(key);if(op?.dispatched)op.controller.abort();}
 function queue(key,task){
  const current=(pending.get(key)||Promise.resolve()).catch(()=>{}).then(task);
  pending.set(key,current);const clear=()=>{if(pending.get(key)===current)pending.delete(key);};current.then(clear,clear);return current;
 }
 const eq=(a,b)=>path.win32.normalize(a).toLowerCase()===path.win32.normalize(b).toLowerCase();
 async function prepare(file,args='',allowShortcut=false){
  let selected=validatePath(file),cwd,extra=args;
  if(typeof args!=='string'||args.includes('\0'))throw Error('잘못된 프로그램 인수');
  if(allowShortcut&&/\.lnk$/i.test(selected)){
   if(typeof shell?.readShortcutLink!=='function')throw Error('바로가기 해석 불가');
   const link=shell.readShortcutLink(selected);selected=validatePath(link.target);
   extra=[link.args||'',args].filter(Boolean).join(' ');
   if(link.cwd)cwd=validatePath(link.cwd);
  }
  if(!/\.exe$/i.test(selected))throw Error('프로그램 실행·종료에는 EXE를 지정하세요.');
  const aliasRoot=localAppData?path.win32.join(localAppData,'Microsoft','WindowsApps')+'\\':'';
  const isAlias=aliasRoot&&path.win32.normalize(selected).toLowerCase().startsWith(aliasRoot.toLowerCase());
  let canonical;
  if(isAlias){
   // realpath may fail or erase the app execution alias identity. Native code
   // must independently validate its reparse data before matching processes.
   const info=await lstat(selected);
   if(!info.isFile()&&!info.isSymbolicLink())throw Error('실행 파일이 아닙니다.');
   canonical=selected;
  }else{
   if(!(await stat(selected)).isFile())throw Error('실행 파일이 아닙니다.');
   canonical=validatePath(await realpath(selected));
  }
  if(!/\.exe$/i.test(canonical))throw Error('실행 파일 경로를 확인할 수 없습니다.');
  let own=ownExe;try{own=await realpath(ownExe);}catch{}
  if(eq(canonical,own))throw Error('현재 편집기 실행 파일은 제어할 수 없습니다.');
  return {file:canonical,args:extra,cwd:cwd||path.win32.dirname(selected)};
 }
 async function run(name,a){
  if(platform!=='win32')throw Error('Windows에서만 지원합니다.');
  if(!a||typeof a!=='object')throw Error('잘못된 프로그램 요청');
  if(name==='open-application'){
   if(a.target!=='file')throw Error('등록 앱 실행은 별도 구현이 필요합니다.');
   for(const k of ['foreground','preventDuplicate'])if(a[k]!==undefined&&typeof a[k]!=='boolean')throw Error('잘못된 실행 옵션');
   const p=await prepare(a.filePath,a.args??'',true);
   const foreground=a.foreground!==false,preventDuplicate=a.preventDuplicate!==false;
   const key=p.file.toLowerCase();
   return queue(key,async()=>{
    const op={controller:new AbortController(),dispatched:false};activeOpen.set(key,op);
    try{
     const result=await request({...p,mode:'open',foreground,preventDuplicate},{signal:op.controller.signal,diagnostic,onDispatched:()=>{op.dispatched=true;if(closing.has(key))interruptOpen(key);}});
     if(result==='STARTED'||(foreground&&result==='FOCUSED')||(preventDuplicate&&!foreground&&result==='PRESENT'))return true;
     throw Error('프로그램 실행 결과 미확인: '+result);
    }finally{if(activeOpen.get(key)===op)activeOpen.delete(key);}
   });
  }
  if(name==='close-local-app'){
   if(typeof a.force!=='boolean')throw Error('종료 유형을 지정하세요.');
   const p=await prepare(a.filePath,'',true);
   const key=p.file.toLowerCase();closing.set(key,(closing.get(key)||0)+1);interruptOpen(key);
   try{return await queue(key,async()=>{
    const result=await request({...p,mode:a.force?'force':'close',foreground:false,preventDuplicate:false},{diagnostic});
    if(result===(a.force?'TERMINATED':'CLOSE_REQUESTED'))return true;
    throw Error('프로그램 종료 결과 미확인: '+result);
   });}finally{const left=closing.get(key)-1;if(left)closing.set(key,left);else closing.delete(key);}
  }
  throw Error('지원하지 않는 프로그램 액션');
 }
 return {has:name=>['open-application','close-local-app'].includes(name),run};
}
module.exports={createProgramActions,nativeRequest,helperPath};
