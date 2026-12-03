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
  await open(x);await confirmStart(a);
  await Promise.all([open(x),open(x)]);assert.equal((await read(a)).trim().split(/\r?\n/).length,1);
  await open(y);await confirmStart(b);
  await close(x,false);assert.equal(await waitFile(a,'closed.txt'),'normal');
  const yPid=Number((await read(b)).split('|')[0]);assert.doesNotThrow(()=>process.kill(yPid,0));
  await close(y,true);await assert.rejects(fs.stat(path.join(b,'closed.txt')),e=>e.code==='ENOENT');
  assert.throws(()=>process.kill(yPid,0),e=>e.code==='ESRCH');
 }finally{for(const file of [x,y])await close(file,true).catch(()=>{});}
});
