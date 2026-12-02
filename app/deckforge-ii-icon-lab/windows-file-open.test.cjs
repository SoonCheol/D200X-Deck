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
