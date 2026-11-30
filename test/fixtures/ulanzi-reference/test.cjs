'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{spawn}=require('node:child_process');
const root=path.resolve(process.argv[2]||'');
const {WebSocketServer}=require(path.join(root,'node_modules','ws'));
const manifest=require(path.join(root,'manifest.json'));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function main(){
 const server=new WebSocketServer({host:'127.0.0.1',port:0});
 let child,socket;
 const logDir=require('node:fs').mkdtempSync(path.join(require('node:os').tmpdir(),'df-dial-test-'));
 const logPath=path.join(logDir,'dial.jsonl');
 try{
  await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
  const inbox=[];
  server.on('connection',ws=>{socket=ws;ws.on('error',()=>{});ws.on('message',raw=>inbox.push(JSON.parse(String(raw))));});
  child=spawn(process.execPath,[path.join(root,manifest.CodePath),'127.0.0.1',String(server.address().port),'en'],{cwd:root,stdio:'ignore',windowsHide:true,env:{...process.env,DECKFORGE_PROBE_DIAL_LOG:logPath}});
  const next=async pred=>{
   const end=Date.now()+5000;
   while(Date.now()<end){const i=inbox.findIndex(pred);if(i>=0)return inbox.splice(i,1)[0];if(child.exitCode!==null)throw Error('plugin exited '+child.exitCode);await sleep(10);}
   throw Error('missing expected message: '+JSON.stringify(inbox.slice(-4)));
  };
  await next(m=>m.cmd==='connected'&&m.code===0&&m.uuid===manifest.UUID);
  const a={uuid:manifest.Actions[0].UUID,key:'0_0',actionid:'probe-a'},b={uuid:a.uuid,key:'1_0',actionid:'probe-b'};
  const send=(cmd,ctx,extra={})=>socket.send(JSON.stringify({cmd,cmdType:'REQUEST',...ctx,param:{},...extra}));
  const state=async(ctx,count)=>{const m=await next(m=>m.cmd==='state'&&m.code===undefined&&m.param?.statelist?.some(s=>s.actionid===ctx.actionid));const s=m.param.statelist[0];assert.equal(s.uuid,ctx.uuid);assert.equal(s.key,ctx.key);assert.equal(s.type,0);assert.equal(s.state,count%2);assert.equal(s.textData,String(count));assert.equal(s.showtext,true);socket.send(JSON.stringify({...m,cmdType:'NOTIFY',code:0}));};
  const press=ctx=>{send('keydown',ctx);send('run',ctx);send('keyup',ctx);};
  const quiet=async(ctx)=>{await sleep(150);assert(!inbox.some(m=>m.cmd==='state'&&m.code===undefined&&m.param?.statelist?.some(s=>s.actionid===ctx.actionid)),'unexpected state output');};
  send('add',a);await state(a,0);send('paramfromapp',a);send('add',b);await state(b,0);
  press(a);await state(a,1);await quiet(a);press(b);await state(b,1);press(a);await state(a,2);
  send('add',a);await state(a,2);
  send('setactive',a,{active:false});press(a);await quiet(a);
  send('setactive',a,{active:true});await state(a,2);
  send('clear',{}, {param:[a]});press(a);await quiet(a);send('add',a);await state(a,0);
  press(b);await state(b,2);
  const fs=require('node:fs');
  const asset=n=>fs.readFileSync(path.join(root,'assets',n));
  const expectedData=(name,mime)=>'data:'+mime+';base64,'+asset(name).toString('base64');
  const expected={
   titlecounter:[{cmd:'setTitle',text:'0'},{cmd:'setTitle',text:'1'},{cmd:'setTitle',text:'2'}],
   path:[{type:2,path:'./assets/even.png'},{type:2,path:'./assets/odd.png'},{type:2,path:'./assets/even.png'}],
   base64:[{type:1,data:expectedData('even.png','image/png')},{type:1,data:expectedData('odd.png','image/png')},{type:1,data:expectedData('even.png','image/png')}],
   language:[{cmd:'setTitle',text:'한글 시험'},{cmd:'setTitle',text:'English'},{cmd:'setTitle',text:'0123456789'}],
   gifpath:[{type:0,state:0},{type:4,gifpath:'./assets/motion.gif'},{type:0,state:0}],
   gifbase64:[{type:0,state:0},{type:3,gifdata:expectedData('motion.gif','image/gif')},{type:0,state:0}],
   marquee:[{type:0,state:0},{type:4,gifpath:'./assets/marquee.gif'},{type:0,state:0}]
  };
  assert.equal(manifest.Version,'0.1.4');assert.equal(manifest.Actions.length,25);
  for(const [i,action] of manifest.Actions.slice(1,8).entries()){
   const kind=action.UUID.split('.').pop(),ctx={uuid:action.UUID,key:i+'_1',actionid:'extra-'+i};
   const check=async exp=>{const m=await next(m=>m.code===undefined&&(exp.cmd?m.cmd===exp.cmd&&m.param?.actionid===ctx.actionid:m.cmd==='state'&&m.param?.statelist?.some(s=>s.actionid===ctx.actionid)));const v=exp.cmd?m.param:m.param.statelist[0];assert.equal(v.uuid,ctx.uuid);assert.equal(v.key,ctx.key);for(const [k,value] of Object.entries(exp))if(k!=='cmd')assert.equal(v[k],value);};
   send('add',ctx);await check(expected[kind][0]);press(ctx);await check(expected[kind][1]);press(ctx);await check(expected[kind][2]);send('clear',{}, {param:[ctx]});
   console.log('REFERENCE_DISPLAY_OK '+kind);
  }
  const ctxFor=kind=>({uuid:manifest.UUID+'.'+kind,key:kind+'_2',actionid:'new-'+kind});
  const msg=(cmd,ctx)=>next(m=>m.cmd===cmd&&m.code===undefined&&(m.param?.actionid===ctx.actionid||m.actionid===ctx.actionid));
  const getTitle=async ctx=>(await msg('setTitle',ctx)).param.text;
  const expectTitle=async(ctx,value)=>assert.equal(await getTitle(ctx),value);
  const clock=ctxFor('clock');send('add',clock);assert.match(await getTitle(clock),/^\d{2}:\d{2}:\d{2}$/);assert.match(await getTitle(clock),/^\d{2}:\d{2}:\d{2}$/);
  send('clear',{}, {param:[clock]});
  const timer=ctxFor('timer');send('add',timer);await expectTitle(timer,'10');press(timer);await expectTitle(timer,'09');press(timer);assert.match(await getTitle(timer),/^P 0[89]$/);press(timer);await expectTitle(timer,'10');send('clear',{}, {param:[timer]});
  const settings=ctxFor('settings');send('add',settings);await msg('getSettings',settings);await expectTitle(settings,'설정 시험');send('didReceiveSettings',settings,{settings:{label:'Saved A'}});await expectTitle(settings,'Saved A');
  send('clear',{}, {param:[settings]});send('add',settings,{param:{label:'Saved A'}});await msg('getSettings',settings);await expectTitle(settings,'Saved A');press(settings);await msg('getSettings',settings);
  const settingsB={...settings,key:'settingsB_2',actionid:'new-settings-b'};send('add',settingsB,{param:{label:'Saved B'}});await msg('getSettings',settingsB);await expectTitle(settingsB,'Saved B');
  const down=ctxFor('down'),up=ctxFor('up'),hold=ctxFor('hold');send('add',down);await expectTitle(down,'DOWN 0');send('add',up);await expectTitle(up,'UP 0');send('add',hold);await expectTitle(hold,'READY');
  send('keydown',down);await expectTitle(down,'DOWN 1');send('keyup',down);send('run',down);
  send('keydown',up);send('run',up);send('keyup',up);await expectTitle(up,'UP 1');
  send('keydown',hold);await expectTitle(hold,'HOLD');send('keyup',hold);await expectTitle(hold,'SHORT');
  send('keydown',hold);await expectTitle(hold,'HOLD');await sleep(800);send('keyup',hold);await expectTitle(hold,'LONG');
  // Property inspector contract with a fake DOM and SDK boundary, not browser rendering.
  const vm=require('node:vm'),events={},handlers={},els={label:{value:'설정 시험'},save:{addEventListener:(name,fn)=>handlers[name]=fn},status:{}},saved=[];
  const fake={onConnected:f=>events.connected=f,onAdd:f=>events.add=f,onParamFromApp:f=>events.param=f,onDidReceiveSettings:f=>events.settings=f,onClose:f=>events.close=f,connect:()=>{},getSettings:()=>saved.push('get'),setSettings:s=>saved.push(s.label)};
  vm.runInNewContext(fs.readFileSync(path.join(root,'inspector','inspector.js'),'utf8'),{document:{getElementById:id=>els[id]},$UD:fake});
  events.connected();assert.equal(saved[0],'get');events.settings({settings:{label:'Restored'}});assert.equal(els.label.value,'Restored');els.label.value='New';handlers.click();assert.equal(saved[1],'New');events.close();assert.equal(els.save.disabled,true);
  const dial=ctxFor('dial');send('add',dial);assert.equal((await msg('setFeedbackLayout',dial)).layout,'$UA1');
  const feedback=async(label,icon)=>{const m=await msg('setFeedback',dial);assert.equal(m.layout.title.text,label);assert.equal(m.layout.icon.value,'assets/'+icon+'.png');};
  await feedback('READY','even');
  for(const [cmd,extra,label,icon] of [['dialrotate',{rotateEvent:'right'},'R 1','odd'],['dialrotate',{rotateEvent:'left'},'L 0','even'],['dialdown',{},'DOWN 0','odd'],['dialrotate',{rotateEvent:'hold-right'},'HR 1','even'],['dialrotate',{rotateEvent:'hold-left'},'HL 0','odd'],['dialup',{},'UP 0','even']]){send(cmd,dial,extra);await feedback(label,icon);}
  send('dialdown',dial);await feedback('DOWN 0','odd');await sleep(850);send('dialup',dial);await feedback('UP 0','even');
  // A long hold and a deliberately coalesced pair must remain distinguishable in logs.
  send('dialdown',dial);send('dialup',dial);await feedback('DOWN 0','odd');await feedback('UP 0','even');
  await sleep(100);
  const rows=fs.readFileSync(logPath,'utf8').trim().split('\n').map(JSON.parse);
  const dialEvents=rows.filter(r=>r.event==='sdk-event');const ups=dialEvents.filter(r=>r.kind==='up');
  assert.equal(ups.length,3);assert(ups[1].downUpMs>=800);assert(ups[2].downUpMs<500);
  assert(dialEvents.some(r=>r.kind==='hold-left'&&r.sinceDownMs!==null));
  for(const e of dialEvents){const raw=rows.find(r=>r.event==='ws-receive'&&r.seq===e.seq-1);assert(raw&&raw.ms<=e.ms);const f=rows.find(r=>r.event==='feedback-request'&&r.seq===e.seq+1);assert(f&&f.ms>=e.ms);}
  assert.equal(new Set(rows.map(r=>r.session)).size,1);console.log('REFERENCE_DIAL_TRACE_OK: raw receive, SDK callback, feedback request, hold duration and burst');
  const http=ctxFor('http');send('add',http);await expectTitle(http,'READY');press(http);await expectTitle(http,'WAIT');await expectTitle(http,'OK');
  const gw=ctxFor('globalwrite'),gr=ctxFor('globalread');send('add',gw);await msg('getGlobalSettings',gw);await expectTitle(gw,'G ?');send('didReceiveGlobalSettings',gw,{settings:{probeCount:7}});await expectTitle(gw,'G 7');send('add',gr);await msg('getGlobalSettings',gr);await expectTitle(gr,'G 7');press(gw);assert.equal((await msg('setGlobalSettings',gw)).settings.probeCount,8);await expectTitle(gw,'WAIT');await expectTitle(gr,'WAIT');await msg('getGlobalSettings',gw);send('didReceiveGlobalSettings',gw,{settings:{probeCount:8}});await expectTitle(gw,'G 8');await expectTitle(gr,'G 8');press(gr);await msg('getGlobalSettings',gr);
  const page=ctxFor('page');send('add',page);await expectTitle(page,'P 0');press(page);await expectTitle(page,'P 1');send('setactive',page,{active:false});press(page);await sleep(150);assert(!inbox.some(m=>m.cmd==='setTitle'&&m.code===undefined&&m.param?.actionid===page.actionid));send('setactive',page,{active:true});await expectTitle(page,'P 1');
  const hk=ctxFor('hotkey');send('add',hk);await expectTitle(hk,'READY');press(hk);assert.equal((await next(m=>m.cmd==='hotkey'&&m.code===undefined)).keylist,'Ctrl+A');await expectTitle(hk,'SENT');
  const url=ctxFor('url');send('add',url);await expectTitle(url,'READY');press(url);assert.equal((await next(m=>m.cmd==='openurl'&&m.code===undefined)).url,'https://example.com');await expectTitle(url,'SENT');
  const {pathToFileURL}=require('node:url'),{EventEmitter}=require('node:events');
  const {systemRequest,runSystem}=await import(pathToFileURL(path.join(root,'system.js')).href);
  for(const [kind,code] of [['volumeup',175],['volumedown',174],['mute',173]]){const r=systemRequest(kind);assert(r.args.at(-1).includes('keybd_event('+code+','));await runSystem(kind,{platform:'win32',exec:(file,args,opts,cb)=>{assert.equal(file,r.file);assert.deepEqual(args,r.args);cb(null);}});}
  await runSystem('launch',{platform:'win32',start:(file,args)=>{assert(file.toLowerCase().endsWith('calc.exe'));const p=new EventEmitter();p.unref=()=>{};queueMicrotask(()=>p.emit('spawn'));return p;}});
  await assert.rejects(runSystem('mute',{platform:'linux'}),/Windows only/);
  console.log('REFERENCE_ENCODER_SYSTEM_OK: encoder events/feedback, loopback HTTP, global settings, active lifecycle, SDK hotkey/url, mocked OS process dispatch');
  console.log('REFERENCE_LIFECYCLE_OK: clock, timer, settings, inspector contract, down/up/hold');
  console.log('REFERENCE_COUNTER_OK: official SDK registration, run once, independent instances, active/clear lifecycle');
 }finally{
  socket?.terminate();
  if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(resolve=>child.once('exit',resolve)),sleep(2000)]);}
  await new Promise(resolve=>server.close(resolve));
  require('node:fs').rmSync(logDir,{recursive:true,force:true});
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
