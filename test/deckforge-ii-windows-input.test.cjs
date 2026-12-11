'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream'),{spawn}=require('node:child_process');
const {plan,createTransport,createInputActions}=require('../app/deckforge-ii-icon-lab/windows-input.cjs');
const p=(name,args)=>plan(name,args,()=>({held:[17],key:65}));
test('volume, mute, zoom, wheel, history, switches and hotkeys preserve direction and count',()=>{
 assert.equal(p('adjust-windows',{target:'volume',direction:1,count:2}).wire,'A|2');
 assert.equal(p('adjust-windows',{target:'volume',direction:-1}).wire,'A|-1');
 assert.equal(p('adjust-windows',{target:'mute',direction:0}).wire,'A|M');
 for(const count of [1,2,5,10])for(const direction of [-1,1])assert.equal(p('adjust-windows',{target:'volume',direction,count}).wire,'A|'+direction*count);
 assert.throws(()=>p('adjust-windows',{target:'volume',direction:0,count:1}));
 assert.equal(p('adjust-windows',{target:'zoom',direction:1}).wire,'K|17,0,0;187,0,0;187,0,2;17,0,2');
 assert.equal(p('scroll-windows',{axis:'vertical',direction:1,count:5}).wire,'W|2048,-600');
 assert.equal(p('scroll-windows',{axis:'horizontal',direction:-1}).wire,'W|4096,-120');
 assert.equal(p('edit-history',{operation:'redo'}).wire,'K|17,0,0;89,0,0;89,0,2;17,0,2');
 assert.equal(p('switch-windows',{target:'desktop',direction:-1}).wire,'K|17,0,0;91,0,1;37,0,1;37,0,3;91,0,3;17,0,2');
 assert.equal(p('send-hotkey',{keys:'Ctrl+A'}).wire,'K|17,0,0;65,0,0;65,0,2;17,0,2');
 assert.equal(p('media-control',{operation:'playpause'}).wire,'K|179,0,0;179,0,2');
 assert.equal(p('system-shortcut',{target:'clipboard-edit',operation:'copy'}).wire,'K|17,0,0;67,0,0;67,0,2;17,0,2');
 assert.equal(p('type-text',{text:'한',enter:true}).wire,'K|0,54620,4;0,54620,6;13,0,0;13,0,2');
 assert.equal(p('paste-text',{text:'a',enter:false}).copy,'a');
 assert.throws(()=>p('adjust-windows',{target:'volume',direction:1,count:3}));
 assert.throws(()=>p('system-shortcut',{target:'__proto__',operation:'copy'}));
 assert.throws(()=>p('media-control',{operation:'constructor'}));
});
function fake(){
 const children=[],commands=[];
 const launch=()=>{const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{child.killed=true;child.stdout.end();child.stderr.end();};child.stdin.on('data',v=>commands.push(String(v).trim()));children.push(child);return child;};
 return {children,commands,transport:createTransport({launch,startupMs:1000,responseMs:1000})};
}
test('one worker, FIFO including clipboard, failure no replay, next call recovers',async()=>{
 const {children,commands,transport}=fake(),writes=[];
 const engine=createInputActions({transport,resolveHotkey:()=>null,clipboard:{writeText:t=>writes.push(t)}});
 try {
  const warm=engine.warm();
  const pending=Array.from({length:100},(_,i)=>engine.run('adjust-windows',{target:'volume',direction:i%2?1:-1}));
  const paste=engine.run('paste-text',{text:'last',enter:false});
  assert.equal(children.length,1);assert.equal(commands.length,0);assert.deepEqual(writes,[]);
  children[0].stdout.write('READY\n');await warm;
  for(let i=0;i<100;i++){assert.equal(commands.length,i+1);assert.equal(commands[i],i%2?'A|1':'A|-1');children[0].stdout.write('OK\n');}
  assert.deepEqual(writes,['last']);children[0].stdout.write('OK\n');assert((await Promise.all([...pending,paste])).every(Boolean));
  const failed=Promise.allSettled([engine.run('media-control',{operation:'mute'}),engine.run('media-control',{operation:'up'})]);
  children[0].emit('close',1);assert((await failed).every(x=>x.status==='rejected'));assert.equal(commands.length,102);
  const next=engine.probe();children[1].stdout.write('READY\n');children[1].stdout.write('OK\n');assert(await next);assert.equal(commands[102],'P');
 }finally{engine.close();}
});
test('POP foreground ticket and guarded shortcut preserve the existing input planner',async()=>{
 const {children,commands,transport}=fake();
 const engine=createInputActions({transport,resolveHotkey:()=>({held:[17],key:65}),clipboard:{writeText(){throw Error('unexpected clipboard');}}});
 try{
  const target=engine.capturePopForeground();children[0].stdout.write('READY\n');
  assert.equal(commands[0],'F');children[0].stdout.write('F|123:456:789\n');assert.equal(await target,'123:456:789');
  const action=engine.sendPopHotkey('Ctrl+A','123:456:789');assert.equal(commands[1],'G|123:456:789|K|17,0,0;65,0,0;65,0,2;17,0,2');children[0].stdout.write('ERR\n');await assert.rejects(action);
  const invalidated=engine.sendPopHotkey('Ctrl+A','123:456:789',()=>{throw Error('cancelled');});await assert.rejects(invalidated,/cancelled/);assert.equal(commands.length,2);
  const good=engine.sendPopHotkey('Ctrl+A','123:456:789');children[0].stdout.write('OK\n');assert.equal(await good,true);
  await assert.rejects(engine.sendPopHotkey('Ctrl+A','0'));
 }finally{engine.close();}
});
test('POP text reuses native Unicode and clipboard plans; clipboard preflight holds FIFO and blocks wrong target',async()=>{
 const {children,commands,transport}=fake(),writes=[];
 const engine=createInputActions({transport,resolveHotkey:()=>null,clipboard:{writeText:t=>writes.push(t)}});
 const ticket='123:456:789';
 try{
  const warm=engine.warm();children[0].stdout.write('READY\n');await warm;
  const typing=engine.sendPopText('한',true,'typing',ticket);
  assert.equal(commands[0],'G|'+ticket+'|K|0,54620,4;0,54620,6;13,0,0;13,0,2');children[0].stdout.write('OK\n');assert(await typing);
  const rejected=engine.sendPopText('no',false,'clipboard',ticket);
  assert.equal(commands[1],'F');children[0].stdout.write('F|1:2:3\n');await assert.rejects(rejected);assert.deepEqual(writes,[]);
  const cancelled=engine.sendPopText('cancel',false,'clipboard',ticket,()=>{throw Error('cancelled');});
  assert.equal(commands[2],'F');children[0].stdout.write('F|'+ticket+'\n');await assert.rejects(cancelled,/cancelled/);assert.deepEqual(writes,[]);
  const paste=engine.sendPopText('한글 ABC',true,'clipboard',ticket);
  const next=engine.probe();assert.equal(commands[3],'F');assert.equal(commands.length,4);assert.deepEqual(writes,[]);
  children[0].stdout.write('F|'+ticket+'\n');assert.deepEqual(writes,['한글 ABC']);assert.equal(commands[4],'G|'+ticket+'|K|17,0,0;86,0,0;86,0,2;17,0,2;13,0,0;13,0,2');
  children[0].stdout.write('OK\n');assert(await paste);assert.equal(commands[5],'P');children[0].stdout.write('OK\n');assert(await next);
  await assert.rejects(engine.sendPopText('a'.repeat(2049),false,'typing',ticket));await assert.rejects(engine.sendPopText('a',false,'other',ticket));await assert.rejects(engine.sendPopText('a',false,'typing','0'));
 }finally{engine.close();}
});
test('POP read-only foreground image preserves Unicode path and falls back safely',async()=>{
 const {children,commands,transport}=fake(),engine=createInputActions({transport,resolveHotkey:()=>null,clipboard:{writeText(){throw Error('unexpected clipboard');}}});
 const ticket='123:456:789',image='C:\\CI\\한글.exe';
 try{
  const read=engine.readPopForegroundApp(ticket);children[0].stdout.write('READY\n');
  assert.equal(commands[0],'I|'+ticket);
  children[0].stdout.write('I|'+Buffer.from(image,'utf16le').toString('base64')+'\n');assert.equal(await read,image);
  const changed=engine.readPopForegroundApp(ticket);children[0].stdout.write('I|0\n');assert.equal(await changed,null);
  const bad=engine.readPopForegroundApp(ticket);children[0].stdout.write('I|'+Buffer.from('relative.exe','utf16le').toString('base64')+'\n');assert.equal(await bad,null);
  assert.equal(await engine.readPopForegroundApp('0'),null);assert.equal(commands.length,3);
  const next=engine.probe();assert.equal(commands[3],'P');children[0].stdout.write('OK\n');assert(await next);
 }finally{engine.close();}
});
test('compiled Windows helper validation-mode round trips', {skip:!process.env.II_INPUT_TEST_EXE},async()=>{
 const transport=createTransport({launch:()=>spawn(process.env.II_INPUT_TEST_EXE,['--validate'],{windowsHide:true,stdio:['pipe','pipe','pipe']})});
 try{await transport.warm();const start=performance.now();const requests=Array.from({length:200},(_,i)=>transport.send(i%2?'A|1':'W|2048,-120'));assert((await Promise.all(requests)).every(Boolean));await assert.rejects(transport.send('W|0,120'));await assert.rejects(transport.send('A|3'));assert(await transport.send('A|M'));assert(await transport.probe());assert.equal(await transport.send('F'),'1:2:3');assert.equal(Buffer.from(await transport.send('I|1:2:3'),'base64').toString('utf16le'),'C:\\CI\\한글.exe');assert.equal(await transport.send('I|4:5:6'),'0');assert(await transport.send('G|1:2:3|K|65,0,0;65,0,2'));await assert.rejects(transport.send('G|4:5:6|K|65,0,0;65,0,2'));await assert.rejects(transport.send('G|1:2:3|W|2048,-120'));assert(await transport.send('G|1:2:3|K|0,54620,4;0,54620,6;13,0,0;13,0,2'));await assert.rejects(transport.send('G|4:5:6|K|0,54620,4;0,54620,6'));console.log('II_POP_FOREGROUND_GUARD_OK: validation-only matching and mismatched targets; no actual OS input');console.log('II_NATIVE_INPUT_ROUNDTRIP_OK: 200 validated commands in '+Math.round(performance.now()-start)+'ms; no actual OS input');}
 finally{transport.close();}
});
