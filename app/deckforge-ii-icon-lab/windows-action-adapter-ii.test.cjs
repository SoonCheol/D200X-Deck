'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{EventEmitter}=require('node:events');
const stage=process.env.DF_II_ACTION_ADAPTER_STAGE||__dirname;
const {parseWindowsArgs}=require(path.join(stage,'windows-args-ii.cjs'));
const {createActionAdapter,createWindowsActions,localPath,startId,knownFolderParts}=require(path.join(stage,'windows-action-adapter-ii.cjs'));
test('argument vectors preserve literal spaces, quotes, backslashes and Korean',()=>{
 const samples=[
  ['',[]],['  \t\n ',[]],['""',['']],['--flag "hello world" C:\\A\\B',['--flag','hello world','C:\\A\\B']],
  ['--name="한글 파일"',['--name=한글 파일']],['"a""b"',['a"b']],['a\\ b',['a\\','b']],
  ['"a'+ '\\'.repeat(3)+'"b"',['a\\"b']],['"a'+ '\\'.repeat(2)+'"',['a\\']],['a\\\\',['a\\\\']],
  ['a&b | x',['a&b','|','x']],['\tA\r\nB',['A','B']]
 ];
 for(const [value,expected] of samples)assert.deepEqual(parseWindowsArgs(value),expected,value);
 assert.equal(parseWindowsArgs('x'.repeat(8192))[0].length,8192);
 for(const value of ['x'.repeat(8193),'a\0b','a\x7fb','a\x01b'])assert.throws(()=>parseWindowsArgs(value),/잘못된 명령줄 인수/);
 assert.throws(()=>parseWindowsArgs('"not closed'),/따옴표/);
});
test('path and AppID policies are not silently unified with native modules',()=>{
 assert.equal(localPath('C:\\한글'), 'C:\\한글');assert.equal(localPath('\\\\server\\share\\x'),'\\\\server\\share\\x');
 assert.equal(localPath('\\root-relative'),'\\root-relative');
 for(const p of ['relative','C:relative','C:\\bad\0','C:\\'+'x'.repeat(4096)])assert.throws(()=>localPath(p),/Windows 파일 경로/);
 assert.equal(startId(' app id '),' app id ');assert.equal(startId('a?b'),'a?b');
 for(const v of ['','..','a\\b','a:b','a"b','a\0b'])assert.throws(()=>startId(v),/AppID/);
});
const id='{A77F5D77-2E2B-44C3-A6A2-ABA601054A51}';
test('known folder validation rejects traversal and invalid components',()=>{
 assert.deepEqual(knownFolderParts(id+'\\Programs\\App.lnk'),{id,relative:'Programs\\App.lnk'});
 assert.equal(knownFolderParts('C:\\x'),null);
 for(const tail of ['..\\x','.\\x','a\\\\b','a.','a ','x:y'])assert.throws(()=>knownFolderParts(id+'\\'+tail),/시작 메뉴 폴더 경로/);
});
function fixture(overrides={}){
 const calls=[],logs=[],file='C:\\test\\document.pdf',folder='C:\\test\\folder';
 const shell={openPath:async p=>{calls.push(['shell',p]);return '';},readShortcutLink:()=>({target:'C:\\test\\app.exe',args:'--saved',cwd:'C:\\ignored'})};
 const app={getVersion:()=> 'test',getPath:()=> 'C:\\II',getFileIcon:async p=>{calls.push(['icon',p]);return {isEmpty:()=>false,toPNG:()=>Buffer.from('icon')};}};
 const resources={inspect:async p=>{calls.push(['resource',p]);return {path:p,name:'Program',icon:'program-icon'};},audioUrl:async a=>a};
 const apps={run:async(n,a)=>{calls.push(['app',n,a]);return true;}};
 const folderApi={run:async a=>{calls.push(['folder',a.filePath]);await a.onDiagnostic({result:'FOCUSED',details:'trace'});return true;}};
 const dep={platform:'win32',pid:42,uuid:()=> 'trace-id',env:{SystemRoot:'C:\\Windows'},app,shell,resources,apps,folder:folderApi,
  stat:async p=>{calls.push(['stat',p]);return {isDirectory:()=>p===folder,isFile:()=>p!==folder};},mkdir:async()=>{},appendFile:async(p,data)=>calls.push(['append',p,JSON.parse(data)]),now:()=>new Date('2026-12-08T00:00:00Z'),
  execute:(exe,args,opts)=>{calls.push(['spawn',exe,args,opts]);const child=new EventEmitter();child.unref=()=>calls.push(['unref']);queueMicrotask(()=>child.emit('spawn'));return child;},
  execFileAsync:async(exe,argv,opts)=>{calls.push(['ps',exe,argv,opts]);const result=opts.env.II_KNOWN_FOLDER_ID?'C:\\Start':JSON.stringify({name:'시작 앱',icon:'aWNvbg=='});return {stdout:Buffer.from(result,'utf8').toString('base64')};},
  diagnostic:(kind,data)=>logs.push([kind,data]),...overrides};
 return {...createActionAdapter(dep),dep,calls,logs,file,folder};
}
test('drop inspection: folder/document/program and virtual Start menu paths',async()=>{
 const f=fixture(),icon='data:image/png;base64,aWNvbg==';
 assert.deepEqual(await f.inspectDroppedTarget({filePath:f.folder}),{kind:'folder',path:f.folder,name:'folder',icon});
 assert.deepEqual(await f.inspectDroppedTarget({filePath:f.file}),{kind:'document',path:f.file,name:'document.pdf',icon});
 assert.deepEqual(await f.inspectDroppedTarget({filePath:'C:\\test\\app.exe'}),{kind:'file',path:'C:\\test\\app.exe',name:'Program',icon:'program-icon'});
 assert.deepEqual(await f.inspectDroppedTarget({filePath:id+'\\App.lnk',allowAppId:true}),{kind:'file',path:'C:\\Start\\App.lnk',name:'Program',icon:'program-icon'});
 assert.deepEqual(await f.inspectDroppedTarget({filePath:'Calc!App',allowAppId:true}),{kind:'appid',path:'shell:AppsFolder\\Calc!App',name:'시작 앱',icon});
 const ps=f.calls.filter(a=>a[0]==='ps');assert.equal(ps.length,2);assert.equal(ps[0][3].env.II_KNOWN_FOLDER_ID,id);assert.equal(ps[0][3].timeout,8000);assert.equal(ps[1][3].env.II_START_APP_ID,'Calc!App');assert.equal(ps[1][3].timeout,20000);assert.ok(ps[1][2].includes('-STA'));
 await assert.rejects(f.inspectDroppedTarget({filePath:'Calc!App'}),/드래그하세요/);
 await assert.rejects(f.inspectDroppedTarget({filePath:id+'\\..\\bad.lnk',allowAppId:true}),/시작 메뉴 폴더 경로/);
 assert.equal(f.calls.filter(a=>a[0]==='ps').length,2);
});
test('drop icon fallback and non-file failure',async()=>{
 let f=fixture({app:{getFileIcon:async()=>{throw Error('icon error');}}});assert.equal((await f.inspectDroppedTarget({filePath:f.file})).icon,'');
 f=fixture({stat:async()=>({isFile:()=>false,isDirectory:()=>false})});await assert.rejects(f.inspectDroppedTarget({filePath:f.file}),/일반 파일 또는 폴더/);
});
test('native folder route records original fields and auto retains shell route',async()=>{
 const f=fixture();assert.equal(await f.openLocal({filePath:f.folder,target:'folder',alwaysNewWindow:false,foreground:true}),true);
 assert.deepEqual(f.logs.map(([k,v])=>[k,v.stage]),[['folder-control','request'],['folder-control','native-trace'],['folder-control','helper-result']]);
 const record=f.logs[0][1];assert.deepEqual(record,{traceId:'trace-id',version:'test',mainPid:42,path:f.folder,alwaysNewWindow:false,foreground:true,mode:'reuse',stage:'request'});
 const appends=f.calls.filter(a=>a[0]==='append');assert.equal(appends.length,3);assert.match(appends[0][1],/folder-control-2026-12-08\.jsonl$/);assert.equal(appends[0][2].at,'2026-12-08T00:00:00.000Z');
 const before=f.calls.length;await f.openLocal({filePath:f.folder,target:'auto'});assert.deepEqual(f.calls.slice(before),[['stat',f.folder],['shell',f.folder]]);
});
test('folder missing and access errors are wrapped; no shell fallback',async()=>{
 for(const code of ['ENOENT','EACCES']){
  const f=fixture({stat:async()=>{throw Object.assign(Error(code),{code});}});
  await assert.rejects(f.openLocal({filePath:f.folder,target:'folder'}),new RegExp('폴더 열기 실패:.*'+(code==='ENOENT'?'존재하지 않습니다':'접근할 수 없습니다')));
  assert.equal(f.calls.length,0);
 }
});
test('bare EXE elevation fallback only on approved error codes',async()=>{
 for(const code of ['EACCES','EPERM','UNKNOWN','ENOENT']){
  const f=fixture({execute:()=>{const child=new EventEmitter();queueMicrotask(()=>child.emit('error',Object.assign(Error(code),{code})));return child;}});
  const req={filePath:'C:\\test\\app.exe',target:'file'};
  if(code==='ENOENT')await assert.rejects(f.openLocal(req),/ENOENT/);else assert.equal(await f.openLocal(req),true);
  assert.equal(f.calls.filter(a=>a[0]==='shell').length,code==='ENOENT'?0:1);
 }
});
test('close and fallback app logging preserve request/result and error policy',async()=>{
 const f=fixture(),req={filePath:'C:\\test\\app.exe',force:false,trace:{id:'given-1',inputId:'input'}};
 assert.equal(await f.runApp('close-local-app',req),true);
 assert.deepEqual(f.logs,[['app-control',{traceId:'given-1',stage:'ipc-request',version:'test',mainPid:42,force:false,mode:'Close',filePath:req.filePath,trace:req.trace}],['app-control',{traceId:'given-1',stage:'ipc-result',mode:'Close',ok:true}]]);
 const arg={target:'file',filePath:f.file,foreground:false,preventDuplicate:true};
 await assert.rejects(f.runApp('open-application',arg),/중복 실행 방지/);
 assert.equal(f.logs.at(-1)[1].result.reason,'unsupported-focus-spec');
 assert.equal(await f.runApp('open-application',{...arg,preventDuplicate:false}),true);
 assert.equal(f.logs.at(-1)[1].result.status,'launch-requested');
});
test('actual staged dispatcher, 17 routes, lifecycle and sender guard',async()=>{
 const f=fixture(),input={run:async(n,a)=>{f.calls.push(['input',n,a]);return true;},warm:async()=>true,probe:async()=>true,close:()=>true};
 const electron={app:f.dep.app,shell:{...f.dep.shell,openExternal:async u=>f.calls.push(['external',u])}};
 const create=process.env.DF_II_ACTION_ADAPTER_STAGE?require(path.join(stage,'editor','lab-windows-actions.cjs')):createWindowsActions;
 assert.equal(create,createWindowsActions);
 const run=create({webContents:{}},f.dep.diagnostic,{...f.dep,input,electron});
 for(const n of ['adjust-windows','scroll-windows','edit-history','switch-windows','send-hotkey','system-shortcut','media-control','type-text','paste-text'])assert.equal(await run(n,{test:n}),true);
 assert.equal(await run('open-terminal',{admin:true}),true);
 assert.equal(await run('open-application',{filePath:'C:\\test\\app.exe',target:'file'}),true);
 assert.equal(await run('close-local-app',{filePath:'C:\\test\\app.exe',force:false}),true);
 assert.equal(await run('open-local-path',{filePath:f.file,target:'file'}),true);
 assert.equal(await run('open-website',{mode:'default',url:'https://example.com'}),true);
 assert.equal((await run('inspect-app-file','C:\\test\\app.exe')).name,'Program');
 assert.equal((await run('audio-file-url',{filePath:'C:\\song.wav'})).filePath,'C:\\song.wav');
 assert.equal((await run('inspect-dropped-target',{filePath:f.file})).kind,'document');
 assert.equal(f.logs.filter(a=>a[0]==='action-result').length,17);
 assert.equal(await run.probe(),true);run.close();await assert.rejects(run('open-terminal',{}),/종료됨/);
 const denied=create(null,()=>{},{...f.dep,input,electron});await assert.rejects(denied('open-local-path',{filePath:f.file,target:'file'}),/허용되지 않은 호출/);denied.close();
});
if(process.env.DF_II_ACTION_ADAPTER_STAGE)test('staging has no residual I action extraction or argument copy',()=>{
 const prep=fs.readFileSync(path.join(__dirname,'prepare-actions.cjs'),'utf8');
 assert.doesNotMatch(prep,/deckforge-editor|function span|readFileSync\(path\.join\(src/);
 assert.equal(fs.existsSync(path.join(stage,'editor','windows-args.cjs')),false);
 for(const name of ['windows-action-adapter-ii.cjs','windows-args-ii.cjs'])assert.equal(fs.readFileSync(path.join(stage,name),'utf8'),fs.readFileSync(path.join(__dirname,name),'utf8'));
 assert.doesNotMatch(fs.readFileSync(path.join(stage,'windows-action-adapter-ii.cjs'),'utf8'),/runAppFocus|runCloseControl|appFocusSpec|focusOrLaunch|queueAppLaunch/);
});
