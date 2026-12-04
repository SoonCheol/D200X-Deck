'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createProgramActions}=require('./windows-program.cjs');
const exe='C:\\Apps\\한글 App\\sample.exe';
const launch=(extra={})=>({filePath:exe,target:'file',...extra});
function fixture(overrides={}){
 const calls=[];
 const actions=createProgramActions({platform:'win32',stat:async()=>({isFile:()=>true}),realpath:async x=>x,ownExe:'C:\\II\\editor.exe',request:async p=>{calls.push(p);return p.mode==='open'?'STARTED':p.mode==='close'?'CLOSE_REQUESTED':'TERMINATED';},...overrides});
 return {run:actions.run,calls};
}
test('launch preserves raw arguments and executable directory',async()=>{const {run,calls}=fixture();assert.equal(await run('open-application',launch({args:'"a b" & x'})),true);assert.deepEqual(calls,[{file:exe,args:'"a b" & x',cwd:'C:\\Apps\\한글 App',mode:'open',foreground:true,preventDuplicate:true}]);});
test('explicit launch options',async()=>{const {run,calls}=fixture();await run('open-application',launch({foreground:false,preventDuplicate:false}));assert.equal(calls[0].foreground,false);assert.equal(calls[0].preventDuplicate,false);});
test('shortcut target, arguments and cwd',async()=>{const {run,calls}=fixture({shell:{readShortcutLink:()=>({target:exe,args:'--saved',cwd:'C:\\Work'})}});await run('open-application',launch({filePath:'C:\\Links\\app.lnk',args:'--extra'}));assert.equal(calls[0].file,exe);assert.equal(calls[0].args,'--saved --extra');assert.equal(calls[0].cwd,'C:\\Work');});
test('canonical executable path is used',async()=>{const {run,calls}=fixture({realpath:async x=>x===exe?'C:\\Real\\sample.exe':x});await run('open-application',launch());assert.equal(calls[0].file,'C:\\Real\\sample.exe');});
test('duplicate focused or present',async()=>{for(const foreground of [true,false]){const {run}=fixture({request:async()=>foreground?'FOCUSED':'PRESENT'});assert.equal(await run('open-application',launch({foreground})),true);}});
test('unknown focus status never retries',async()=>{let count=0;const {run}=fixture({request:async()=>{count++;return 'FOCUS_DENIED';}});await assert.rejects(run('open-application',launch()),/FOCUS_DENIED/);assert.equal(count,1);});
test('duplicate status not accepted when disabled',async()=>{const {run}=fixture({request:async()=> 'PRESENT'});await assert.rejects(run('open-application',launch({preventDuplicate:false})),/PRESENT/);});
test('normal close never forces',async()=>{const {run,calls}=fixture();assert.equal(await run('close-local-app',{filePath:exe,force:false}),true);assert.equal(calls[0].mode,'close');});
test('force explicitly requested',async()=>{const {run,calls}=fixture();assert.equal(await run('close-local-app',{filePath:exe,force:true}),true);assert.equal(calls[0].mode,'force');});
test('missing close target not success',async()=>{const {run}=fixture({request:async()=> 'NOT_FOUND'});await assert.rejects(run('close-local-app',{filePath:exe,force:false}),/NOT_FOUND/);});
test('normal close failure no force fallback',async()=>{let count=0;const {run}=fixture({request:async p=>{count++;assert.equal(p.mode,'close');throw Error('access denied');}});await assert.rejects(run('close-local-app',{filePath:exe,force:false}),/access denied/);assert.equal(count,1);});
test('reject invalid path and non-EXE',async()=>{const {run,calls}=fixture();for(const filePath of ['sample.exe','C:sample.exe','C:\\doc.txt','https://a.example','\\\\.\\device.exe'])await assert.rejects(run('open-application',launch({filePath})));assert.equal(calls.length,0);});
test('reject missing file and self executable',async()=>{const a=fixture({stat:async()=>{throw Error('missing');}});await assert.rejects(a.run('open-application',launch()),/missing/);const b=fixture({ownExe:exe});await assert.rejects(b.run('close-local-app',{filePath:exe,force:true}),/편집기/);assert.equal(b.calls.length,0);});
test('reject invalid options and registered app for now',async()=>{const {run,calls}=fixture();await assert.rejects(run('open-application',launch({foreground:'false'})));await assert.rejects(run('close-local-app',{filePath:exe,force:1}));await assert.rejects(run('open-application',launch({target:'appid'})));assert.equal(calls.length,0);});
test('same canonical target serializes launch and close',async()=>{let active=0,max=0;const {run}=fixture({request:async p=>{active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,5));active--;return p.mode==='open'?'STARTED':'CLOSE_REQUESTED';}});await Promise.all([run('open-application',launch()),run('open-application',launch()),run('close-local-app',{filePath:exe,force:false})]);assert.equal(max,1);});
test('failed operation does not poison queue',async()=>{let n=0;const {run}=fixture({request:async()=>{if(++n===1)throw Error('failed');return 'STARTED';}});const a=run('open-application',launch()),b=run('open-application',launch());await assert.rejects(a,/failed/);assert.equal(await b,true);});
test('non-Windows rejected',async()=>{const {run,calls}=fixture({platform:'linux'});await assert.rejects(run('open-application',launch()),/Windows/);assert.equal(calls.length,0);});

