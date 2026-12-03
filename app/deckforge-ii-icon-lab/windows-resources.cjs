'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{pathToFileURL}=require('node:url');
function createResources({validatePath,getFileIcon,readShortcut,stat=fs.stat,platform=process.platform}={}){
 if(typeof validatePath!=='function')throw TypeError('Path validator required');
 async function existing(value){
  if(platform!=='win32')throw Error('Windows에서만 지원합니다.');
  const file=validatePath(value);if(!(await stat(file)).isFile())throw Error('일반 파일을 지정하세요.');return file;
 }
 async function inspect(value){
  const filePath=await existing(value),extension=path.win32.extname(filePath).toLowerCase();
  let targetPath=filePath;
  if(extension==='.lnk'){
   if(typeof readShortcut!=='function')throw Error('바로가기 해석 불가');
   targetPath=await existing(readShortcut(filePath).target);
  }
  if(!['.lnk','.exe'].includes(extension)||path.win32.extname(targetPath).toLowerCase()!=='.exe')throw Error('프로그램 실행 파일 또는 바로가기를 지정하세요.');
  if(typeof getFileIcon!=='function')throw Error('아이콘 조회 기능 미연결');
  const image=await getFileIcon(filePath,{size:'large'});
  if(!image||image.isEmpty())throw Error('프로그램 아이콘을 확인할 수 없습니다.');
  const iconDataUrl=image.toDataURL();
  if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(iconDataUrl))throw Error('아이콘 PNG 응답 오류');
  return {filePath,targetPath,displayName:path.win32.parse(filePath).name,iconDataUrl};
 }
 async function audioUrl(a){return pathToFileURL(await existing(a?.filePath),{windows:true}).href;}
 return {inspect,audioUrl};
}
module.exports={createResources};
