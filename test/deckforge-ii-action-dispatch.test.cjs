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

/* Exercise the II execution entry point with its actual prepared core
 * action registrations and the shared executor. Only OS/device/services
 * and rendering are replaced by spies; never launch programs here. */
const iiRoot=path.resolve(root,'../deckforge-ii-icon-lab');
const lab=fs.readFileSync(path.join(iiRoot,'action-lab.js'),'utf8');
const prepare=fs.readFileSync(path.join(iiRoot,'prepare.cjs'),'utf8');
let coreSource=fs.readFileSync(path.join(root,'deck-core.js'),'utf8').replace(/\r\n/g,'\n');
const coreRegistration=prepare.split(/\r?\n/).find(line=>line.startsWith("change('deck-core.js',s=>{s=replace(s,")&&line.includes('PLUGIN_ACTION_IDS'));
assert(coreRegistration,'II core action registration transform missing');
vm.runInNewContext(coreRegistration,{change:(name,fn)=>{assert.equal(name,'deck-core.js');coreSource=fn(coreSource);},replace:(s,a,b)=>{assert(s.includes(a));return s.replace(a,b);}});
const coreModule={exports:{}};
vm.runInNewContext(coreSource,{module:coreModule,require});
const II=coreModule.exports;
const take=(source,a,b)=>{const first=source.indexOf(a),last=source.indexOf(b,first+1);assert(first>=0&&last>first,a);return source.slice(first,last);};
const runSource=take(lab,'window.iconLabRunFusion=','const timingKey=');
const kindSource=take(lab,'const deviceKinds=','window.deckBridge.onStatus(');
const pressSource=take(editor,'const PRESS_MAIN_EXCLUDED=','function pressDisplayAction(');
const scopeSource=lab.split(/\r?\n/).find(line=>line.startsWith('function scope(){'));
const sideSource=take(editor,'function executeSideNavigation(','// Page-number keys use their own');
const make=(id,settings={})=>{const a=II.createAction(id);Object.assign(a.settings,settings);return a;};
function entryHarness(){
 const calls=[],logs=[],messages=[],active=new Map();
 const state=II.migrateState({pages:[II.blankPage(),II.blankPage(),II.blankPage()],page:1,selected:0});
 const tracker=II.createPageVisitTracker();tracker.observe(state);
 const call=(name,...args)=>{calls.push([name,...args]);return Promise.resolve(true);};
 const bridge=new Proxy({labRun:async(index,type,settings)=>{calls.push(['sdk',index,type,settings]);return {type,settings};},haRun:async(type,settings)=>{calls.push(['ha',type,settings]);return {state:'on'};}},{get:(t,name)=>t[name]||((...args)=>call(name,...args))});
 const setup={needsHA:async()=>false,needsGitHub:async()=>false,needsFusion:async()=>false,open:(...args)=>{calls.push(['setup',args[0]]);}};
 const github={isGitHub:v=>['github-build','github-multi'].includes(typeof v==='string'?v:v?.type),run:(a,i)=>call('github',a.type,i)};
 const win={deckBridge:bridge,IISettings:setup,IIGitHub:github,IIFusion:{run:a=>call('fusion',a.settings.commandId)}};
 const ctx={DeckCore:II,state,window:win,MULTI_ALLOWED:Array.from(ids),ACTIONS:new Map([...II.ACTION_IDS,...II.D200X_ACTION_IDS,...II.PLUGIN_ACTION_IDS].map(id=>[id,true])),
  AbortController,performance,Math:Object.assign(Object.create(Math),{random:()=>0.8}),setTimeout,clearTimeout,clone,inspectorSession:null,
  status:m=>messages.push(m),log:v=>logs.push(v),persist:()=>true,render:()=>tracker.observe(state),renderGrid:()=>{},renderInspector:()=>{},cancelFolderAutoExit:()=>{},scheduleFolderExitAfterAction:()=>{},
  reportInputEvidence:()=>{},pageVisitTracker:tracker,lastHardwareDown:new Map(),runningMultiActions:new Set(),runningMultiProgress:new Map(),
  document:{querySelector:()=>null},compositeHotkeyPositions:new Map(),playAudioAction:(...args)=>call('playAudioAction',...args),stopAllAudio:()=>{calls.push(['stopAllAudio']);},makeAppControlTrace:()=> 'trace',playTimerAlert:()=>{},
  executeHardwareAction:(_event,_preview,_skip,a)=>{calls.push(['timer-entry',a.settings.seconds]);}};
 vm.createContext(ctx);vm.runInContext(kindSource+pressSource+scopeSource+'\n'+sideSource+editor.slice(start,end)+runSource+'\n;deviceOnline=true;globalThis.__activeRuns=activeRuns;',ctx);
 const put=a=>{II.currentActions(state)[0]=a;state.selected=0;return a;};
 const settled=async()=>{for(let i=0;i<200;i++){if(ctx.__activeRuns.size===0)return;await new Promise(r=>setImmediate(r));}throw Error('entry did not settle');};
 const run=async(a,slot='single')=>{put(a);win.iconLabRunAction(0,slot,'physical');await settled();return logs.filter(x=>x.event==='action-test-result').at(-1);};
 return {state,calls,logs,messages,ctx,win,setup,put,settled,run};
}
const sdkless=h=>clone(h.calls.filter(v=>v[0]!=='sdk'));
test('II navigation entry: previous, next, goto, invalid goto, folder, profile and fixed indicator',async()=>{
 const h=entryHarness(),s=h.state;
 assert((await h.run(make('previous'))).ok);assert.equal(s.page,0);
 assert((await h.run(make('next'))).ok);assert.equal(s.page,1);
 assert((await h.run(make('goto',{page:2}))).ok);assert.equal(s.page,2);
 assert.equal((await h.run(make('goto',{page:99}))).ok,false);assert.equal(s.page,2);
 const f=make('folder');f.children=II.blankPage();assert((await h.run(f)).ok);assert.deepEqual(clone(s.folderPath),[0]);
 assert(II.exitFolder(s));const next=II.createProfile(s,'audit profile');
 assert((await h.run(make('profile',{profile:next}))).ok);assert.equal(s.profileId,next);
 assert(II.switchProfile(s,s.profileNames.find(p=>p.id!==next).id));s.page=2;
 assert((await h.run(make('indicator'))).ok);assert.equal(s.page,0);
});
test('II composite entry: ordered, alternating, random, logic and stop on failure',async()=>{
 const h=entryHarness(),hot=k=>make('hotkey',{keys:k}),multi=make('multi');multi.children=[hot('Ctrl+A'),hot('Ctrl+B')];
 assert((await h.run(multi)).ok);assert.deepEqual(sdkless(h),[['sendHotkey','Ctrl+A'],['sendHotkey','Ctrl+B']]);
 h.calls.length=0;const swap=make('multi-switch');swap.sequences=[[hot('Ctrl+A')],[hot('Ctrl+B')]];
 assert((await h.run(swap)).ok);assert.equal(swap.settings.activeState,1);assert((await h.run(swap)).ok);assert.equal(swap.settings.activeState,0);
 assert.deepEqual(sdkless(h),[['sendHotkey','Ctrl+A'],['sendHotkey','Ctrl+B']]);
 h.calls.length=0;const random=make('random');random.children=[hot('Ctrl+A'),hot('Ctrl+B')];assert((await h.run(random)).ok);
 const logic=make('logic');logic.slots={single:hot('Ctrl+A'),double:hot('Ctrl+B'),hold:hot('Ctrl+C')};
 for(const slot of ['single','double','hold'])assert((await h.run(logic,slot)).ok);
 assert.deepEqual(sdkless(h),[['sendHotkey','Ctrl+B'],['sendHotkey','Ctrl+A'],['sendHotkey','Ctrl+B'],['sendHotkey','Ctrl+C']]);
 h.calls.length=0;h.win.deckBridge.sendHotkey=async k=>{h.calls.push(['failed',k]);return false;};
 assert.equal((await h.run(multi)).ok,false);assert.deepEqual(sdkless(h),[['failed','Ctrl+A']]);assert.equal(h.ctx.runningMultiActions.size,0);
});
test('II direct entry: HA, GitHub, Fusion, brightness, sleep and timer delegation',async()=>{
 const h=entryHarness();
 for(const id of ['ha-toggle','ha-sensor','ha-other','github-build','github-multi','fusion-command','sleep','brightness','device-brightness','timer']){
  const options=id.startsWith('ha-')?{entityId:'switch.fixture',keyPressIcons:{up:'fixture'}}:id==='fusion-command'?{commandId:'FixtureCommand'}:id==='brightness'?{mode:'medium'}:id==='timer'?{seconds:3}:{};
  assert((await h.run(make(id,options))).ok,id);
 }
 assert.deepEqual(sdkless(h).map(x=>x[0]),['ha','ha','ha','github','github','fusion','sleepDisplay','setBrightness','adjustBrightness','timer-entry']);
 assert(h.calls.filter(x=>x[0]==='ha').every(x=>!Object.hasOwn(x[2],'keyPressIcons')));
 assert(sdkless(h).some(x=>x[0]==='setBrightness'&&x[1]===50));
});
test('II integration configuration await cannot dispatch or open setup for obsolete targets',async()=>{
 for(const [id,check,change,needs] of [
  ['ha-toggle','needsHA',h=>{h.state.page=2;},false],
  ['github-build','needsGitHub',h=>{h.put(make('hotkey',{keys:'Ctrl+A'}));},false],
  ['fusion-command','needsFusion',h=>{h.ctx.inspectorSession={dirty:true};},false],
  ['ha-other','needsHA',h=>{h.state.page=2;},true],
  ['github-multi','needsGitHub',h=>{h.state.page=0;},true],
  ['fusion-command','needsFusion',h=>{h.state.page=2;},true]
 ]){
  const h=entryHarness();let release,entered=false;
  h.setup[check]=()=>{entered=true;return new Promise(r=>release=r);};
  h.put(make(id));h.win.iconLabRunAction(0,'single','physical');
  for(let i=0;i<20&&!entered;i++)await new Promise(r=>setImmediate(r));
  assert(entered,id);change(h);release(needs);await h.settled();
  assert.deepEqual(sdkless(h),[],id);
  const last=h.logs.filter(x=>x.event==='action-test-result').at(-1);assert.equal(last?.ok,false,id);assert.match(last.error,/동작 대상/);
 }
});
test('II entry: dirty, disabled and offline actions never invoke SDK',async()=>{
 const h=entryHarness(),a=make('hotkey',{keys:'Ctrl+A'});a.pressMeta={enabled:{single:false}};
 await h.run(a);assert.equal(h.calls.length,0);
 h.ctx.inspectorSession={dirty:true};await h.run(make('website'));assert.equal(h.calls.length,0);
 h.ctx.inspectorSession=null;vm.runInContext('deviceOnline=false',h.ctx);
 await h.run(make('sleep'));assert.equal(h.calls.length,0);
});
