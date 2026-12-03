'use strict';
const fs=require('node:fs/promises');
const winpath=require('node:path').win32;

// Windows shell owns file associations; never select an application by extension.
function validatePath(value){
 if(typeof value!=='string'||!value||/[\x00-\x1f\x7f]/.test(value))throw Error('올바른 파일 경로를 지정하세요.');
 const drive=/^[a-z]:[\\/]/i.test(value);
 const unc=/^[\\/]{2}[^\\/]+[\\/][^\\/]+(?:[\\/]|$)/.test(value);
 if(!winpath.isAbsolute(value)||(!drive&&!unc)||/^[\\/]{2}[.?][\\/]/.test(value))throw Error('완전한 Windows 파일 경로를 지정하세요.');
 return value;
}
function createFileOpener({shell,stat=fs.stat,platform=process.platform}={}){
 if(typeof shell?.openPath!=='function'||typeof stat!=='function')throw TypeError('File opener requires Electron shell and file stat');
 return async function openFile(request){
  if(platform!=='win32')throw Error('Windows에서만 지원합니다.');
  if(!request||typeof request!=='object'||!['file','auto'].includes(request.target))throw Error('파일 열기 요청이 아닙니다.');
  const file=validatePath(request.filePath);
  if(request.args!=null&&(typeof request.args!=='string'||request.args.trim()))throw Error('파일 열기에는 프로그램 실행 인수를 지정할 수 없습니다.');
  const info=await stat(file);
  if(!info.isFile())throw Error('선택한 경로가 일반 파일이 아닙니다.');
  const failure=await shell.openPath(file);
  if(typeof failure!=='string')throw Error('Windows 파일 열기 응답을 확인할 수 없습니다.');
  if(failure)throw Error(failure);
  return true;
 };
}
module.exports={createFileOpener,validatePath};
