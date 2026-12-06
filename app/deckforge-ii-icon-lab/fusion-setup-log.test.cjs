'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFusionSetupLog,RETENTION_MS}=require('./fusion-setup-log.cjs');
test('recent records, restart retention, bounded file and corrupt rows',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ii-fusion-log-')),file=path.join(dir,'fusion-setup.jsonl');
 let time=Date.UTC(2026,11,6);
 try{
  let log=createFusionSetupLog(dir,{now:()=>time,maxBytes:512});
  log.write({phase:'old'});time+=RETENTION_MS+1;
  log.write({phase:'new'});assert(!fs.readFileSync(file,'utf8').includes('"old"'));
  fs.appendFileSync(file,'bad json\n');
  log=createFusionSetupLog(dir,{now:()=>time,maxBytes:512});
  assert(!fs.readFileSync(file,'utf8').includes('bad json'));
  for(let i=0;i<40;i++)log.write({phase:'health',index:i});
  assert(fs.statSync(file).size<=512);
  const rows=fs.readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);assert.equal(rows.at(-1).index,39);
  time+=RETENTION_MS+1;createFusionSetupLog(dir,{now:()=>time,maxBytes:512});assert(!fs.existsSync(file));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('logging failure does not interrupt connection',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ii-fusion-log-'));
 try{const file=path.join(dir,'not-a-directory');fs.writeFileSync(file,'x');assert.doesNotThrow(()=>createFusionSetupLog(file).write({phase:'start'}));}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
