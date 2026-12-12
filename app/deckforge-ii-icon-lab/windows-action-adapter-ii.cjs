'use strict';
// II-owned residual execution adapter. Do not widen the independent native
// modules' validation/queue/cancellation contracts. Shell launches and raw
// native program requests intentionally remain distinct.
const path=require('node:path');
const fs=require('node:fs/promises');
const {randomUUID}=require('node:crypto');
const {spawn,execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {parseWindowsArgs}=require('./windows-args-ii.cjs');
const {createFileOpener,validatePath}=require('./windows-file-open.cjs');
const {createFolderActions,folderStatError}=require('./windows-folder.cjs');
const {createResources,createWindowsResourceProviders}=require('./windows-resources.cjs');
const {createProgramActions}=require('./windows-program.cjs');
const {createRegisteredActions,createAppActions}=require('./windows-registered-app.cjs');
const {createDispatcher,createWebsiteAction}=require('./windows-dispatch.cjs');
const win=path.win32;
const APP_PREFIX='shell:AppsFolder\\';
const APP_FILE=/\.(?:exe|lnk|bat|cmd)$/i;
const SPECIAL_FILE=/\.(?:exe|lnk|url|com|bat|cmd|msi|msp|appref-ms|ps1|scr|cpl)$/i;
const START_APP_SCRIPT="$ErrorActionPreference='Stop'\n$entry=Get-StartApps | Where-Object { [string]::Equals($_.AppID,$env:II_START_APP_ID,[StringComparison]::OrdinalIgnoreCase) } | Select-Object -First 1\nif($null -eq $entry){throw 'Start menu application not found'}\n$png=''\ntry {\n Add-Type -AssemblyName WindowsBase,PresentationCore\n Add-Type -TypeDefinition @'\nusing System;\nusing System.Runtime.InteropServices;\n[StructLayout(LayoutKind.Sequential)]\npublic struct IIImageSize { public int Width; public int Height; }\n[ComImport, Guid(\"bcc18b79-ba16-442f-80c4-8a59c30c463b\"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]\npublic interface IIImageFactory {\n [PreserveSig] int GetImage(IIImageSize size, uint flags, out IntPtr image);\n}\npublic static class IIStartIcon {\n [DllImport(\"shell32.dll\", CharSet=CharSet.Unicode, ExactSpelling=true)]\n static extern int SHCreateItemFromParsingName(string name, IntPtr binding, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IIImageFactory item);\n [DllImport(\"gdi32.dll\")] public static extern bool DeleteObject(IntPtr value);\n public static IntPtr Read(string appId) {\n  Guid iid=typeof(IIImageFactory).GUID;\n  IIImageFactory item;\n  Marshal.ThrowExceptionForHR(SHCreateItemFromParsingName(\"shell:AppsFolder\\\\\"+appId,IntPtr.Zero,ref iid,out item));\n  try {\n   IntPtr image;\n   int hr=item.GetImage(new IIImageSize { Width=256, Height=256 },4,out image);\n   if(hr<0) { if(image!=IntPtr.Zero) DeleteObject(image); Marshal.ThrowExceptionForHR(hr); }\n   return image;\n  } finally { Marshal.ReleaseComObject(item); }\n }\n}\n'@\n $image=[IIStartIcon]::Read($entry.AppID)\n try {\n  if($image -ne [IntPtr]::Zero){\n   $source=[System.Windows.Interop.Imaging]::CreateBitmapSourceFromHBitmap($image,[IntPtr]::Zero,[System.Windows.Int32Rect]::Empty,[System.Windows.Media.Imaging.BitmapSizeOptions]::FromEmptyOptions())\n   $writer=New-Object System.Windows.Media.Imaging.PngBitmapEncoder\n   $writer.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($source))\n   $buffer=New-Object System.IO.MemoryStream\n   try { $writer.Save($buffer); $png=[Convert]::ToBase64String($buffer.ToArray()) } finally { $buffer.Dispose() }\n  }\n } finally { if($image -ne [IntPtr]::Zero){ [void][IIStartIcon]::DeleteObject($image) } }\n} catch {}\n$json=ConvertTo-Json -Compress -InputObject @{name=[string]$entry.Name;icon=$png}\n[Console]::Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)))";
const KNOWN_FOLDER_SCRIPT="$ErrorActionPreference='Stop'\nAdd-Type -TypeDefinition @'\nusing System;\nusing System.Runtime.InteropServices;\npublic static class IIKnownFolder {\n [DllImport(\"shell32.dll\", ExactSpelling=true)]\n static extern int SHGetKnownFolderPath(ref Guid folderId,uint flags,IntPtr token,out IntPtr result);\n public static string PathFor(string id) {\n  Guid folderId=new Guid(id);\n  IntPtr result=IntPtr.Zero;\n  try {\n   int hr=SHGetKnownFolderPath(ref folderId,0,IntPtr.Zero,out result);\n   Marshal.ThrowExceptionForHR(hr);\n   return Marshal.PtrToStringUni(result);\n  } finally { Marshal.FreeCoTaskMem(result); }\n }\n}\n'@\n$directory=[IIKnownFolder]::PathFor($env:II_KNOWN_FOLDER_ID)\n[Console]::Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($directory)))";
// APIs: Microsoft SHCreateItemFromParsingName, IShellItemImageFactory::GetImage,
// SHGetKnownFolderPath. These providers run only for explicit drop inspection.
function absolutePath(value,message){
 if(typeof value!=='string'||value.length>4096||/[\x00-\x1f\x7f]/.test(value)||!win.isAbsolute(value))throw Error(message);
 return value;
}
function localPath(value){return absolutePath(value,'올바른 Windows 파일 경로를 지정하세요.');}
function startId(value){
 // Preserve the drop inspector's pre-existing policy, not the stricter
 // registered execution module's validation. That module rechecks launches.
 if(typeof value!=='string'||!value.trim()||value.length>512||/[\x00-\x1f\x7f\\/:"]/.test(value)||value==='.'||value==='..')throw Error('올바른 시작 메뉴 AppID가 아닙니다.');
 return value;
}
function knownFolderParts(value){
 if(typeof value!=='string')return null;
 const m=/^(\{[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\})\\(.+)$/i.exec(value);
 if(!m)return null;
 if(value.length>4096||m[2].split('\\').some(part=>!part||part==='.'||part==='..'||/[\x00-\x1f\x7f/:*?"<>|]/.test(part)||/[. ]$/.test(part)))throw Error('올바른 시작 메뉴 폴더 경로가 아닙니다.');
 return {id:m[1],relative:m[2]};
}
function createActionAdapter({app,shell,apps,resources,folder,diagnostic=()=>{},platform=process.platform,env=process.env,pid=process.pid,stat=fs.stat,mkdir=fs.mkdir,appendFile=fs.appendFile,execute=spawn,execFileAsync=promisify(execFile),uuid=randomUUID,now=()=>new Date(),fileOpener=createFileOpener}={}){
 const appLog=async record=>diagnostic('app-control',record);
 const spawnDetached=async (file,argv,opts)=>{
  const child=execute(file,argv,opts);
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
  child.unref();return true;
 };
 const requireWindows=()=>{if(platform!=='win32')throw Error('Windows에서만 지원합니다.');};
 const powershell=async(script,variables,{sta=false,timeout,maxBuffer})=>{
  const {stdout}=await execFileAsync('powershell.exe',['-NoProfile','-NonInteractive',...(sta?['-STA']:[]),'-Command',script],{windowsHide:true,timeout,maxBuffer,env:{...env,...variables}});
  return Buffer.from(String(stdout).trim(),'base64').toString('utf8');
 };
 async function inspectStart(id){
  requireWindows();startId(id);
  const info=JSON.parse(await powershell(START_APP_SCRIPT,{II_START_APP_ID:id},{sta:true,timeout:20000,maxBuffer:4*1024*1024}));
  if(typeof info.name!=='string'||!info.name.trim())throw Error('시작 메뉴 앱을 찾지 못했습니다.');
  return {kind:'appid',path:APP_PREFIX+id,name:info.name.slice(0,256),icon:info.icon?'data:image/png;base64,'+info.icon:''};
 }
 async function knownPath(value){
  const parts=knownFolderParts(value);if(!parts)return null;
  requireWindows();
  const root=localPath(await powershell(KNOWN_FOLDER_SCRIPT,{II_KNOWN_FOLDER_ID:parts.id},{timeout:8000,maxBuffer:32768}));
  return localPath(win.join(root,parts.relative));
 }
 async function iconFor(file){
  try{const image=await app.getFileIcon(file,{size:'large'});if(image&&!image.isEmpty())return 'data:image/png;base64,'+image.toPNG().toString('base64');}catch{}
  return '';
 }
 async function inspectDroppedTarget(a){
  const requested=a?.filePath,virtual=a?.allowAppId===true?await knownPath(requested):null;
  if(virtual||(typeof requested==='string'&&win.isAbsolute(requested))){
   const file=localPath(virtual||requested),info=await stat(file);
   if(info.isDirectory())return {kind:'folder',path:file,name:win.basename(file)||file,icon:await iconFor(file)};
   if(!info.isFile())throw Error('일반 파일 또는 폴더가 아닙니다.');
   if(APP_FILE.test(file))return {...await resources.inspect(file),kind:'file'};
   return {kind:'document',path:file,name:win.basename(file),icon:await iconFor(file)};
  }
  if(a?.allowAppId===true)return inspectStart(requested);
  throw Error('실행 파일, 바로가기 또는 폴더를 드래그하세요.');
 }
 async function folderLog(record){
  diagnostic('folder-control',record);
  try{
   const directory=path.join(app.getPath('userData'),'diagnostics');
   await mkdir(directory,{recursive:true});
   await appendFile(path.join(directory,'folder-control-'+now().toISOString().slice(0,10)+'.jsonl'),JSON.stringify({at:now().toISOString(),...record})+'\n','utf8');
  }catch(error){console.warn('DeckForge folder control diagnostic:',error.message);}
 }
 async function launchFolder(file,alwaysNewWindow,foreground){
  const record={traceId:uuid(),version:app.getVersion(),mainPid:pid,path:file,alwaysNewWindow,foreground,mode:alwaysNewWindow?'new':'reuse'};
  await folderLog({...record,stage:'request'});
  try{
   const result=await folder.run({filePath:file,target:'folder',alwaysNewWindow,foreground,onDiagnostic:info=>folderLog({...record,stage:'native-trace',...info})});
   await folderLog({...record,stage:'helper-result',result});
   return result;
  }catch(error){await folderLog({...record,stage:'error',error:String(error.message||error)});throw error;}
 }
 const shellOpen=async file=>{const error=await shell.openPath(file);if(error)throw Error(error);return true;};
 const programSpawn=(file,argv)=>spawnDetached(file,argv,{cwd:win.dirname(file),detached:true,stdio:'ignore',windowsHide:false,shell:false});
 async function openLocalPath(a,ordinaryFileAction=false){
  const file=a?.filePath,target=a?.target;
  if(target==='appid'){
   if(platform!=='win32'||typeof file!=='string'||!file.startsWith(APP_PREFIX)||String(a?.args||'').trim())throw Error('올바른 시작 메뉴 앱 실행 요청이 아닙니다.');
   const id=startId(file.slice(APP_PREFIX.length));
   return spawnDetached(win.join(env.SystemRoot||'C:\\Windows','explorer.exe'),[APP_PREFIX+id],{detached:true,stdio:'ignore',shell:false});
  }
  const pathError='올바른 Windows 파일/폴더 경로를 선택하세요.';
  if(!['file','folder','auto'].includes(target))throw Error(pathError);
  absolutePath(file,pathError);
  let info;try{info=await stat(file);}catch(error){if(target==='folder')throw folderStatError(error,file);throw error;}
  if((target==='file'&&!info.isFile())||(target==='folder'&&!info.isDirectory()))throw Error('선택한 파일/폴더 유형이 일치하지 않습니다.');
  const extra=String(a?.args||'');
  if(!extra.trim()){
   if(platform==='win32'&&target==='folder')return launchFolder(file,a.alwaysNewWindow===true,a.foreground!==false);
   if(platform==='win32'&&target==='file'&&/\.exe$/i.test(file)){
    try{return await programSpawn(file,[]);}catch(error){if(!['EACCES','EPERM','UNKNOWN'].includes(error.code))throw error;}
   }
   if(ordinaryFileAction&&platform==='win32'&&info.isFile()&&['file','auto'].includes(target)&&!SPECIAL_FILE.test(file))
    return fileOpener({shell,stat:async()=>info,platform})({filePath:file,target,args:extra});
   return shellOpen(file);
  }
  let executable=file,saved='';
  if(/\.lnk$/i.test(file)){
   const link=shell.readShortcutLink(file);executable=localPath(link.target);saved=String(link.args||'');
  }
  if(!/\.exe$/i.test(executable))throw Error('명령줄 인수는 EXE 프로그램에만 지정할 수 있습니다.');
  return programSpawn(executable,[...parseWindowsArgs(saved),...parseWindowsArgs(extra)]);
 }
 async function openLocal(a){
  if(a?.target==='folder'){try{return await openLocalPath(a,true);}catch(error){throw Error('폴더 열기 실패: '+String(error.message||error));}}
  return openLocalPath(a,true);
 }
 async function openApplication(a){
  if(platform!=='win32'||!['file','appid'].includes(a?.target)||typeof a?.filePath!=='string')throw Error('올바른 프로그램 창 활성화 요청이 아닙니다.');
  if(a.target==='appid'||/\.(exe|lnk)$/i.test(a.filePath))return apps.run('open-application',a);
  const foreground=a.foreground!==false,preventDuplicate=a.preventDuplicate!==false,traceId=uuid();
  const note=(stage,result)=>appLog({traceId,stage,version:app.getVersion(),spec:null,foreground,result});
  if(preventDuplicate){
   await note('launch-error',{status:'error',reason:'unsupported-focus-spec'});
   throw Error('중복 실행 방지는 EXE 또는 등록된 프로그램에서만 지원합니다. 옵션을 해제하고 실행하세요.');
  }
  try{
   const result=await openLocalPath(a);
   await note('launch-request-result',{status:result===false?'launch-returned-false':'launch-requested',ok:result!==false});
   return result;
  }catch(error){await note('launch-error',{status:'error',reason:'shell-request-failed'});throw error;}
 }
 async function closeApplication(a){
  const filePath=a?.filePath;
  const traceId=typeof a?.trace?.id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(a.trace.id)?a.trace.id:uuid();
  const mode=a?.force===true?'Force':'Close';
  await appLog({traceId,stage:'ipc-request',version:app.getVersion(),mainPid:pid,force:a?.force,mode,filePath,trace:a?.trace||null});
  try{
   if(typeof filePath!=='string'||typeof a.force!=='boolean')throw Error('잘못된 종료 요청입니다.');
   if(filePath.startsWith(APP_PREFIX))startId(filePath.slice(APP_PREFIX.length));
   else if(filePath.length>4096)throw Error('닫을 Windows 실행 파일(.exe)을 지정하세요.');
   requireWindows();
   const ok=await apps.run('close-local-app',a);
   await appLog({traceId,stage:'ipc-result',mode,ok});return ok;
  }catch(error){await appLog({traceId,stage:'ipc-result',mode,ok:false,error:String(error.message||error)});throw error;}
 }
 const runApp=(name,a)=>{
  if(name==='open-application')return openApplication(a);
  if(name==='close-local-app')return closeApplication(a);
  if(name==='open-terminal')return apps.run(name,a);
  throw Error('미지원 기본 액션: '+name);
 };
 return {openLocal,openLocalPath,runApp,inspectDroppedTarget,resources};
}
// The main process already verifies the renderer sender. The old generated
// IPC map used only a synthetic sender. Preserve its window guard at entry.
function createWindowsActions(window,log,deps={}){
 const electron=deps.electron||require('electron');
 const {app,clipboard,shell,nativeImage}=electron;
 const platform=deps.platform??process.platform;
 const input=deps.input||require('./editor/windows-input.cjs').createInputActions({resolveHotkey:require('./hotkeys-ii.cjs').resolveHotkey,clipboard});
 const resources=deps.resources||createResources({validatePath:localPath,getFileIcon:(...a)=>app.getFileIcon(...a),readShortcut:p=>shell.readShortcutLink(p),...createWindowsResourceProviders({execFileAsync:promisify(execFile),nativeImage})});
 const apps=deps.apps||createAppActions({program:createProgramActions({shell,diagnostic:log}),registered:createRegisteredActions({diagnostic:info=>log('terminal-native-trace',info)})});
 const folder=deps.folder||createFolderActions({validatePath});
 const adapter=createActionAdapter({...deps,app,shell,apps,resources,folder,platform,diagnostic:log});
 const guarded=fn=>(...args)=>{if(!window||!window.webContents)throw Error('허용되지 않은 호출입니다.');return fn(...args);};
 const run=createDispatcher({platform,input,apps:{run:guarded(adapter.runApp)},openLocal:guarded(adapter.openLocal),openWebsite:createWebsiteAction({shell,validatePath:localPath}),resources:{inspect:guarded(a=>resources.inspect(a)),audioUrl:guarded(a=>resources.audioUrl(a))},inspectDroppedTarget:guarded(adapter.inspectDroppedTarget),diagnostic:log});
 // Only the trusted main-process POP callback uses these methods.
 run.capturePopForeground=guarded(()=>input.capturePopForeground());
 run.capturePopTarget=guarded(()=>input.capturePopTarget());
 run.readPopTargetApp=guarded(target=>input.readPopTargetApp(target));
 run.activatePopTarget=guarded((target,original,before)=>input.activatePopTarget(target,original,before));
 run.readPopForegroundApp=guarded(target=>input.readPopForegroundApp(target));
 run.sendPopHotkey=guarded((keys,target,before)=>input.sendPopHotkey(keys,target,before));
 run.sendPopText=guarded((text,enter,mode,target,before)=>input.sendPopText(text,enter,mode,target,before));
 if(platform==='win32')void run.warm().catch(e=>log('native-input-warm-error',{message:String(e.message||e)}));
 return run;
}
module.exports={createActionAdapter,createWindowsActions,localPath,startId,knownFolderParts};
