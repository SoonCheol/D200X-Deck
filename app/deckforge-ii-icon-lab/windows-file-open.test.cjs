'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFileOpener}=require('./windows-file-open.cjs');
function fixture(overrides={}){
 const calls=[];
 const open=createFileOpener({platform:'win32',stat:async p=>({isFile:()=>true}),shell:{openPath:async p=>{calls.push(p);return '';}},...overrides});
 return {calls,open};
}
const request=(filePath,extra={})=>({filePath,target:'file',...extra});
for(const filename of ['한글 문서.hwp','word.docx','sheet.xlsx','photo.webp','archive.7z','song.flac','video.mkv','design.f3d','script.custom','README','hidden.txt.exe','a & b.pdf','multiple.dots.unknown','UPPER.PDF']){
 test('passes path unchanged: '+filename,async()=>{const {calls,open}=fixture();const p='C:\\Test Folder\\'+filename;assert.equal(await open(request(p)),true);assert.deepEqual(calls,[p]);});
}
test('UNC path and auto file',async()=>{const {calls,open}=fixture();const p='\\\\server\\share\\문서';assert.equal(await open(request(p,{target:'auto'})),true);assert.deepEqual(calls,[p]);});
test('missing file does not launch',async()=>{const {calls,open}=fixture({stat:async()=>{throw Error('ENOENT');}});await assert.rejects(open(request('C:\\missing')),/ENOENT/);assert.equal(calls.length,0);});
test('directory does not enter file handler',async()=>{const {calls,open}=fixture({stat:async()=>({isFile:()=>false})});await assert.rejects(open(request('C:\\folder')),/일반 파일/);assert.equal(calls.length,0);});
test('association error is propagated without retry',async()=>{let attempts=0;const {open}=fixture({shell:{openPath:async()=>{attempts++;return 'No associated application';}}});await assert.rejects(open(request('C:\\file.new')),/No associated application/);assert.equal(attempts,1);});
test('unexpected shell result is not success',async()=>{const {open}=fixture({shell:{openPath:async()=>undefined}});await assert.rejects(open(request('C:\\file')),/응답/);});
test('rejected shell promise is propagated without retry',async()=>{let attempts=0;const {open}=fixture({shell:{openPath:async()=>{attempts++;throw Error('Shell failure');}}});await assert.rejects(open(request('C:\\file')),/Shell failure/);assert.equal(attempts,1);});
test('program arguments are not interpreted as file commands',async()=>{const {calls,open}=fixture();await assert.rejects(open(request('C:\\file.txt',{args:'--argument'})),/인수/);assert.equal(calls.length,0);});
test('relative, URL, device and drive-relative paths rejected',async()=>{const {calls,open}=fixture();for(const p of ['file.txt','C:file.txt','\\file.txt','https://example.com','\\\\.\\PhysicalDrive0','\\\\?\\C:\\file','C:\\file\u0000.txt'])await assert.rejects(open(request(p)),/경로/);assert.equal(calls.length,0);});
test('folder and application requests stay separate',async()=>{const {calls,open}=fixture();for(const target of ['folder','appid','program'])await assert.rejects(open(request('C:\\file',{target})),/파일 열기 요청/);assert.equal(calls.length,0);});
test('non-Windows refuses',async()=>{const {calls,open}=fixture({platform:'linux'});await assert.rejects(open(request('C:\\file')),/Windows/);assert.equal(calls.length,0);});

 
// Exercise the actual staged adapter (not extracted function text).
if(process.env.DF_II_FILE_OPEN_STAGE){
 const path=require('node:path'),{EventEmitter}=require('node:events');
 const stage=process.env.DF_II_FILE_OPEN_STAGE;
 const staged=require(path.join(stage,'windows-file-open.cjs'));
 const {createActionAdapter}=require(path.join(stage,'windows-action-adapter-ii.cjs'));
 function routes({directory=false,failShell=''}={}){
  const calls=[],shell={openPath:async p=>{calls.push(['shell',p]);return failShell;},readShortcutLink:()=>({target:'C:\\test\\app.exe',args:'--link'})};
  const info={isFile:()=>!directory,isDirectory:()=>directory};
  const adapter=createActionAdapter({platform:'win32',env:{SystemRoot:'C:\\Windows'},stat:async p=>{calls.push(['stat',p]);return info;},shell,
   folder:{run:async a=>{calls.push(['folder',a.filePath,a.alwaysNewWindow,a.foreground]);return true;}},app:{getVersion:()=> 'test',getPath:()=>stage},mkdir:async()=>{},appendFile:async()=>{},
   execute:(exe,args,opts)=>{calls.push(['spawn',exe,args,opts.cwd]);const child=new EventEmitter();child.unref=()=>{};queueMicrotask(()=>child.emit('spawn'));return child;},
   fileOpener:opts=>staged.createFileOpener({...opts,shell:{openPath:async p=>{calls.push(['ii-shell',p]);return failShell;}}})
  });
  return {calls,open:adapter.openLocalPath};
 }
 test('staged ordinary file uses independent module and one stat',async()=>{
  for(const target of ['file','auto']){
   const {calls,open}=routes(),filePath='C:\\Test Folder\\한글 문서.unknown';
   assert.equal(await open({filePath,target},true),true);assert.deepEqual(calls,[['stat',filePath],['ii-shell',filePath]]);
  }
 });
 test('staged EXE launch and auto EXE preserve dispatch',async()=>{
  const filePath='C:\\test\\app.exe';let {calls,open}=routes();
  assert.equal(await open({filePath,target:'file'},true),true);assert.deepEqual(calls,[['stat',filePath],['spawn',filePath,[],'C:\\test']]);
  ({calls,open}=routes());await open({filePath,target:'auto'},true);assert.deepEqual(calls,[['stat',filePath],['shell',filePath]]);
 });
 test('staged argument, shortcut, app and folder paths preserve policy',async()=>{
  const exe='C:\\test\\app.exe',lnk='C:\\test\\app.lnk',file='C:\\test\\doc.pdf',folder='C:\\test';
  let {calls,open}=routes();await open({filePath:exe,target:'file',args:'--one'},true);assert.deepEqual(calls[1],['spawn',exe,['--one'],'C:\\test']);
  ({calls,open}=routes());await open({filePath:lnk,target:'file',args:'"two words"'},true);assert.deepEqual(calls[1],['spawn',exe,['--link','two words'],'C:\\test']);
  ({calls,open}=routes());await open({filePath:lnk,target:'file'},true);assert.deepEqual(calls,[['stat',lnk],['shell',lnk]]);
  ({calls,open}=routes());await open({filePath:file,target:'file'});assert.deepEqual(calls,[['stat',file],['shell',file]]);
  ({calls,open}=routes());await open({filePath:'shell:AppsFolder\\test',target:'appid'},true);assert.deepEqual(calls[0],['spawn','C:\\Windows\\explorer.exe',['shell:AppsFolder\\test'],undefined]);
  ({calls,open}=routes({directory:true}));await open({filePath:folder,target:'folder'},true);assert.deepEqual(calls[1],['folder',folder,false,true]);
  ({calls,open}=routes({directory:true}));await open({filePath:folder,target:'auto'},true);assert.deepEqual(calls,[['stat',folder],['shell',folder]]);
 });
 test('staged association failure does not retry through shell route',async()=>{
  const {calls,open}=routes({failShell:'No association'}),filePath='C:\\test\\doc.unknown';
  await assert.rejects(open({filePath,target:'file'},true),/No association/);assert.deepEqual(calls,[['stat',filePath],['ii-shell',filePath]]);
 });
}
