'use strict';
const path=require('node:path'),fs=require('node:fs/promises'),{spawn}=require('node:child_process');
function createWebsiteAction({shell,validatePath,stat=fs.stat,fetcher=globalThis.fetch,launch=spawn}={}){
 return async function openWebsite(a){
  if(typeof a?.url!=='string')throw Error('웹 주소를 지정하세요.');
  const url=new URL(a.url);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('HTTP/HTTPS 웹 주소만 지원합니다.');
  if(a.mode==='get'){
   const response=await fetcher(url.href,{method:'GET',signal:AbortSignal.timeout(15000)});
   const ok=response.ok,status=response.status;await response.body?.cancel();
   if(!ok)throw Error('HTTP '+status);return true;
  }
  if(a.mode==='default'){await shell.openExternal(url.href);return true;}
  if(a.mode==='browser'){
   const exe=validatePath(a.browserPath);
   if(!/\.exe$/i.test(exe)||!(await stat(exe)).isFile())throw Error('브라우저 실행 파일을 지정하세요.');
   await new Promise((resolve,reject)=>{
    const child=launch(exe,[url.href],{shell:false,cwd:path.win32.dirname(exe),windowsHide:true,detached:true,stdio:'ignore'});
    child.once('error',reject);child.once('spawn',()=>{child.unref();resolve();});
   });return true;
  }
  throw Error('확인되지 않은 웹 실행 방식: '+String(a.mode));
 };
}
function createDispatcher({input,apps,openLocal,openWebsite,resources}={}){
 if(!input||!apps||typeof openLocal!=='function'||typeof openWebsite!=='function')throw TypeError('Independent action handlers required');
 let closed=false;
 async function run(name,args){
  if(closed)throw Error('기본 액션 실행부 종료됨');
  if(name==='inspect-app-file'&&resources){if(typeof args!=='string')throw Error('잘못된 프로그램 경로');return resources.inspect(args);}
  if(typeof name!=='string'||!args||typeof args!=='object'||Array.isArray(args))throw Error('잘못된 기본 액션 요청');
  if(input.has(name))return input.run(name,args);
  if(apps.has(name))return apps.run(name,args);
  if(name==='open-local-path')return openLocal(args);
  if(name==='open-website')return openWebsite(args);
  if(name==='audio-file-url'&&resources)return resources.audioUrl(args);
  throw Error('아직 연결되지 않은 기본 액션: '+name);
 }
 run.warm=()=>{if(closed)throw Error('기본 액션 실행부 종료됨');return input.warm();};
 run.probe=()=>{if(closed)throw Error('기본 액션 실행부 종료됨');return input.probe();};
 run.close=()=>{if(!closed){closed=true;input.close();}};
 return run;
}
function createWindowsActions({shell,clipboard,app}={}){
 const {createFileOpener,validatePath}=require('./windows-file-open.cjs');
 const {createFolderActions,createLocalPathActions}=require('./windows-folder.cjs');
 const {createProgramActions}=require('./windows-program.cjs');
 const {createAppActions}=require('./windows-registered-app.cjs');
 const {createInputActions}=require('./windows-input.cjs');
 const {resolveHotkey}=require('./hotkeys-ii.cjs');
 const input=createInputActions({resolveHotkey,clipboard});
 const apps=createAppActions({program:createProgramActions({shell})});
 const openLocal=createLocalPathActions({validatePath,file:createFileOpener({shell}),folder:createFolderActions({validatePath})});
 const {createResources}=require('./windows-resources.cjs');
 const resources=createResources({validatePath,getFileIcon:app?.getFileIcon?.bind(app),readShortcut:shell?.readShortcutLink?.bind(shell)});
 return createDispatcher({input,apps,openLocal,openWebsite:createWebsiteAction({shell,validatePath}),resources});
}
module.exports={createDispatcher,createWindowsActions,createWebsiteAction};
