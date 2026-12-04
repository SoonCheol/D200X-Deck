'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {createProgramActions,nativeRequest}=require('./windows-program.cjs');
const dir=process.env.II_PROGRAM_TEST_DIR;
test('Windows EXE launch, duplicate suppression, graceful and force close, full-path isolation',{skip:process.platform!=='win32'||!dir},async(t)=>{
 const source=path.join(dir,'ii-program-probe.exe'),a=path.join(dir,'a'),b=path.join(dir,'b');
 await fs.mkdir(a,{recursive:true});await fs.mkdir(b,{recursive:true});
 const x=path.join(a,'ii-program-probe.exe'),y=path.join(b,'ii-program-probe.exe');
 await fs.copyFile(source,x);await fs.copyFile(source,y);
 const request=(p,opts)=>nativeRequest(p,{...opts,exe:path.join(dir,'ii-program-helper.exe')});
 const {run}=createProgramActions({request});
 const open=filePath=>run('open-application',{filePath,target:'file',args:'"space value" 테스트',foreground:false,preventDuplicate:true});
 const close=(filePath,force)=>run('close-local-app',{filePath,force});
 const marker=d=>path.join(d,'started.txt');
 const read=d=>fs.readFile(marker(d),'utf8');
 const waitFile=async(d,name)=>{
  const file=path.join(d,name);
  for(let i=0;i<150;i++){
   try{return await fs.readFile(file,'utf8');}catch(e){if(e.code!=='ENOENT')throw e;}
   try{const error=await fs.readFile(path.join(d,'error.txt'),'utf8');throw Error('Probe exception: '+error);}catch(e){if(e.code!=='ENOENT')throw e;}
   await new Promise(r=>setTimeout(r,100));
  }
  throw Error('Probe timeout: '+file+'; files: '+(await fs.readdir(d)).join(', '));
 };
 const confirmStart=async d=>{
  const row=(await waitFile(d,'started.txt')).trim().split('|');
  assert.match(row[0],/^\d+$/,'process ID');
  assert.equal((await fs.realpath(row[1])).toLowerCase(),(await fs.realpath(d)).toLowerCase(),'working directory');
  assert.equal(row[2],'space value;테스트','command-line arguments');
  assert.equal(await waitFile(d,'shown.txt'),'shown','interactive window');
 };
 try{
  const launchAt=performance.now();await open(x);assert(performance.now()-launchAt<10000,'open must not wait for inherited stdio or 20s timeout');await confirmStart(a);
  await Promise.all([open(x),open(x)]);assert.equal((await read(a)).trim().split(/\r?\n/).length,1);
  // A real interactive desktop may be absent on a Windows CI worker.
  // Never treat a skipped foreground scenario as a foreground success.
  const focusState=await waitFile(a,'focus.txt');
  if(focusState.startsWith('unavailable')){
   t.diagnostic('II_PROGRAM_FOREGROUND_UNVERIFIED: no foreground HWND in CI desktop');
   await open(y);await confirmStart(b);
  }else{
   const focusOpen=filePath=>run('open-application',{filePath,target:'file',args:'"space value" 테스트',foreground:true,preventDuplicate:true});
   const waitFocus=async(d,wanted)=>{
    for(let i=0;i<100;i++){try{if((await fs.readFile(path.join(d,'focus.txt'),'utf8'))===wanted)return;}catch(e){if(e.code!=='ENOENT'&&e.code!=='EBUSY')throw e;}await new Promise(r=>setTimeout(r,50));}
    throw Error('Foreground probe mismatch: '+wanted);
   };
   await focusOpen(y);await confirmStart(b);await waitFocus(b,'foreground|normal');
   await fs.writeFile(path.join(a,'minimize.txt'),'minimize');
   await waitFocus(a,'background|minimized');
   await focusOpen(x);await waitFocus(a,'foreground|normal');
   assert.equal((await read(a)).trim().split(/\r?\n/).length,1,'restore must not create duplicate');
   await focusOpen(y);await waitFocus(b,'foreground|normal');
   assert.equal((await read(b)).trim().split(/\r?\n/).length,1,'focus must not create duplicate');
   t.diagnostic('II_PROGRAM_FOREGROUND_OK: new launch, competing window, minimized restore, duplicate suppression');
  }
  await run('open-application',{filePath:x,target:'file',args:'--background',foreground:false,preventDuplicate:false});
  for(let i=0;i<100&&(await read(a)).trim().split(/\r?\n/).length<2;i++)await new Promise(r=>setTimeout(r,50));
  assert.equal((await read(a)).trim().split(/\r?\n/).length,2,'background peer started');
  const xPids=(await read(a)).trim().split(/\r?\n/).map(row=>Number(row.split('|')[0]));
  assert(xPids.length===2&&xPids.every(pid=>Number.isInteger(pid)&&pid>0)&&xPids[0]!==xPids[1]);
  const [windowPid,backgroundPid]=xPids;
  const yPid=Number((await read(b)).split('|')[0]);
  const waitExit=async(pid,label)=>{
   for(let i=0;i<100;i++){
    try{process.kill(pid,0);}catch(e){if(e.code==='ESRCH')return;throw e;}
    await new Promise(r=>setTimeout(r,50));
   }
   throw Error('Probe process did not exit: '+label+' PID '+pid);
  };
  t.diagnostic('II_PROGRAM_CLOSE_NORMAL_REQUEST');
  await close(x,false);assert.equal(await waitFile(a,'closed.txt'),'normal');
  // FormClosed is emitted before the WinForms process has actually exited.
  // Do not enumerate a tearing-down process in the next independent force test.
  await waitExit(windowPid,'normal window');
  assert.doesNotThrow(()=>process.kill(backgroundPid,0));
  assert.doesNotThrow(()=>process.kill(yPid,0));
  t.diagnostic('II_PROGRAM_CLOSE_NORMAL_EXIT_OK');
  await close(x,true);await waitExit(backgroundPid,'background peer');
  assert.doesNotThrow(()=>process.kill(yPid,0));
  t.diagnostic('II_PROGRAM_CLOSE_FORCE_X_OK');
  await close(y,true);await waitExit(yPid,'isolated peer');
  t.diagnostic('II_PROGRAM_CLOSE_FORCE_Y_OK');await assert.rejects(fs.stat(path.join(b,'closed.txt')),e=>e.code==='ENOENT');
  assert.throws(()=>process.kill(yPid,0),e=>e.code==='ESRCH');
 }finally{for(const file of [x,y])await close(file,true).catch(()=>{});}
});
