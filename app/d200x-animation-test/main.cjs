'use strict';
const {app,BrowserWindow,ipcMain,dialog}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFile}=require('node:child_process'),{randomBytes}=require('node:crypto'),{performance}=require('node:perf_hooks'),assert=require('node:assert/strict');
const {Deck}=require('./lib/deck'),P=require('./lib/protocol'),{archive,encodeGif}=require('./archive.cjs');
const mock=process.argv.includes('--self-test');
app.setPath('userData',mock?fs.mkdtempSync(path.join(os.tmpdir(),'d200x-anim-ci-')):path.join(app.getPath('appData'),'D200X-Animation-Test'));
const session=randomBytes(5).toString('hex');
const logPath=path.join(app.getPath('userData'),'animation-'+session+'.jsonl');
fs.mkdirSync(path.dirname(logPath),{recursive:true});
let win,deck=null,attaching=false,busy=false,generation=0,seq=0,monitor=null,checking=false;
const packets=[];
let keepaliveEnabled=true,keepaliveTimer=null,lastWriteAt=0,keepaliveCount=0;
const keepalivePeriod=5000,keepalivePayload=Buffer.from('2|0|0|00:00:00|0','ascii');
function keepaliveTick(now=performance.now()){
 if(!keepaliveEnabled||!deck?.connected||busy||attaching||now-lastWriteAt<keepalivePeriod)return false;
 const d=deck,start=performance.now();
 try{d.sendFrame(0,P.PROTO.CLOCK,keepalivePayload);lastWriteAt=performance.now();keepaliveCount++;const result={proto:'0x06',count:keepaliveCount,writeMs:lastWriteAt-start,hidBytes:1025};log('keepalive',result);notify('keepalive',result);return true;}
 catch(e){log('keepalive-error',{message:String(e.message||e)});if(deck===d)disconnect('연결 유지 신호 실패: '+e.message);return false;}
}
function setKeepalive(value){if(typeof value!=='boolean')throw Error('invalid keepalive setting');keepaliveEnabled=value;log('keepalive-setting',{enabled:value});return value;}
function log(event,data={}){fs.appendFileSync(logPath,JSON.stringify({at:new Date().toISOString(),session,event,...data})+'\n');}
function notify(event,data){if(win&&!win.isDestroyed())win.webContents.send('test:'+event,data);}
function conflicts(){
 if(mock)return Promise.resolve([]);
 return new Promise((resolve,reject)=>execFile('tasklist.exe',['/FO','CSV','/NH'],{windowsHide:true,timeout:5000,maxBuffer:2*1024*1024},(err,out)=>{
  if(err)return reject(err);
  resolve(out.split(/\r?\n/).map(s=>/^"([^"]+)"/.exec(s)?.[1]).filter(n=>n&&/^(ulanzi|deckforge)/i.test(n)));
 }));
}
function disconnect(reason='연결 해제'){
 generation++;clearInterval(monitor);monitor=null;clearInterval(keepaliveTimer);keepaliveTimer=null;const old=deck;deck=null;old?.disconnect?.(reason);log('disconnect',{reason});notify('status',{connected:false,message:reason});
}
async function connect(){
 if(deck?.connected)return {connected:true,message:'연결됨'};
 if(attaching)throw Error('연결 중');
 attaching=true;const token=++generation;
 try{
  const active=await conflicts();if(active.length)throw Error('먼저 종료: '+[...new Set(active)].join(', '));
  if(token!==generation)throw Error('연결 취소');
  if(mock){deck={connected:true,sendFrame(){},disconnect(){this.connected=false;}};}
  else{
   const d=new Deck();deck=d;d._wideMode='blank';d._clockMs=0;
   d.on('error',e=>log('device-error',{message:String(e)}));
   d.on('key',e=>{if(deck===d&&e.index<13&&e.pressed)notify('key',e.index);});
   d.on('status',s=>{if(deck!==d)return;const info=s.info?{firmware:s.info.Dversion||null}:null;log('device-status',{connected:s.connected,message:s.message,info});if(!s.connected&&!attaching){disconnect(s.message);return;}notify('status',{connected:s.connected,message:s.message,info});});
   if(!await d.connectAsync()){const reason=d.status().message;disconnect(reason);throw Error(reason);}
   if(token!==generation||deck!==d){d.disconnect();throw Error('연결 취소');}
   monitor=setInterval(async()=>{if(checking||deck!==d)return;checking=true;try{const a=await conflicts();if(deck===d&&a.length)disconnect('다른 편집기 실행 감지: '+a.join(', '));}catch(e){if(deck===d)disconnect('프로세스 확인 실패: '+e.message);}finally{checking=false;}},3000);
  }
  lastWriteAt=performance.now();keepaliveCount=0;clearInterval(keepaliveTimer);keepaliveTimer=setInterval(()=>keepaliveTick(),250);
  log('connect',{mock,keepaliveEnabled,info:mock?null:{firmware:deck.info?.Dversion||null}});
  return {connected:true,message:mock?'CI 가상 HID':'D200X 연결됨'};
 }finally{attaching=false;}
}
async function send(req){
 if(!deck?.connected)throw Error('D200X 미연결');
 if(busy)throw Error('previous write still active');
 busy=true;const d=deck,token=generation,start=performance.now();
 try{
  const {kind,items,level,naming}=req;
  const {payload,manifest}=await archive(items,kind,level,naming,session+'_'+(++seq));
  const zipMs=performance.now()-start;
  if(deck!==d||generation!==token||!d.connected)throw Error('전송 취소');
  const proto=kind==='page'?P.PROTO.PAGE:P.PROTO.KEY,begin=performance.now();
  d.sendFrame(0,proto,payload);lastWriteAt=performance.now();
  const reports=Math.ceil((payload.length+8)/1024);
  const result={seq,kind,proto:'0x'+proto.toString(16).padStart(2,'0'),slots:items.map(x=>x.index+1),formats:items.map(x=>x.format),level,naming,zipBytes:payload.length,reports,hidBytes:reports*1025,zipMs,writeMs:performance.now()-begin,totalMs:performance.now()-start};
  log('write',result);
  if(mock)packets.push({...result,manifest});
  return result;
 }catch(error){log('write-error',{message:String(error.message||error)});throw error;}
 finally{busy=false;}
}
function handle(name,fn){ipcMain.handle('test:'+name,(event,...args)=>{if(event.sender!==win?.webContents||event.senderFrame!==win.webContents.mainFrame)throw Error('invalid sender');return fn(...args);});}
async function selfTest(){
 const run=js=>win.webContents.executeJavaScript(js);
 const result=await run(`(async()=>{try{if(typeof window.animationSelfTest!=='function')throw Error('UI initialization failed: self-test function missing; cards='+document.querySelectorAll('.card').length);await window.animationSelfTest();return {ok:true};}catch(e){return {ok:false,message:String(e?.stack||e)};}})()`);
 assert.equal(result.ok,true,result.message);
 assert(packets.some(x=>x.kind==='page'&&x.formats.includes('gif')));
 assert(packets.some(x=>x.kind==='key'&&x.slots[0]===3&&x.formats[0]==='gif'));
 assert(packets.some(x=>x.kind==='key'&&x.slots[0]===5&&x.formats[0]==='gif'));
 assert(packets.some(x=>x.kind==='page'&&x.manifest['3_0'].ViewParam[0].Text.length>20));
 assert(packets.some(x=>x.kind==='key'&&x.slots[0]===9&&x.formats[0]==='png'));
 const count=packets.length;await new Promise(r=>setTimeout(r,250));assert.equal(packets.length,count,'freeze must stop image writes');
 const ka=keepaliveCount;assert.equal(keepaliveEnabled,true);assert.equal(keepaliveTick(lastWriteAt+5001),true);assert.equal(keepaliveCount,ka+1);assert.equal(packets.length,count,'keepalive must not resend images');
 setKeepalive(false);assert.equal(keepaliveTick(lastWriteAt+5001),false);assert.equal(keepaliveCount,ka+1);setKeepalive(true);
 const resumed=await run(`(async()=>{try{await window.animationResumeSelfTest();return {ok:true};}catch(e){return {ok:false,message:String(e?.stack||e)};}})()`);assert.equal(resumed.ok,true,resumed.message);
 const restored=packets.slice(count);assert(restored.some(x=>x.kind==='page'),'resume must resend baseline');assert(restored.some(x=>x.kind==='key'&&x.slots[0]===5&&x.formats[0]==='gif'),'resume must restore GIF');
 assert.equal(restored.filter(x=>x.kind==='key'&&x.slots[0]===5&&x.formats[0]==='gif').length,1,'unrelated toggle must not resend GIF');
 assert.equal(restored.filter(x=>x.kind==='page').length,1,'blocked PAGE must not resend images');
 const multiStart=packets.length;
 const multi=await run(`(async()=>{try{await window.animationMultiSelfTest();return {ok:true};}catch(e){return {ok:false,message:String(e?.stack||e)};}})()`);assert.equal(multi.ok,true,multi.message);
 const load=packets.slice(multiStart);assert.equal(load.filter(x=>x.kind==='page').length,1,'multi mode baseline only');
 const gifs=load.filter(x=>x.kind==='key'&&x.formats[0]==='gif');assert.deepEqual(gifs.map(x=>x.slots[0]),Array.from({length:13},(_,i)=>i+1),'each GIF uploaded once in order');
 assert.equal(new Set(gifs.map(x=>x.manifest[Object.keys(x.manifest)[0]].ViewParam[0].Icon)).size,13,'distinct GIF file names');
 const off=load.filter(x=>x.kind==='key'&&x.formats[0]==='png');assert.equal(off.length,1);assert.deepEqual(off[0].slots,[7]);
 const idleCount=packets.length;await new Promise(r=>setTimeout(r,300));assert.equal(packets.length,idleCount,'multi mode no periodic image upload');
 console.log('D200X_ANIMATION_TEST_OK: actual renderer toggles, GIF page/key, native text, PNG key, independent off, freeze, keepalive, resume restore, GIF/PAGE isolation, 13 concurrent GIFs with independent KEY writes; mocked HID only');
 app.exit(0);
}
if(!mock&&!app.requestSingleInstanceLock()){app.quit();}else app.whenReady().then(async()=>{
 win=new BrowserWindow({width:1180,height:860,minWidth:840,minHeight:650,show:!mock,title:'D200X Animation Test 0.1.2',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
 win.webContents.on('console-message',(_event,details)=>{if(mock||details.level==='error')console.log('RENDERER:',details.message,details.sourceId,details.lineNumber);});
 win.webContents.on('preload-error',(_event,filename,error)=>console.error('PRELOAD:',filename,error));
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.webContents.on('will-navigate',e=>e.preventDefault());
 handle('connect',connect);handle('disconnect',()=>disconnect());handle('send',send);handle('keepalive',setKeepalive);
 handle('gif',(frames,delay)=>{const start=performance.now(),data=encodeGif(frames,delay);log('gif-encode',{frames:frames.length,delay,bytes:data.length,ms:performance.now()-start});return data.toString('base64');});
 handle('note',(slot,value)=>{if(!Number.isInteger(slot)||slot<0||slot>12||!['미확인','정상','느림','끊김','정지','검은 화면','다른 버튼 영향'].includes(value))throw Error('invalid observation');log('observation',{slot:slot+1,value});});
 handle('mark',(event,data)=>{if(!['freeze','resume','toggle','late-frame','error','mix-page','test-mode','load-settled','load-observation'].includes(event))throw Error('invalid event');log(event,{data});});
 handle('save',async()=>{const result=await dialog.showSaveDialog(win,{defaultPath:'D200X-animation-'+session+'.jsonl',filters:[{name:'JSON Lines',extensions:['jsonl']}]});if(result.canceled)return null;fs.copyFileSync(logPath,result.filePath);return result.filePath;});
 await win.loadFile(path.join(__dirname,'index.html'));
 log('start',{mock,version:app.getVersion()});
 if(mock)await selfTest();
}).catch(e=>{console.error(e);app.exit(1);});
app.on('window-all-closed',()=>{disconnect('종료');app.quit();});
app.on('before-quit',()=>{if(deck)disconnect('종료');});
