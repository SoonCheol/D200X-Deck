'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{createResources}=require('./windows-resources.cjs');
const exe='C:\\Apps\\한글.exe',lnk='C:\\Links\\내 앱.lnk',png='data:image/png;base64,AA==';
function fixture(overrides={}){
 const calls=[];
 const api=createResources({platform:'win32',validatePath:p=>{if(typeof p!=='string'||!(/^[a-z]:\\|^\\\\[^\\]+\\[^\\]+/i.test(p)))throw Error('invalid path');return p;},stat:async()=>({isFile:()=>true}),readShortcut:()=>({target:exe}),getFileIcon:async(p,o)=>{calls.push([p,o]);return {isEmpty:()=>false,toDataURL:()=>png};},...overrides});return {api,calls};
}
test('EXE icon and filename fallback',async()=>{const {api,calls}=fixture();assert.deepEqual(await api.inspect(exe),{filePath:exe,targetPath:exe,displayName:'한글',iconDataUrl:png});assert.deepEqual(calls,[[exe,{size:'large'}]]);});
test('shortcut path and resolved executable remain distinct',async()=>{const {api,calls}=fixture();assert.equal((await api.inspect(lnk)).targetPath,exe);assert.equal(calls[0][0],lnk);});
test('missing or directory target rejected',async()=>{for(const stat of [async()=>{throw Error('ENOENT');},async()=>({isFile:()=>false})]){const {api,calls}=fixture({stat});await assert.rejects(api.inspect(exe));assert.equal(calls.length,0);}});
test('non-program and registered identities not mistaken for EXE',async()=>{const {api,calls}=fixture();for(const p of ['C:\\a.txt','shell:AppsFolder\\App','relative.exe'])await assert.rejects(api.inspect(p));assert.equal(calls.length,0);});
test('shortcut to document rejected',async()=>{const {api,calls}=fixture({readShortcut:()=>({target:'C:\\a.txt'})});await assert.rejects(api.inspect(lnk));assert.equal(calls.length,0);});
test('missing icon and invalid PNG response rejected',async()=>{for(const image of [{isEmpty:()=>true},{isEmpty:()=>false,toDataURL:()=> 'bad'}])await assert.rejects(fixture({getFileIcon:async()=>image}).api.inspect(exe));});
test('audio URL encodes Unicode and reserved characters',async()=>{assert.equal(await fixture().api.audioUrl({filePath:'C:\\Music\\한글 # 100%.flac'}),'file:///C:/Music/%ED%95%9C%EA%B8%80%20%23%20100%25.flac');});
test('audio UNC and unknown extension passed to decoder',async()=>{assert.equal(await fixture().api.audioUrl({filePath:'\\\\NAS\\share\\track.unknown'}),'file://nas/share/track.unknown');});
test('audio directories and missing files rejected',async()=>{for(const stat of [async()=>{throw Error('ENOENT');},async()=>({isFile:()=>false})])await assert.rejects(fixture({stat}).api.audioUrl({filePath:'C:\\song.wav'}));});
test('non-Windows rejected',async()=>{const {api}=fixture({platform:'linux'});await assert.rejects(api.inspect(exe),/Windows/);});
