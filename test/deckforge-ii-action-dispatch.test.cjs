'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),test=require('node:test');
const root=path.resolve(__dirname,'../app/deckforge-editor');
const DeckCore=require(path.join(root,'deck-core.js'));
const editor=fs.readFileSync(path.join(root,'editor.js'),'utf8');
const start=editor.indexOf('async function executeMultiStep('),end=editor.indexOf('const compositeHotkeyPositions=',start);
assert(start>=0&&end>start);
const allowed=editor.match(/const MULTI_ALLOWED=(\[[\s\S]*?\]);/);
assert(allowed);
const ids=vm.runInNewContext(allowed[1]);
const clone=v=>JSON.parse(JSON.stringify(v));
const action=(id,settings={})=>{const a=DeckCore.createAction(id);Object.assign(a.settings,settings);return DeckCore.cleanAction(clone(a));};
function harness(){
 const calls=[],timers=new Map();let sequence=0;
 const call=(name,...args)=>{calls.push([name,...args]);return Promise.resolve(true);};
 const bridge=new Proxy({}, {get:(_t,name)=> (...args)=>call(name,...args)});
 const context={DeckCore,state:{page:1,pages:[[],[],[]]},window:{deckBridge:bridge},compositeHotkeyPositions:new Map(),
  playAudioAction:(...args)=>call('playAudioAction',...args),stopAllAudio:()=>{calls.push(['stopAllAudio']);},
  makeAppControlTrace:()=> 'trace',playTimerAlert:settings=>call('playTimerAlert',settings),
  setTimeout:(fn,ms)=>{const id=++sequence;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id)};
 const execute=vm.runInNewContext(editor.slice(start,end)+';executeMultiStep',context);
 return {calls,timers,execute,bridge,context};
}
const rows=[
 ['hotkey',{keys:'Ctrl+A'},['sendHotkey','Ctrl+A']],
 ['hotkey-switch',{first:'Ctrl+A',second:'Ctrl+B'},['sendHotkey','Ctrl+A']],
 ['media',{op:'next'},['mediaControl','next']],
 ['website',{url:'http://127.0.0.1:12345/',open:'get'},['openWebsite','http://127.0.0.1:12345/','get','']],
 ['open',{path:'C:/fixture.txt',args:'--test'},['openLocalPath','C:/fixture.txt','auto','--test',false,true]],
 ['open-app',{app:'C:/fixture.exe',args:'--test'},['openApplication','C:/fixture.exe','file','--test',true,true]],
 ['close',{path:'C:/fixture.exe',force:true},['closeLocalApp','C:/fixture.exe',true,'trace']],
 ['text',{body:'한글 test',mode:'typing',enter:true},['typeText','한글 test',true]],
 ['audio-play',{file:'C:/fixture.wav'},['playAudioAction',{kind:'audio-play',file:'C:/fixture.wav',mode:'play-stop',volume:50,fade:'none',fadeDuration:2,output:'default'},'audit']],
 ['audio-stop',{},['stopAllAudio']],
 ['timer',{seconds:3},null],
 ['brightness',{mode:'high'},['setBrightness',75]],
 ['system-volume',{direction:'down',step:5},['adjustWindows','volume',-1,5]],
 ['system-mute',{},['adjustWindows','mute',0,1]],
 ['system-scroll',{axis:'horizontal',direction:'left',step:2},['scrollWindows','horizontal',-1,2]],
 ['edit-history',{operation:'redo',step:2},['editHistory','redo',2]],
 ['window-switch',{direction:'previous'},['switchWindows','window',-1,1]],
 ['desktop-switch',{direction:'next'},['switchWindows','desktop',1,1]],
 ['system-zoom',{operation:'reset'},['adjustWindows','zoom-reset',0,1]],
 ['device-brightness',{direction:'down',step:10},['adjustBrightness',-1,10]],
 ['screenshot',{},['systemShortcut','screenshot','capture']],
 ['clipboard-edit',{operation:'cut'},['systemShortcut','clipboard-edit','cut']],
 ['window-state',{operation:'minimize'},['systemShortcut','window-state','minimize']],
 ['window-monitor',{direction:'left'},['systemShortcut','window-monitor','left']],
 ['explorer-open',{},['systemShortcut','explorer-open','open']],
 ['brush-size',{direction:'decrease'},['systemShortcut','brush-size','decrease']],
 ['timeline-step',{direction:'previous'},['systemShortcut','timeline-step','previous']],
 ['timeline-zoom',{operation:'out'},['systemShortcut','timeline-zoom','out']],
 ['file-open',{path:'C:/fixture.txt'},['openLocalPath','C:/fixture.txt','file','',false,true]],
 ['folder-shortcut',{path:'C:/fixture',alwaysNewWindow:true,foreground:false},['openLocalPath','C:/fixture','folder','',true,false]],
 ['terminal',{foreground:false,preventDuplicate:false},['openTerminal',false,false,false]],
 ['terminal-admin',{},['openTerminal',true,true,true]]
];
test('every composite-eligible built-in has an explicit dispatch assertion',()=>{
 assert.equal(new Set(rows.map(r=>r[0])).size,rows.length);
 assert.deepEqual(rows.map(r=>r[0]).sort(),Array.from(ids).sort());
});
for(const [id,settings,expected] of rows)test('persisted action dispatch: '+id,async()=>{
 const h=harness(),a=action(id,settings);
 assert.equal(a.type,id);assert.deepEqual(action(id,a.settings).settings,a.settings);
 await h.execute(a,undefined,'audit');
 if(id==='timer'){
  assert.equal(h.calls.length,0);assert.equal(h.timers.size,1);
  const timer=[...h.timers.values()][0];assert.equal(timer.ms,3000);await timer.fn();
  assert.deepEqual(clone(h.calls),[['playTimerAlert',a.settings]]);
 }else assert.deepEqual(clone(h.calls),[expected]);
});
test('alternate modes and hotkey state are isolated by runtime key',async()=>{
 const h=harness(),a=action('hotkey-switch',{first:'Ctrl+A',second:'Ctrl+B'});
 await h.execute(a,undefined,'one');await h.execute(a,undefined,'one');await h.execute(a,undefined,'two');
 await h.execute(action('text',{mode:'clipboard',body:'sample',enter:false}),undefined,'audit');
 await h.execute(action('brightness',{mode:'down'}),undefined,'audit');
 await h.execute(action('system-zoom',{operation:'out',step:2}),undefined,'audit');
 assert.deepEqual(clone(h.calls),[['sendHotkey','Ctrl+A'],['sendHotkey','Ctrl+B'],['sendHotkey','Ctrl+A'],['pasteText','sample',false],['adjustBrightness',-1,5],['adjustWindows','zoom',-1,2]]);
});
test('cancelled timer does not alert, unsupported SDK fails and failed hotkey does not advance',async()=>{
 const h=harness(),ctrl=new AbortController();
 await h.execute(action('timer',{seconds:3}),ctrl.signal,'audit');ctrl.abort();assert.equal(h.timers.size,0);
 await assert.rejects(h.execute(action('timer'),ctrl.signal,'audit'),/취소/);
 await assert.rejects(h.execute(action('sd-plugin'),undefined,'audit'),/지원하지 않습니다/);
 const a=action('hotkey-switch',{first:'Ctrl+A',second:'Ctrl+B'});
 h.context.window.deckBridge={sendHotkey:async()=>{throw Error('mock OS failure');}};
 await assert.rejects(h.execute(a,undefined,'one'),/mock OS failure/);
 h.context.window.deckBridge=h.bridge;await h.execute(a,undefined,'one');
 assert.deepEqual(clone(h.calls),[['sendHotkey','Ctrl+A']]);
});
