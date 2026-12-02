'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {createProgramActions,nativeRequest}=require('./windows-program.cjs');
const dir=process.env.II_PROGRAM_TEST_DIR;
test('Windows EXE launch, duplicate suppression, graceful and force close, full-path isolation',{skip:process.platform!=='win32'||!dir},async()=>{
 const source=path.join(dir,'ii-program-probe.exe'),a=path.join(dir,'a'),b=path.join(dir,'b');
 await fs.mkdir(a,{recursive:true});await fs.mkdir(b,{recursive:true});
 const x=path.join(a,'ii-program-probe.exe'),y=path.join(b,'ii-program-probe.exe');
 await fs.copyFile(source,x);await fs.copyFile(source,y);
 const request=p=>nativeRequest(p,{exe:path.join(dir,'ii-program-helper.exe')});
 const {run}=createProgramActions({request});
 const open=filePath=>run('open-application',{filePath,target:'file',args:'"space value" 테스트',foreground:false,preventDuplicate:true});
 const close=(filePath,force)=>run('close-local-app',{filePath,force});
 const marker=d=>path.join(d,'started.txt');
 const wait=async predicate=>{for(let i=0;i<100;i++){try{if(await predicate())return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Probe timeout');};
 const read=d=>fs.readFile(marker(d),'utf8');
 try{
  await open(x);await wait(async()=> (await read(a)).includes('|'+a+'|space value;테스트'));
  await Promise.all([open(x),open(x)]);assert.equal((await read(a)).trim().split(/\r?\n/).length,1);
  await open(y);await wait(async()=> (await read(b)).includes('|'+b+'|space value;테스트'));
  await close(x,false);await wait(async()=> (await fs.readFile(path.join(a,'closed.txt'),'utf8'))==='normal');
  const yPid=Number((await read(b)).split('|')[0]);assert.doesNotThrow(()=>process.kill(yPid,0));
  await close(y,true);await assert.rejects(fs.stat(path.join(b,'closed.txt')),e=>e.code==='ENOENT');
  assert.throws(()=>process.kill(yPid,0),e=>e.code==='ESRCH');
 }finally{for(const file of [x,y])await close(file,true).catch(()=>{});}
});
