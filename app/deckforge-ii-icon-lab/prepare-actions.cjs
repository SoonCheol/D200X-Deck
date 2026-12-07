'use strict';
// Migration boundary: the independent II windows-input module owns all real-time input.
// Remaining non-input application/file helpers are legacy dependencies scheduled for removal.
// Do not add any legacy source spans or input handlers; AGENTS.md seals DeckForge I.
// A successful build is not evidence of a real-device timing test.
const fs=require('node:fs'),path=require('node:path');
module.exports=(src,out)=>{
 const ed=path.join(out,'editor');
 fs.copyFileSync(path.join(__dirname,'windows-input.cjs'),path.join(ed,'windows-input.cjs'));
 for(const n of ['windows-args.cjs']){
  fs.copyFileSync(path.join(src,n),path.join(ed,n));
 }
 const s=fs.readFileSync(path.join(src,'main.cjs'),'utf8').replace(/\r\n/g,'\n');
 function span(a,b){const i=s.indexOf(a),j=s.indexOf(b,i+1);if(i<0||j<0)throw Error('Windows action anchor: '+a);return s.slice(i,j);}
 const chunks=[
 span("ipcMain.handle('d200x:open-website'", "// Only fixed, built-in Win32 media/zoom key codes"),
 span("ipcMain.handle('d200x:close-local-app'", "ipcMain.handle('d200x:paste-text'"),
 "ipcMain.handle('d200x:open-terminal',async(event,args)=>{\n  if(!window||event.sender!==window.webContents)throw Error('허용되지 않은 호출입니다.');\n  return iiApp.run('open-terminal',args);\n});\n",
 span("function requireLocalWindowsPath(", "// Prefer the requested 256px"),
 "async function inspectWindowsApplication(filePath){return iiResources.inspect(filePath);}\nipcMain.handle('d200x:inspect-app-file',async(event,filePath)=>{if(!window||event.sender!==window.webContents)throw Error('허용되지 않은 호출입니다.');return inspectWindowsApplication(filePath);});\n",
 span("const APP_ID_PREFIX=", "// Dedicated folder control; do not reuse process-based app focus"),
 span("async function writeFolderControlLog(", "async function runFolderControl(")+
 `async function queueFolderControl(filePath,alwaysNewWindow,foreground=true,inputId){
  const traceId=linkInput(randomUUID(),inputId);
  const record={traceId,version:app.getVersion(),mainPid:process.pid,path:filePath,alwaysNewWindow,foreground,mode:alwaysNewWindow?'new':'reuse'};
  await writeFolderControlLog({...record,stage:'request'});
  try{
    const result=await iiFolder.run({filePath,target:'folder',alwaysNewWindow,foreground,onDiagnostic:info=>writeFolderControlLog({...record,stage:'native-trace',...info})});
    await writeFolderControlLog({...record,stage:'helper-result',result});
    return result;
  }catch(error){
    await writeFolderControlLog({...record,stage:'error',error:String(error.message||error)});
    throw error;
  }
 }
 `+span("async function openLocalPath(args){", "// One shared last-used directory")
 ];
 // Replace the existing audio resource endpoint only; other handlers stay intact.
 const audioAnchor="ipcMain.handle('d200x:audio-file-url',async(event,args)=>{\n  if(!window||event.sender!==window.webContents)throw new Error('허용되지 않은 호출입니다.');\n  const filePath=args?.filePath;\n  if(typeof filePath!=='string'||filePath.length>4096||!path.win32.isAbsolute(filePath)||\n      /[\\x00-\\x1f\\x7f]/.test(filePath))throw new Error('올바른 Windows 오디오 파일을 선택하세요.');\n  if(!/\\.(mp3|wav|flac|ogg|m4a|aac)$/i.test(filePath))throw new Error('지원하지 않는 오디오 파일 확장자입니다.');\n  const stat=await fs.promises.stat(filePath);\n  if(!stat.isFile())throw new Error('파일을 찾을 수 없습니다.');\n  return pathToFileURL(filePath).href;\n});";
 chunks[1]=replaceOnce(chunks[1],audioAnchor,"ipcMain.handle('d200x:audio-file-url',async(event,args)=>{\n  if(!window||event.sender!==window.webContents)throw new Error('허용되지 않은 호출입니다.');\n  return iiResources.audioUrl(args);\n});");
 // Extend only the restored dropped-target inspector to accept ordinary files.
 const inspectIndex=chunks.length-2;
 const inspectAnchor="    return {...await inspectWindowsApplication(requested),kind:'file'};";
 if(chunks[inspectIndex].split(inspectAnchor).length!==2)throw Error('Native drop inspection anchor missing');
 chunks[inspectIndex]=chunks[inspectIndex].replace(inspectAnchor,()=>[
  "    if(!stat.isFile())throw Error('일반 파일 또는 폴더가 아닙니다.');",
  "    if(/\\.(exe|lnk|bat|cmd)$/i.test(requested))return {...await inspectWindowsApplication(requested),kind:'file'};",
  "    let icon='';try{const image=await app.getFileIcon(requested,{size:'large'});if(image&&!image.isEmpty())icon='data:image/png;base64,'+image.toPNG().toString('base64');}catch{}",
  "    return {kind:'document',path:requested,name:path.win32.basename(requested),icon};"
 ].join('\n'));
 // Preserve the isolated program launch: bare EXE starts in its own working directory.
 const openPathIndex=chunks.length-1;
 const oldOpen='  if(!extra.trim()){\n    const error=await shell.openPath(filePath);';
 const newOpen=`  if(!extra.trim()&&process.platform==='win32'&&/\\.exe$/i.test(filePath)&&args.target==='file'){
    try{
      const child=spawn(filePath,[],{cwd:path.win32.dirname(filePath),detached:true,stdio:'ignore',windowsHide:false,shell:false});
      await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
      child.unref();return true;
    }catch(error){
      // Shell launch preserves elevation prompts for programs requiring it.
      if(!['EACCES','EPERM','UNKNOWN'].includes(error.code))throw error;
    }
  }
  if(!extra.trim()){
    const error=await shell.openPath(filePath);`;
 if(!chunks[openPathIndex].includes(oldOpen))throw Error('EXE launch integration anchor missing');
 chunks[openPathIndex]=chunks[openPathIndex].replace(oldOpen,newOpen);
 // Only the ordinary file action may enter the II file module. All application callers keep the old route.
 function replaceOnce(value,anchor,replacement){
  if(value.split(anchor).length!==2)throw Error('II file-open integration anchor missing or ambiguous: '+anchor);
  return value.replace(anchor,()=>replacement);
 }
 chunks[openPathIndex]=replaceOnce(chunks[openPathIndex],'async function openLocalPath(args){','async function openLocalPath(args,ordinaryFileAction=false){');
 chunks[openPathIndex]=replaceOnce(chunks[openPathIndex],"  if(!extra.trim()){\n    const error=await shell.openPath(filePath);",[
  "  if(!extra.trim()){",
  "    if(ordinaryFileAction&&process.platform==='win32'&&stat.isFile()&&['file','auto'].includes(args.target)&&!/\\.(?:exe|lnk|url|com|bat|cmd|msi|msp|appref-ms|ps1|scr|cpl)$/i.test(filePath)){",
  "      // Reuse the stat already obtained above; no second filesystem request or launch retry.",
  "      return createIIFileOpener({shell,stat:async()=>stat})({filePath,target:args.target,args:extra});",
  "    }",
  "    const error=await shell.openPath(filePath);"
 ].join('\n'));
 chunks[openPathIndex]=replaceOnce(chunks[openPathIndex],"  const stat=await fs.promises.stat(filePath);","  let stat;try{stat=await fs.promises.stat(filePath);}catch(error){if(args.target==='folder')throw iiFolderStatError(error,filePath);throw error;}");
 chunks[openPathIndex]=replaceOnce(chunks[openPathIndex],"  return openLocalPath(args);\n});","  if(args?.target==='folder'){try{return await openLocalPath(args,true);}catch(error){throw Error('폴더 열기 실패: '+String(error.message||error));}}\n  return openLocalPath(args,true);\n});");
 // Only EXE/shortcut program actions enter the independent native module; AppID and generic file routes are unchanged.
 chunks[openPathIndex]=replaceOnce(chunks[openPathIndex],"    throw new Error('올바른 프로그램 창 활성화 요청이 아닙니다.');\n  const foreground=args.foreground!==false,preventDuplicate=args.preventDuplicate!==false;","    throw new Error('올바른 프로그램 창 활성화 요청이 아닙니다.');\n  if((args.target==='file'&&/\\.(exe|lnk)$/i.test(args.filePath))||args.target==='appid')return iiApp.run('open-application',args);\n  const foreground=args.foreground!==false,preventDuplicate=args.preventDuplicate!==false;");
 chunks[1]=replaceOnce(chunks[1],"      if(filePath.length>4096||!path.win32.isAbsolute(filePath)||!/\\.exe$/i.test(filePath)||/[\\x00-\\x1f\\x7f]/.test(filePath))\n        throw new Error('닫을 Windows 실행 파일(.exe)을 지정하세요.');\n      if(!(await fs.promises.stat(filePath)).isFile())throw new Error('대상 실행 파일이 존재하지 않습니다.');","      if(filePath.length>4096)throw new Error('닫을 Windows 실행 파일(.exe)을 지정하세요.');\n      // Independent program module validates the full path, shortcut target and file identity.");
 chunks[1]=replaceOnce(chunks[1],"    const ok=await runCloseControl(filePath,args.force,traceId);","    const ok=await iiApp.run('close-local-app',args);");
 chunks[openPathIndex]=replaceOnce(chunks[openPathIndex],"  if(!foreground&&!preventDuplicate)return launchRequest();\n  try{spec=appFocusSpec(args.filePath,args.target);}\n  catch(error){await log('launch-error',{status:'error',reason:'invalid-focus-spec'});throw error;}\n  if(!spec){\n    // No reliable running-program identity for arbitrary scripts/documents.\n    if(preventDuplicate){\n      await log('launch-error',{status:'error',reason:'unsupported-focus-spec'});\n      throw Error('중복 실행 방지는 EXE 또는 등록된 프로그램에서만 지원합니다. 옵션을 해제하고 실행하세요.');\n    }\n    return launchRequest();\n  }\n  const launch=()=>focusOrLaunch({\n    foreground,preventDuplicate,\n    focus:(mode,exclude)=>inspectAppFocus(spec,mode,traceId,exclude),\n    launch:launchRequest,\n    record:(stage,result)=>stage==='launch-unconfirmed'?log(stage,result):undefined\n  });\n  return preventDuplicate?queueAppLaunch(spec.kind+':'+spec.target.toLowerCase(),launch):launch();","  if(preventDuplicate){\n    await log('launch-error',{status:'error',reason:'unsupported-focus-spec'});\n    throw Error('중복 실행 방지는 EXE 또는 등록된 프로그램에서만 지원합니다. 옵션을 해제하고 실행하세요.');\n  }\n  return launchRequest();");
 const header="'use strict';\nconst {app,clipboard,shell,nativeImage}=require('electron');\nconst fs=require('node:fs'),path=require('node:path'),http=require('node:http'),https=require('node:https');\nconst {pathToFileURL}=require('node:url');\nconst {randomUUID}=require('node:crypto');\nconst {execFile,spawn}=require('node:child_process');\nconst execFileAsync=require('node:util').promisify(execFile);\nconst hotkeysII=require('../hotkeys-ii.cjs');\nconst {parseWindowsArgs}=require('./windows-args.cjs');\nmodule.exports=function(window,log){\nconst handlers=new Map();const ipcMain={handle:(name,fn)=>handlers.set(name,fn)};\nconst linkInput=id=>id;\nconst aiEvidence={helper:record=>log('folder-control',record)};\nconst writeAppControlLog=async record=>log('app-control',record);\n";
 const inputHeader="\nconst input=require('./windows-input.cjs').createInputActions({resolveHotkey:value=>hotkeysII.resolveHotkey(value),clipboard});\nif(process.platform==='win32')void input.warm().catch(e=>log('native-input-warm-error',{message:String(e.message||e)}));\n";
 const footer="\nconst run=async(name,args)=>{const start=performance.now();log('action-request',{name});try{let result;if(input.has(name)){if(process.platform!=='win32')throw Error('Windows에서만 지원합니다.');result=await input.run(name,args);}else{const fn=handlers.get('d200x:'+name);if(!fn)throw Error('미지원 기본 액션: '+name);result=await fn({sender:window.webContents},args);}log('action-result',{name,ok:result!==false,ms:performance.now()-start});return result;}catch(e){log('action-error',{name,message:String(e.message||e),ms:performance.now()-start});throw e;}};\nrun.close=()=>input.close();run.probe=()=>input.probe();return run;\n};\n";
 const resourceHeader="const {createResources,createWindowsResourceProviders}=require('../windows-resources.cjs');\nconst iiResources=createResources({validatePath:requireLocalWindowsPath,getFileIcon:(...args)=>app.getFileIcon(...args),readShortcut:p=>shell.readShortcutLink(p),...createWindowsResourceProviders({execFileAsync,nativeImage})});\n";
 const generated=header+inputHeader+"const {createFileOpener:createIIFileOpener}=require('../windows-file-open.cjs');\n"+resourceHeader+"const iiPrograms=require('../windows-program.cjs').createProgramActions({shell,diagnostic:log});\nconst {createRegisteredActions,createAppActions}=require('../windows-registered-app.cjs');\nconst iiApp=createAppActions({program:iiPrograms,registered:createRegisteredActions({diagnostic:info=>log('terminal-native-trace',info)})});\nconst iiFolder=require('../windows-folder.cjs').createFolderActions({validatePath:require('../windows-file-open.cjs').validatePath});\nconst iiFolderStatError=require('../windows-folder.cjs').folderStatError;\n"+chunks.join('\n')+footer;
 if(/D200X(?:Key|Wheel|EditKey|SwitchKey|Unicode|VerifiedHotkey|SafeKey|PreviewKeys)\b/.test(generated))throw Error('Legacy real-time input implementation leaked into II');
 if(/(?:runAppFocus|runCloseControl|appFocusSpec|focusOrLaunch|queueAppLaunch|app-focus\.cjs|app-control\.ps1)/.test(generated))throw Error('Legacy program control leaked into II');
 if(/(?:runFolderHelper|folder-helper\.cjs|folder-control-helper|build-folder-helper)/.test(generated))throw Error('Legacy folder control leaked into II');
 new (require('node:vm').Script)(generated,{filename:'lab-windows-actions.cjs'});
 fs.writeFileSync(path.join(ed,'lab-windows-actions.cjs'),generated);
};
