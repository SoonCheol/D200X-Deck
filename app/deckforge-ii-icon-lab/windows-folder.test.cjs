'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFolderActions,createLocalPathActions,nativeRequest}=require('./windows-folder.cjs');
const validatePath=p=>{if(typeof p!=='string'||!(/^[A-Z]:\\|^\\\\[^\\]+\\[^\\]+/i.test(p)))throw Error('invalid path');return p;};
const folder='C:\\문서 폴더';
const args=(extra={})=>({filePath:folder,target:'folder',...extra});
function fixture(overrides={}){
 const calls=[];const actions=createFolderActions({validatePath,platform:'win32',stat:async()=>({isDirectory:()=>true}),request:async p=>{calls.push(p);return p.newWindow?'OPENED_NEW':p.foreground?'FOCUSED':'PRESENT';},...overrides});return {run:actions.run,calls};
}
for(const alwaysNewWindow of [false,true])for(const foreground of [false,true])test('mode '+alwaysNewWindow+'/'+foreground,async()=>{const {run,calls}=fixture();assert.equal(await run(args({alwaysNewWindow,foreground})),true);assert.deepEqual(calls,[{folder,newWindow:alwaysNewWindow,foreground}]);});
test('default reuse and foreground',async()=>{const {run,calls}=fixture();await run(args());assert.deepEqual(calls,[{folder,newWindow:false,foreground:true}]);});
test('UNC path preserved',async()=>{const {run,calls}=fixture();const filePath='\\\\NAS\\share\\한글 & 이름';await run(args({filePath}));assert.equal(calls[0].folder,filePath);});
test('missing folder rejected before launch',async()=>{const {run,calls}=fixture({stat:async()=>{throw Error('ENOENT');}});await assert.rejects(run(args()),/ENOENT/);assert.equal(calls.length,0);});
test('file rejected by folder handler',async()=>{const {run,calls}=fixture({stat:async()=>({isDirectory:()=>false})});await assert.rejects(run(args()),/폴더가 아닙니다/);assert.equal(calls.length,0);});
test('invalid options and arguments never launch',async()=>{const {run,calls}=fixture();for(const a of [args({filePath:'relative'}),args({foreground:'false'}),args({args:'--x'}),args({target:'file'})])await assert.rejects(run(a));assert.equal(calls.length,0);});
test('unconfirmed request not retried',async()=>{let n=0;const {run}=fixture({request:async()=>{n++;return 'NEW_UNCONFIRMED';}});await assert.rejects(run(args({alwaysNewWindow:true})),/NEW_UNCONFIRMED/);assert.equal(n,1);});
test('new-window option refuses reuse',async()=>{const {run}=fixture({request:async()=> 'FOCUSED'});await assert.rejects(run(args({alwaysNewWindow:true})),/FOCUSED/);});
test('focus option refuses passive result',async()=>{const {run}=fixture({request:async()=> 'PRESENT'});await assert.rejects(run(args()),/PRESENT/);});
test('reuse may open a missing window',async()=>{const {run}=fixture({request:async()=> 'OPENED_NEW'});assert.equal(await run(args()),true);});
test('all Explorer operations serialized even for different folders',async()=>{let active=0,max=0;const {run}=fixture({request:async()=>{active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,5));active--;return 'OPENED_NEW';}});await Promise.all([run(args()),run(args({filePath:'C:\\other'})),run(args())]);assert.equal(max,1);});
test('failed operation does not poison queue',async()=>{let n=0;const {run}=fixture({request:async()=>{if(++n===1)throw Error('failed');return 'FOCUSED';}});const a=run(args()),b=run(args());await assert.rejects(a,/failed/);assert.equal(await b,true);});
test('non-Windows rejects',async()=>{const {run}=fixture({platform:'linux'});await assert.rejects(run(args()),/Windows/);});
test('router separates file and folder, auto detects type',async()=>{const calls=[];const open=createLocalPathActions({validatePath,file:a=>calls.push(['file',a]),folder:{run:a=>calls.push(['folder',a])},stat:async p=>({isDirectory:()=>p===folder,isFile:()=>p!==folder})});await open(args());await open(args({target:'auto'}));await open(args({target:'auto',filePath:'C:\\file.unknown'}));await open(args({target:'file',filePath:'C:\\file'}));assert.deepEqual(calls.map(x=>x[0]),['folder','folder','file','file']);assert.equal(calls[2][1].target,'file');});
test('native protocol passes Unicode without command interpolation',async()=>{let payload;const result=await nativeRequest({folder,newWindow:true,foreground:false},{exe:'helper.exe',execute:(file,argv,opts,cb)=>{assert.equal(file,'helper.exe');assert.deepEqual(argv,['new','0']);assert.equal(opts.shell,false);return {stdin:{on(){},end(s){payload=s;cb(null,'OPENED_NEW\n','');}}};}});assert.equal(result,'OPENED_NEW');assert.equal(Buffer.from(payload.trim(),'base64').toString('utf8'),folder);});