if(process.env.DF_II_PROGRAM_STAGE){
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const stage=process.env.DF_II_PROGRAM_STAGE,generated=fs.readFileSync(path.join(stage,'editor','lab-windows-actions.cjs'),'utf8');
 function handler(name,end,extra={}){
  const begin=generated.indexOf("ipcMain.handle('d200x:"+name+"'"),finish=generated.indexOf(end,begin);
  assert.ok(begin>=0&&finish>begin,name);
  const window={webContents:{}},calls=[],scope={window,process:{platform:'win32',pid:1},app:{getVersion:()=> '0.3.62'},randomUUID:()=> 'test',linkInput:x=>x,APP_ID_PREFIX:'shell:AppsFolder\\',requireStartAppId:x=>x,writeAppControlLog:async()=>{},iiApp:{run:async(n,a)=>{calls.push([a.target==='appid'||a.filePath?.startsWith('shell:AppsFolder\\')?'registered':'new',n,a.filePath]);return true;}},openLocalPath:async(a)=>{calls.push(['old-open',a.filePath]);return true;},...extra};
  let fn;scope.ipcMain={handle:(_n,f)=>{fn=f;}};
  vm.runInNewContext(generated.slice(begin,finish),scope);
  return {calls,run:a=>fn({sender:window.webContents},a)};
 }
 test('staged program module only receives EXE/LNK open-application',async()=>{
  const h=handler('open-application','\n\nconst run=async(name,args)=>');
  for(const filePath of ['C:\\App.exe','C:\\Shortcut.lnk'])await h.run({filePath,target:'file'});
  await h.run({filePath:'shell:AppsFolder\\App',target:'appid',foreground:false,preventDuplicate:false});
  await h.run({filePath:'C:\\Script.cmd',target:'file',foreground:false,preventDuplicate:false});
  assert.deepEqual(h.calls,[['new','open-application','C:\\App.exe'],['new','open-application','C:\\Shortcut.lnk'],['registered','open-application','shell:AppsFolder\\App'],['old-open','C:\\Script.cmd']]);
 });
 test('staged close dispatches AppID to registered module',async()=>{
  const h=handler('close-local-app','\n\n// Validate a user-selected audio file');
  await h.run({filePath:'C:\\App.exe',force:false});await h.run({filePath:'shell:AppsFolder\\App',force:true});
  assert.deepEqual(h.calls,[['new','close-local-app','C:\\App.exe'],['registered','close-local-app','shell:AppsFolder\\App']]);
 });
 test('program module is staged beside its native helper destination',()=>{assert.equal(typeof require(path.join(stage,'windows-program.cjs')).createProgramActions,'function');assert.equal(require(path.join(stage,'windows-program.cjs')).helperPath(),path.join(stage,'ii-program-helper.exe'));});
}

test('new foreground window can report verified focus with duplicate prevention disabled',async()=>{const {run}=fixture({request:async()=> 'FOCUSED'});assert.equal(await run('open-application',launch({preventDuplicate:false,foreground:true})),true);});
test('WindowsApps alias path stays intact for native identity verification',async()=>{const localAppData='C:\\Users\\Test\\AppData\\Local',filePath=localAppData+'\\Microsoft\\WindowsApps\\notepad.exe';const {run,calls}=fixture({localAppData,lstat:async()=>({isFile:()=>true,isSymbolicLink:()=>false}),realpath:async x=>{if(x===filePath)throw Error('alias cannot resolve');return x;}});await run('open-application',launch({filePath}));await run('close-local-app',{filePath,force:false});assert.equal(calls[0].file,filePath);assert.equal(calls[1].file,filePath);});
test('unknown alias identity never triggers a second launch',async()=>{let n=0;const {run}=fixture({request:async()=>{n++;throw Error('ALIAS_IDENTITY_UNCONFIRMED');}});await assert.rejects(run('open-application',launch()),/ALIAS_IDENTITY_UNCONFIRMED/);assert.equal(n,1);});
