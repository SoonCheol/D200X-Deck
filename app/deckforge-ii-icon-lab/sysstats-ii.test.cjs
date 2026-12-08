'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{PassThrough,Writable}=require('node:stream');
const fs=require('node:fs'),path=require('node:path');
const {createStats,helperPath}=require('./sysstats-ii.cjs');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await wait(5);}assert.ok(fn(),'condition timed out');}
function fake(){
 const c=new EventEmitter();c.stdout=new PassThrough();c.stderr=new PassThrough();
 c.commands=[];c.killed=false;c.stdin=new Writable({write(chunk,enc,cb){c.commands.push(String(chunk));cb();}});
 c.kill=()=>{c.killed=true;c.emit('close',0);};
 c.reply=line=>c.stdout.write(line+'\n');return c;
}
test('CPU delta, memory and inactive preview without spawning',()=>{
 let idle=100,user=100,calls=0;
 const s=createStats({platform:'win32',launch:()=>{calls++;throw Error('unexpected');},cpuRead:()=>[{times:{idle,user,sys:0,nice:0,irq:0}}],totalmem:()=>100,freemem:()=>25});
 assert.equal(s.cpuPercent(),0);idle=125;user=175;assert.equal(s.cpuPercent(),75);assert.equal(s.memPercent(),75);
 s.sample(v=>assert.equal(v.gpuStatus,'inactive'));s.gpuPercent();assert.equal(calls,0);s.stop();
});
test('single on-demand worker, zero vs failure, stop, stale response and restart',async()=>{
 const children=[];const s=createStats({platform:'win32',intervalMs:10,stopMs:20,startupMs:300,responseMs:300,launch:()=>{const c=fake();children.push(c);return c;}});
 try{
  s.start();s.start();assert.equal(children.length,1);const c=children[0];
  c.reply('READY');await until(()=>c.commands.includes('SAMPLE\n'));
  c.reply('OK|0');await until(()=>s.latest().gpuStatus==='ok');assert.equal(s.latest().gpu,0);
  await until(()=>c.commands.filter(x=>x==='SAMPLE\n').length>=2);
  c.reply('UNAVAILABLE|no_data');await until(()=>s.latest().gpuStatus==='unavailable');
  assert.equal(s.latest().gpuError,'no_data');assert.equal(s.latest().gpuUpdatedAt,null);
  await until(()=>c.commands.filter(x=>x==='SAMPLE\n').length>=3);
  c.reply('OK|82');await until(()=>s.latest().gpu===82);
  s.stop();assert.equal(s.latest().gpuStatus,'inactive');c.reply('OK|99');
  s.start();assert.equal(children.length,1);await until(()=>c.killed);await until(()=>children.length===2);
  assert.notEqual(s.latest().gpu,99);
  s.stop(true);assert.equal(children[1].killed,true);
 }finally{s.stop(true);}
});
test('timeout, bounded restart, unsupported platform and packaged helper path',async()=>{
 const children=[];const s=createStats({platform:'win32',intervalMs:10,startupMs:25,stopMs:5,retryMs:100,launch:()=>{const c=fake();children.push(c);return c;}});
 try{s.start();await until(()=>s.latest().gpuError==='startup-timeout');assert.equal(s.latest().gpuStatus,'error');await until(()=>children[0].killed);await until(()=>children.length===2);}
 finally{s.stop(true);}
 const unsupported=createStats({platform:'linux',launch:()=>{throw Error('unexpected');}});
 unsupported.start();assert.equal(unsupported.latest().gpuStatus,'unavailable');unsupported.stop();
 assert.equal(helperPath(path.join('test','app.asar')),path.join('test','app.asar.unpacked','ii-gpu-stats.exe'));
});
if(process.env.DF_II_STATS_STAGE)test('staging uses one II stats module and includes compiled native worker',()=>{
 const root=path.resolve(process.env.DF_II_STATS_STAGE);
 assert.strictEqual(require(path.join(root,'lib','sysstats.js')),require(path.join(root,'sysstats-ii.cjs')));
 assert.deepEqual(fs.readFileSync(path.join(root,'sysstats-ii.cjs')),fs.readFileSync(require.resolve('./sysstats-ii.cjs')));
 assert.ok(fs.statSync(path.join(root,'ii-gpu-stats.exe')).size>0);
});
