'use strict';
const path=require('node:path');
const fs=require('node:fs/promises');
const nativeHttp=require('node:http'),nativeHttps=require('node:https');
const {spawn:spawnProcess}=require('node:child_process');
const INPUT=new Set(['adjust-windows','scroll-windows','edit-history','switch-windows','send-hotkey','system-shortcut','media-control','type-text','paste-text']);
const APPS=new Set(['open-application','close-local-app','open-terminal']);
function createWebsiteAction({shell,validatePath=value=>value,stat=fs.stat,http=nativeHttp,https=nativeHttps,spawn=spawnProcess}={}){
 return async function openWebsite(args){
  if(!args||!['default','get','choose'].includes(args.mode)||typeof args.url!=='string'||args.url.length>2048||/[\x00-\x1f\x7f]/.test(args.url))
   throw Error('지원하지 않는 웹사이트 열기 방식입니다.');
  let url;
  try{url=new URL(args.url.trim());}catch{throw Error('올바른 URL을 입력하세요.');}
  if(!['http:','https:'].includes(url.protocol)||!url.hostname||url.username||url.password)
   throw Error('HTTP 또는 HTTPS 웹사이트 주소만 지원합니다.');
  if(args.mode==='get'){
   // Preserve the existing socket timeout, status handling and no redirect follow.
   await new Promise((resolve,reject)=>{
    const request=(url.protocol==='https:'?https:http).get(url,{timeout:6000},response=>{
     response.resume();
     if((response.statusCode||0)>=400)reject(Error('HTTP 상태 '+response.statusCode));
     else resolve(true);
    });
    request.on('timeout',()=>request.destroy(Error('요청 시간 초과')));
    request.on('error',reject);
   });
  }else if(args.mode==='choose'){
   const browserPath=args.browserPath;
   if(typeof browserPath!=='string'||browserPath.length>4096||!path.win32.isAbsolute(browserPath)||!/\.exe$/i.test(browserPath)||/[\x00-\x1f\x7f]/.test(browserPath))
    throw Error('브라우저 실행 파일(.exe)을 먼저 선택하세요.');
   if(!(await stat(validatePath(browserPath))).isFile())throw Error('브라우저 실행 파일을 찾을 수 없습니다.');
   const child=spawn(browserPath,[url.href],{detached:true,stdio:'ignore',windowsHide:false});
   await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
   child.unref();
  }else await shell.openExternal(url.href);
  return true;
 };
}
function createDispatcher({input,apps,openLocal,openWebsite,resources,inspectDroppedTarget,diagnostic=()=>{},platform=process.platform,now=()=>performance.now()}={}){
 let closed=false;
 const requireOpen=()=>{if(closed)throw Error('기본 액션 실행부 종료됨');};
 async function run(name,args){
  const start=now();diagnostic('action-request',{name});
  try{
   requireOpen();let result;
   if(INPUT.has(name)){
    if(platform!=='win32')throw Error('Windows에서만 지원합니다.');
    result=await input.run(name,args);
   }else if(APPS.has(name))result=await apps.run(name,args);
   else if(name==='open-local-path')result=await openLocal(args);
   else if(name==='open-website')result=await openWebsite(args);
   else if(name==='inspect-app-file')result=await resources.inspect(args);
   else if(name==='audio-file-url')result=await resources.audioUrl(args);
   else if(name==='inspect-dropped-target')result=await inspectDroppedTarget(args);
   else throw Error('미지원 기본 액션: '+name);
   diagnostic('action-result',{name,ok:result!==false,ms:now()-start});return result;
  }catch(error){diagnostic('action-error',{name,message:String(error.message||error),ms:now()-start});throw error;}
 }
 run.warm=()=>{requireOpen();return input.warm();};
 run.probe=()=>{requireOpen();return input.probe();};
 run.close=()=>{if(!closed){closed=true;return input.close();}};
 return run;
}
module.exports={createDispatcher,createWebsiteAction};
