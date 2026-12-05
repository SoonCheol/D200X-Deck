'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{execFile}=require('node:child_process');
function folderStatError(error,folder){
 const code=String(error?.code||'');
 const message=['ENOENT','ENOTDIR'].includes(code)||error?.message==='ENOENT'?'선택한 폴더가 존재하지 않습니다': '폴더에 접근할 수 없습니다';
 return Error(message+': '+folder+' ('+String(error?.message||error)+')');
}
function createFolderActions({validatePath,stat=fs.stat,platform=process.platform,request=nativeRequest}={}){
 if(typeof validatePath!=='function')throw TypeError('Windows path validation required');
 let tail=Promise.resolve();
 async function run(a){
  if(platform!=='win32')throw Error('Windows에서만 지원합니다.');
  if(!a||!['folder','auto'].includes(a.target))throw Error('폴더 열기 요청이 아닙니다.');
  const folder=validatePath(a.filePath);
  if(a.args!=null&&(typeof a.args!=='string'||a.args.trim()))throw Error('폴더에는 실행 인수를 지정할 수 없습니다.');
  for(const key of ['alwaysNewWindow','foreground'])if(a[key]!==undefined&&typeof a[key]!=='boolean')throw Error('잘못된 탐색기 옵션');
  const task=tail.catch(()=>{}).then(async()=>{
   let info;try{info=await stat(folder);}catch(error){throw folderStatError(error,folder);}
   if(!info.isDirectory())throw Error('선택한 경로가 폴더가 아닙니다: '+folder);
   const foreground=a.foreground!==false,newWindow=a.alwaysNewWindow===true;
   const result=await request({folder,newWindow,foreground},{onDiagnostic:typeof a.onDiagnostic==='function'?a.onDiagnostic:undefined});
   if(result==='OPENED_NEW'||(!newWindow&&result===(foreground?'FOCUSED':'PRESENT')))return true;
   const explanation=result==='TAB_VERIFICATION_FAILED'||result==='TAB_IDENTITY_UNCONFIRMED'?'탐색기 대상 탭의 전체 경로를 확인하지 못했습니다.':result==='FOCUS_DENIED'||result==='NEW_FOCUS_UNCONFIRMED'?'탐색기 창 전면 활성화를 확인하지 못했습니다.':'탐색기 동작 미확인';
   throw Error(explanation+' ('+result+')');
  });
  tail=task;return task;
 }
 return {run};
}
function helperPath(directory=__dirname){
 const parent=path.dirname(directory);
 const physical=path.basename(directory)==='app.asar'?directory+'.unpacked':path.basename(parent)==='app.asar'?path.join(parent+'.unpacked',path.basename(directory)):directory;
 return path.join(physical,'ii-folder-helper.exe');
}
function nativeRequest(p,{exe=helperPath(),execute=execFile,onDiagnostic}={}){
 return new Promise((resolve,reject)=>{
  const child=execute(exe,[p.newWindow?'new':'reuse',p.foreground?'1':'0'],{shell:false,windowsHide:true,timeout:18000,maxBuffer:65536,encoding:'utf8'},(error,stdout,stderr)=>{
   const result=String(stdout||'').trim(),details=String(stderr||'').trim();
   // Diagnostics are developer evidence, not user-facing error text.
   Promise.resolve().then(()=>onDiagnostic?.({result,details,error:error?String(error.message||error):null})).catch(()=>{}).then(()=>{
    if(error)reject(Error('탐색기 제어 도우미 실행 실패: '+(error.killed?'시간 초과':String(error.code||'실행 오류'))));
    else resolve(result);
   });
  });
  child.stdin.on('error',reject);child.stdin.end(Buffer.from(p.folder,'utf8').toString('base64')+'\n');
 });
}
function createLocalPathActions({file,folder,validatePath,stat=fs.stat}={}){
 if(typeof file!=='function'||typeof folder?.run!=='function'||typeof validatePath!=='function')throw TypeError('Local path handlers required');
 return async function open(a){
  if(!a||!['file','folder','auto'].includes(a.target))throw Error('파일 또는 폴더 요청이 아닙니다.');
  let target=a.target;
  if(target==='auto'){
   const info=await stat(validatePath(a.filePath));
   if(info.isDirectory())target='folder';else if(info.isFile())target='file';else throw Error('일반 파일 또는 폴더가 아닙니다.');
  }
  return target==='folder'?folder.run({...a,target}):file({...a,target});
 };
}
module.exports={createFolderActions,createLocalPathActions,nativeRequest,helperPath,folderStatError};
