'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{createResources,createWindowsResourceProviders}=require('./windows-resources.cjs');
const exe='C:\\Apps\\한글.exe',lnk='C:\\Links\\내 앱.lnk',png='data:image/png;base64,AA==';
const image={isEmpty:()=>false,toDataURL:()=>png};
function fixture(overrides={}){
 const calls=[];
 const api=createResources({platform:'win32',validatePath:p=>{if(typeof p!=='string'||!require('node:path').win32.isAbsolute(p))throw Error('invalid path');return p;},stat:async p=>{calls.push(['stat',p]);return {isFile:()=>true};},readShortcut:()=>({target:exe}),describeExecutable:async p=>{calls.push(['name',p]);return '';},extractIcon:async(p,i)=>{calls.push(['large',p,i]);return null;},getFileIcon:async(p,o)=>{calls.push(['shell',p,o]);return image;},...overrides});return {api,calls};
}
test('EXE name and shell icon fallback preserve UI response',async()=>{const {api,calls}=fixture();assert.deepEqual(await api.inspect(exe),{path:exe,name:'한글',icon:png});assert.deepEqual(calls,[['stat',exe],['name',exe],['large',exe,0],['shell',exe,{size:'large'}]]);});
test('description and 256px image override defaults',async()=>{let fallback=0;const {api}=fixture({describeExecutable:async()=> '실제 프로그램',extractIcon:async()=>image,getFileIcon:async()=>{fallback++;return image;}});assert.deepEqual(await api.inspect(exe),{path:exe,name:'실제 프로그램',icon:png});assert.equal(fallback,0);});
test('shortcut custom resource and index retained; requested path returned',async()=>{const custom='C:\\Apps\\icons.dll';const {api,calls}=fixture({readShortcut:()=>({target:exe,icon:custom,iconIndex:4})});assert.equal((await api.inspect(lnk)).path,lnk);assert.deepEqual(calls,[['stat',lnk],['name',exe],['large',custom,4],['shell',lnk,{size:'large'}]]);});
test('batch/cmd, broken target and absent icon retain old fallback',async()=>{const {api}=fixture({readShortcut:()=>({target:'relative.exe'}),getFileIcon:async()=>null});assert.equal((await api.inspect(lnk)).name,'내 앱');assert.deepEqual(await api.inspect('C:\\test.cmd'),{path:'C:\\test.cmd',name:'test',icon:''});assert.equal((await api.inspect('C:\\test.bat')).name,'test');});
test('missing or directory rejected',async()=>{for(const stat of [async()=>{throw Error('ENOENT');},async()=>({isFile:()=>false})])await assert.rejects(fixture({stat}).api.inspect(exe));});
test('non-program and registered identities not mistaken for EXE',async()=>{for(const p of ['C:\\a.txt','shell:AppsFolder\\App','relative.exe'])await assert.rejects(fixture().api.inspect(p));});
test('audio URL encodes Unicode and reserved characters',async()=>{assert.equal(await fixture().api.audioUrl({filePath:'C:\\Music\\한글 # 100%.flac'}),'file:///C:/Music/%ED%95%9C%EA%B8%80%20%23%20100%25.flac');});
test('audio UNC and existing extension contract',async()=>{assert.equal(await fixture().api.audioUrl({filePath:'\\\\NAS\\share\\track.wav'}),'file://nas/share/track.wav');await assert.rejects(fixture().api.audioUrl({filePath:'C:\\track.unknown'}));});
test('audio directories and missing files rejected',async()=>{for(const stat of [async()=>{throw Error('ENOENT');},async()=>({isFile:()=>false})])await assert.rejects(fixture({stat}).api.audioUrl({filePath:'C:\\song.wav'}));});
test('non-Windows rejected',async()=>{await assert.rejects(fixture({platform:'linux'}).api.inspect(exe),/Windows/);});
test('OS query uses literal environment path and preserves requested resource index',async()=>{const calls=[];const api=createWindowsResourceProviders({execFileAsync:async(...args)=>{calls.push(args);return {stdout:'AA=='};},nativeImage:{createFromBuffer:()=>image}});await api.describeExecutable(exe);assert.equal(await api.extractIcon(exe,5),image);assert.equal(calls.length,2);assert.equal(calls[0][2].env.II_RESOURCE_PATH,exe);assert.equal(calls[1][2].env.II_RESOURCE_INDEX,'5');assert.match(calls[1][1].at(-1),/SHDefExtractIconW/);});
if(process.env.DF_II_RESOURCES_STAGE){
 const stage=process.env.DF_II_RESOURCES_STAGE,path=require('node:path');
 test('production staging calls independent resources via the actual entry point',async()=>{
  const calls=[],input={warm:async()=>true,close(){},probe:async()=>true};
  const create=require(path.join(stage,'editor','lab-windows-actions.cjs'));
  const run=create({webContents:{}},()=>{},{platform:'win32',electron:{app:{},shell:{}},input,apps:{},folder:{},resources:{inspect:async a=>{calls.push(['inspect',a]);return 'icon';},audioUrl:async a=>{calls.push(['audio',a]);return 'audio';}}});
  assert.equal(await run('inspect-app-file','C:\\App.exe'),'icon');
  const a={filePath:'C:\\song.wav'};assert.equal(await run('audio-file-url',a),'audio');
  assert.deepEqual(calls,[['inspect','C:\\App.exe'],['audio',a]]);
  run.close();
 });
}
