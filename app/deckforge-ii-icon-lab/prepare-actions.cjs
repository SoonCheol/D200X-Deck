'use strict';
// Reuse selected existing Windows action handlers verbatim. Never load the
// old app main process, native SDK, USB transport, updater or plugin host.
const fs=require('node:fs'),path=require('node:path');
module.exports=(src,out)=>{
 const ed=path.join(out,'editor');
 fs.copyFileSync(path.join(__dirname,'audio-input.cjs'),path.join(ed,'audio-input.cjs'));
 for(const n of ['windows-args.cjs','folder-helper.cjs','app-focus.cjs','app-control.ps1','folder-control-helper.cs','app-focus-helper.cs','build-folder-helper.cjs','build-app-focus-helper.cjs']){
  fs.copyFileSync(path.join(src,n),path.join(ed,n));
 }
 const s=fs.readFileSync(path.join(src,'main.cjs'),'utf8').replace(/\r\n/g,'\n');
 function span(a,b){const i=s.indexOf(a),j=s.indexOf(b,i+1);if(i<0||j<0)throw Error('Windows action anchor: '+a);return s.slice(i,j);}
 const chunks=[
 span("ipcMain.handle('d200x:open-website'", "ipcMain.handle('d200x:sleep-display'"),
 span("async function runCloseControl(", "// Exact EXE / AppID window lookup"),
 span("function appFocusSpec(", "ipcMain.handle('d200x:fusion-escape'"),
 span("const D200X_SHORTCUTS=", "// Prefer the requested 256px"),
 span("async function extractLargeApplicationIcon(","const APP_ID_PREFIX="),
 span("const APP_ID_PREFIX=", "async function inspectStartApplication("),
 span("let folderControlTail=", "// One shared last-used directory")
 ];
 // Adapt only the isolated program launch: bare EXE starts in its own working directory.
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
 const header="'use strict';\nconst {app,clipboard,shell,nativeImage}=require('electron');\nconst fs=require('node:fs'),path=require('node:path'),http=require('node:http'),https=require('node:https');\nconst {pathToFileURL}=require('node:url');\nconst {randomUUID}=require('node:crypto');\nconst {execFile,spawn}=require('node:child_process');\nconst execFileAsync=require('node:util').promisify(execFile);\nconst DeckHotkeys=require('./hotkey-keys.js');\nconst {parseWindowsArgs}=require('./windows-args.cjs');\nconst {runFolderHelper}=require('./folder-helper.cjs');\nconst {runAppFocus,focusOrLaunch,createAppLaunchQueue}=require('./app-focus.cjs');\nmodule.exports=function(window,log){\nconst handlers=new Map();const ipcMain={handle:(name,fn)=>handlers.set(name,fn)};\nconst linkInput=id=>id;\nconst aiEvidence={helper:record=>log('folder-control',record)};\nconst writeAppControlLog=async record=>log('app-control',record);\n";
 const footer="\nipcMain.handle('d200x:send-hotkey',async(event,args)=>{if(event.sender!==window.webContents)throw Error('허용되지 않은 호출');const parsed=parseWindowsHotkey(args?.keys);if(!parsed)throw Error('지원하지 않는 단축키 형식');const {inserted,expected}=await emitVerifiedWindowsHotkey(parsed);if(inserted!==expected)throw Error('Windows 입력 삽입 개수 불일치');return true;});\nreturn async(name,args)=>{const fn=handlers.get('d200x:'+name);if(!fn)throw Error('미지원 기본 액션: '+name);const start=performance.now();log('action-request',{name});try{const result=await fn({sender:window.webContents},args);log('action-result',{name,ok:result!==false,ms:performance.now()-start});return result;}catch(e){log('action-error',{name,message:String(e.message||e),ms:performance.now()-start});throw e;}};\n};\n";
 // II-only audio acceleration; preserve the shared validator, zoom and I source.
 const adjustment=chunks[0];
 const marker="  const key = args.target === 'zoom-reset'";
 if(adjustment.split(marker).length!==2)throw Error('Audio adjustment integration anchor missing');
 chunks[0]=adjustment.replace(marker,"  if(args.target==='volume'||args.target==='mute')return audioInput.adjust(args);\n"+marker);
 const audioHeader="\nconst audioInput=require('./audio-input.cjs').createAudioInput();\nif(process.platform==='win32')void audioInput.warm().catch(e=>log('audio-input-warm-error',{message:String(e.message||e)}));\n";
 const generated=header+audioHeader+chunks.join('\n')+footer.replace('return async(name,args)=>','const run=async(name,args)=>').replace('\n};\n','\nrun.close=()=>audioInput.close();return run;\n};\n');
 new (require('node:vm').Script)(generated,{filename:'lab-windows-actions.cjs'});
 fs.writeFileSync(path.join(ed,'lab-windows-actions.cjs'),generated);
};
