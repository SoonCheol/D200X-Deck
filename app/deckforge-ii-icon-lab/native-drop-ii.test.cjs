'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const stage=process.env.DF_II_DROP_STAGE;
const {NativeDropHost,physicalSlots,nativeDropPath}=require('./native-drop-host-ii.cjs');
test('physical slots respect zoom, negative origin and reserved wide key',()=>{
 const r={index:0,x:10,y:20,width:30,height:40},b={x:-800,y:100,width:500,height:400};
 const convert=p=>({x:p.x*2,y:p.y*2});
 assert.deepEqual(physicalSlots([r,{...r,index:12,x:60}],b,1.25,convert),[{index:0,x:-1574,y:250,width:74,height:100},{index:12,x:-1450,y:250,width:76,height:100}]);
 for(const bad of [[{...r,index:13}],[{...r,x:-1}],[{...r,width:600}],[r,r]])assert.deepEqual(physicalSlots(bad,b,1,convert),[]);
 assert.equal(nativeDropPath(path.join('resources','app.asar','editor')),path.join('resources','app.asar.unpacked','editor','native-drop-helper.exe'));
});
test('host ready, virtual source, stale events, cancellation, exit and stop',()=>{
 const child=new EventEmitter(),sent=[],events=[],diagnostics=[];
 child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();
 child.stdin.on('data',data=>sent.push(JSON.parse(String(data))));child.kill=()=>{child.killed=true;};
 const host=new NativeDropHost('editor',e=>events.push(e),(name,fields)=>diagnostics.push([name,fields]),{platform:'win32',spawn:()=>child});
 const receive=m=>child.stdout.write(JSON.stringify(m)+'\n');
 host.warm();assert.equal(host.ready,false);receive({type:'ready'});assert.equal(host.ready,true);
 assert.equal(host.start('one','1',[{index:0}],true),true);assert.equal(sent[0].virtualSource,true);
 receive({type:'result',id:'stale'});assert.equal(events.length,0);
 receive({type:'entered',id:'one'});assert.equal(events[0].type,'entered');
 host.cancel('stale');assert.equal(host.active,'one');host.cancel('one');assert.equal(sent[1].type,'hide');
 receive({type:'result',id:'one'});assert.equal(events.length,2);
 assert.equal(host.start('two','1',[{index:0}]),true);child.emit('exit',1);assert.equal(host.ready,false);assert.equal(host.active,null);assert.equal(events.at(-1).id,'two');
 assert.ok(diagnostics.some(([name])=>name==='exit'));host.stop();
 const other=new EventEmitter();other.stdin=new PassThrough();other.stdout=new PassThrough();other.stderr=new PassThrough();other.kill=()=>{other.killed=true;};
 const stopped=new NativeDropHost('editor',()=>{},()=>{},{platform:'win32',spawn:()=>other});stopped.warm();stopped.stop();assert.equal(other.killed,true);assert.equal(stopped.child,null);other.stdout.end();child.stdout.end();
});
test('staged II host and retained editor contract',{skip:!stage},()=>{
 const ed=path.join(stage,'editor');
 assert.ok(fs.readFileSync(path.join(ed,'native-drop-host-ii.cjs')).equals(fs.readFileSync(path.join(__dirname,'native-drop-host-ii.cjs'))));
 for(const n of ['native-drop-host.cjs','native-drop-helper.cs','build-native-drop-helper.cjs','NativeDropProbe.cs'])assert.equal(fs.existsSync(path.join(ed,n)),false);
 const main=fs.readFileSync(path.join(stage,'main.cjs'),'utf8'),editor=fs.readFileSync(path.join(ed,'editor.js'),'utf8');
 assert.ok(main.includes("require('./editor/native-drop-host-ii.cjs')"));
 for(const token of ['nativeSlotUnchanged','nativeDropWarning','iiLocalGridDrag','inspectDroppedTarget','importFusionDraggedCommand'])assert.ok(editor.includes(token),token);
});