test('helper resolves physical packaged location',()=>{
 const path=require('node:path'),{helperPath}=require('./windows-folder.cjs');
 for(const [directory,expected] of [['app','app'],['app.asar','app.asar.unpacked'],[path.join('app.asar','editor'),path.join('app.asar.unpacked','editor')]])assert.equal(helperPath(directory),path.join(expected,'ii-folder-helper.exe'));
});
if(process.env.DF_II_FOLDER_STAGE){
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const stage=path.resolve(process.env.DF_II_FOLDER_STAGE),generated=fs.readFileSync(path.join(stage,'editor','lab-windows-actions.cjs'),'utf8');
 const staged=require(path.join(stage,'windows-folder.cjs'));
 test('staged folder runtime replaces legacy helper only',async()=>{
  for(const name of ['folder-helper.cjs','folder-control-helper.cs','build-folder-helper.cjs','folder-control-helper.exe'])assert.equal(fs.existsSync(path.join(stage,'editor',name)),false,name);
  assert.ok(generated.includes("require('../windows-folder.cjs').createFolderActions("));
  assert.doesNotMatch(generated,/runFolderHelper|folder-control-helper|build-folder-helper/);
  const a=generated.indexOf('async function queueFolderControl('),b=generated.indexOf('async function openLocalPath(',a),c=generated.indexOf("\nipcMain.handle('d200x:open-local-path'",b);
  assert.ok(a>=0&&b>a&&c>b);
  const calls=[];
  const iiFolder=staged.createFolderActions({validatePath,platform:'win32',stat:async()=>({isDirectory:()=>true}),request:async p=>{calls.push(p);return p.newWindow?'OPENED_NEW':p.foreground?'FOCUSED':'PRESENT';}});
  const open=vm.runInNewContext('(function(){'+generated.slice(a,c)+';return openLocalPath;})()',{
   iiFolder,process:{platform:'win32',pid:1},path,fs:{promises:{stat:async()=>({isDirectory:()=>true,isFile:()=>false})}},
   shell:{openPath:async()=>{throw Error('Unexpected shell fallback');}},linkInput:x=>x,randomUUID:()=> 'trace',app:{getVersion:()=> 'test'},writeFolderControlLog:async()=>{}
  });
  for(const alwaysNewWindow of [false,true])for(const foreground of [false,true])await open(args({alwaysNewWindow,foreground}),true);
  assert.deepEqual(calls,[{folder,newWindow:false,foreground:false},{folder,newWindow:false,foreground:true},{folder,newWindow:true,foreground:false},{folder,newWindow:true,foreground:true}]);
 });
}

test('missing and inaccessible folders have distinct Korean errors',async()=>{
 const {folderStatError}=require('./windows-folder.cjs');
 for(const [code,expected] of [['ENOENT','존재하지 않습니다'],['EACCES','접근할 수 없습니다']]){
  const error=Object.assign(Error(code),{code}),message=folderStatError(error,folder).message;
  assert.ok(message.includes(expected)&&message.includes(folder));
  const {run,calls}=fixture({stat:async()=>{throw error;}});
  await assert.rejects(run(args()),e=>e.message===message);assert.equal(calls.length,0);
 }
});
test('ambiguous tab failure is never retried or counted as success',async()=>{
 let calls=0;const {run}=fixture({request:async()=>{calls++;return 'TAB_VERIFICATION_FAILED';}});
 await assert.rejects(run(args()),/TAB_VERIFICATION_FAILED/);assert.equal(calls,1);
});

test('native diagnostics stay in the log instead of the user-facing result',async()=>{
 const traces=[];
 const execute=(file,argv,opts,cb)=>({stdin:{on(){},end(){cb(null,'TAB_VERIFICATION_FAILED\n','II_FOLDER UIA_TABS=2\nII_FOLDER TAB_PATH_UNCONFIRMED\n');}}});
 const result=await nativeRequest({folder,newWindow:false,foreground:true},{exe:'helper.exe',execute,onDiagnostic:info=>traces.push(info)});
 assert.equal(result,'TAB_VERIFICATION_FAILED');assert.equal(traces.length,1);assert.match(traces[0].details,/TAB_PATH_UNCONFIRMED/);
 const {run}=fixture({request:(p,options)=>nativeRequest(p,{...options,exe:'helper.exe',execute})});
 await assert.rejects(run(args({onDiagnostic:info=>traces.push(info)})),e=>e.message.includes('TAB_VERIFICATION_FAILED')&&!e.message.includes('II_FOLDER'));
 assert.equal(traces.length,2);
});

test('successful native request records trace as well',async()=>{
 const traces=[],execute=(file,argv,opts,cb)=>({stdin:{on(){},end(){cb(null,'FOCUSED\n','II_FOLDER PATH_CONFIRMED ms=61\n');}}});
 assert.equal(await nativeRequest({folder,newWindow:false,foreground:true},{exe:'helper.exe',execute,onDiagnostic:info=>traces.push(info)}),'FOCUSED');
 assert.match(traces[0].details,/PATH_CONFIRMED/);
});
