'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {createAudioInput,audioCommand}=require('../app/deckforge-ii-icon-lab/audio-input.cjs');
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(){
 const children=[],commands=[];
 const launch=()=>{
  const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();
  child.kill=()=>{child.killed=true;child.stdout.end();child.stderr.end();};
  child.stdin.on('data',b=>{commands.push(String(b).trim());});
  children.push(child);return child;
 };
 return {children,commands,worker:createAudioInput({launch,startupMs:1000,requestMs:1000})};
}
test('fixed audio allowlist and preserved step sizes',()=>{
 assert.equal(audioCommand({target:'volume',direction:1,count:5}),'175 5');
 assert.equal(audioCommand({target:'volume',direction:-1,count:10}),'174 10');
 assert.equal(audioCommand({target:'mute',direction:0}),'173 1');
 for(const args of [{target:'zoom',direction:1},{target:'mute',direction:0,count:2},{target:'volume',direction:0},{target:'volume',direction:1,count:3}])assert.throws(()=>audioCommand(args));
});
test('rapid changes use one warm process and preserve order',async()=>{
 const {children,commands,worker}=fixture();
 try{
  const warm=worker.warm(),p=Array.from({length:100},(_,i)=>worker.adjust({target:'volume',direction:i%2?1:-1,count:2}));
  assert.equal(children.length,1);assert.equal(commands.length,0);
  const child=children[0];child.stdout.write('READY\n');await warm;
  for(let i=0;i<100;i++){await tick();assert.equal(commands.length,i+1);assert.equal(commands[i],i%2?'175 2':'174 2');child.stdout.write('OK\n');}
  assert((await Promise.all(p)).every(Boolean));assert.equal(children.length,1);
 }finally{worker.close();}
 assert(children[0].killed);
});
test('worker failure rejects pending input without replay and next request restarts',async()=>{
 const {children,commands,worker}=fixture();
 try{
  const a=worker.adjust({target:'mute',direction:0}),b=worker.adjust({target:'volume',direction:1});
  const rejected=Promise.allSettled([a,b]);children[0].stdout.write('READY\n');await tick();
  children[0].emit('close',1);assert((await rejected).every(x=>x.status==='rejected'));assert.equal(commands.length,1);
  const next=worker.probe();children[1].stdout.write('READY\n');await tick();assert.equal(commands[1],'probe');children[1].stdout.write('OK\n');assert(await next);
 }finally{worker.close();}
 await assert.rejects(worker.probe());
});
test('real Windows worker compiles once and handles 100 side-effect-free probes',{skip:process.platform!=='win32'},async()=>{
 const worker=createAudioInput();
 try{await worker.warm();const start=performance.now();const results=await Promise.all(Array.from({length:100},()=>worker.probe()));assert(results.every(Boolean));console.log('II_AUDIO_WARM_PROBE_OK: 100 protocol round trips in '+Math.round(performance.now()-start)+'ms (no audio input)');}
 finally{worker.close();}
});
