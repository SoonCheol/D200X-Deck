'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{spawn}=require('node:child_process');
const root=path.resolve(process.argv[2]||'');
const {WebSocketServer}=require(path.join(root,'node_modules','ws'));
const manifest=require(path.join(root,'manifest.json'));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function main(){
 const server=new WebSocketServer({host:'127.0.0.1',port:0});
 let child,socket;
 try{
  await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
  const inbox=[];
  server.on('connection',ws=>{socket=ws;ws.on('error',()=>{});ws.on('message',raw=>inbox.push(JSON.parse(String(raw))));});
  child=spawn(process.execPath,[path.join(root,manifest.CodePath),'127.0.0.1',String(server.address().port),'en'],{cwd:root,stdio:'ignore',windowsHide:true});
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
  assert.equal(manifest.Version,'0.1.1');assert.equal(manifest.Actions.length,8);
  for(const [i,action] of manifest.Actions.slice(1).entries()){
   const kind=action.UUID.split('.').pop(),ctx={uuid:action.UUID,key:i+'_1',actionid:'extra-'+i};
   const check=async exp=>{const m=await next(m=>m.code===undefined&&(exp.cmd?m.cmd===exp.cmd&&m.param?.actionid===ctx.actionid:m.cmd==='state'&&m.param?.statelist?.some(s=>s.actionid===ctx.actionid)));const v=exp.cmd?m.param:m.param.statelist[0];assert.equal(v.uuid,ctx.uuid);assert.equal(v.key,ctx.key);for(const [k,value] of Object.entries(exp))if(k!=='cmd')assert.equal(v[k],value);};
   send('add',ctx);await check(expected[kind][0]);press(ctx);await check(expected[kind][1]);press(ctx);await check(expected[kind][2]);send('clear',{}, {param:[ctx]});
   console.log('REFERENCE_DISPLAY_OK '+kind);
  }
  console.log('REFERENCE_COUNTER_OK: official SDK registration, run once, independent instances, active/clear lifecycle');
 }finally{
  socket?.terminate();
  if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(resolve=>child.once('exit',resolve)),sleep(2000)]);}
  await new Promise(resolve=>server.close(resolve));
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
