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
