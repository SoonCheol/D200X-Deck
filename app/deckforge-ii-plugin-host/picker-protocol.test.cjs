'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {UlanziHost}=require('./host.cjs'),{createSystemBridge}=require('./system-bridge.cjs');
const root=path.resolve(process.argv[2]),{WebSocketServer,WebSocket}=require(path.join(root,'node_modules','ws'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
 const picked=path.join(root,'manifest.json'),calls=[],closed=[];
 let selected=picked;
 const system=createSystemBridge({selectDialog:async v=>{calls.push(v);return selected;},closePlugin:id=>closed.push(id)});
 const host=new UlanziHost({WebSocketServer,system});
 try{
  const {uuid}=await host.start(root,{trusted:true}),c={uuid:uuid+'.settings',key:'0_0',actionid:'picker'};
  host.mount(uuid,c);const handle=await host.openInspector(uuid,c),u=new URL(handle.url);
  const ws=new WebSocket('ws://127.0.0.1:'+u.searchParams.get('port'),{origin:u.origin}),messages=[];
  ws.on('message',data=>messages.push(JSON.parse(String(data))));
  await new Promise((ok,fail)=>{ws.once('open',ok);ws.once('error',fail);});
  ws.send(JSON.stringify({cmd:'connected',code:0,...c}));
  const until=async fn=>{const end=Date.now()+5000;while(Date.now()<end){const v=fn();if(v)return v;await sleep(10);}throw Error('Picker protocol timeout');};
  await until(()=>messages.find(m=>m.cmd==='paramfromapp'));
  ws.send(JSON.stringify({cmd:'selectdialog',...c,type:'file',filter:'file(*.json)'}));
  const m=await until(()=>messages.find(m=>m.cmd==='selectdialog'));
  assert.deepEqual(m,{cmd:'selectdialog',...c,type:'file',filter:'file(*.json)',path:picked.replace(/\\/g,'/'),code:0,cmdType:'REQUEST'});
  selected=null;messages.length=0;ws.send(JSON.stringify({cmd:'selectdialog',...c,type:'folder'}));await until(()=>calls.length===2);await sleep(100);assert.equal(messages.length,0);
  await host.stop(uuid);assert.deepEqual(closed,[uuid]);
  console.log('ULANZI_PICKER_PROTOCOL_OK: registered original PI context, REQUEST response, cancel and stop cleanup');
 }finally{await host.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
