'use strict';
const {execFile}=require('node:child_process');
const {D200XTransport}=require('./editor/transport.cjs');
const {Deck}=require('./lib/deck.js');
const {EventEmitter}=require('node:events');
const {buildPage,buildKeyUpdate}=require('./page-ii.cjs');
// Exempt only the known non-USB color helper.
function isConflictingApp(n){
 return typeof n==='string'&&!/^DeckForgeColor\.exe$/i.test(n)&&/^(?:(?:ulanzi|deckforge)(?![ _-]*ii(?:[ _.-]|$))|D200X Animation Test)/i.test(n);
}
function conflictingApps(){
 if(process.platform!=='win32')return Promise.resolve([]);
 return new Promise((resolve,reject)=>execFile('tasklist.exe',['/FO','CSV','/NH'],{windowsHide:true,timeout:5000,maxBuffer:2*1024*1024},(err,out)=>{
  if(err)return reject(err);
  resolve(out.split(/\r?\n/).map(s=>/^"([^"]+)"/.exec(s)?.[1]).filter(isConflictingApp));
 }));
}
function createDeviceHost({send,log,check=conflictingApps}){
 let transport=null,monitor=null,generation=0,checking=false,paused=false,attaching=false;
 const status=()=>transport?{...transport.deck.status(),enabled:true,paused,brightness:transport.brightness}:{connected:false,message:attaching?'연결 준비 중':'연결 버튼을 누르세요.',enabled:attaching,paused:false};
 function detach(message='연결 해제'){
  ++generation;attaching=false;paused=false;clearInterval(monitor);monitor=null;
  const old=transport;transport=null;old?.stop();log('usb-detach',{message});send('status',{connected:false,message,enabled:false});
 }
 async function attach(fakeDeck=null){
  if(transport||attaching)return status();
  const mine=++generation;attaching=true;paused=false;send('status',status());
  try{if(!fakeDeck){const conflicts=await check();if(mine!==generation)return status();if(conflicts.length)throw Error('먼저 기존 DeckForge 및 Ulanzi Studio를 종료하세요: '+conflicts.join(', '));}}catch(e){if(mine===generation)detach(String(e.message||e));throw e;}
  if(mine!==generation)return status();attaching=false;
  const deck=fakeDeck||new Deck();
  if(!fakeDeck){deck._wideMode='blank';deck._clockMs=0;const open=deck.connectAsync.bind(deck);deck.connectAsync=async()=>{const conflicts=await check();if(mine!==generation)return false;if(conflicts.length)throw Error('다른 편집기가 실행 중입니다: '+conflicts.join(', '));return open();};}
  const t=new D200XTransport({deck,directImages:true,buildPage,buildKeyUpdate});transport=t;
  for(const event of ['status','key','synced','error-message'])t.on(event,value=>{if(transport!==t||paused&&event==='key')return;log('usb-'+event,typeof value==='object'?value:{message:value});send(event,event==='status'?{...value,enabled:true,paused}:value);});
  t.on('diagnostic',value=>log('usb-diagnostic',value));
  if(!fakeDeck)monitor=setInterval(async()=>{if(checking||transport!==t)return;checking=true;try{const conflicts=await check();if(transport===t&&conflicts.length){log('usb-conflict',{processes:conflicts});detach('다른 편집기 실행 감지 · USB 연결 해제: '+conflicts.join(', '));}}catch(e){if(transport===t){log('usb-conflict-check-error',{message:String(e.message||e)});detach('다른 편집기 실행 여부 확인 실패 · USB 연결 해제');}}finally{checking=false;}},3000);
  try{await t.start();}catch(e){if(transport===t)detach(String(e.message||e));throw e;}return status();
 }
 function sync(images,mode,live,token){
  if(!transport)return false;
  if(!Array.isArray(images)||images.length!==14||!['blank','clock','stats'].includes(mode)||typeof token!=='string'||!token)throw Error('잘못된 화면 전송 요청');
  const seen=new Set();const values=images.map(({index,png,format='png'})=>{
   if(!Number.isInteger(index)||index<0||index>13||seen.has(index)||typeof png!=='string')throw Error('잘못된 이미지 슬롯');
   seen.add(index);const bytes=Buffer.from(png,'base64');
   const valid=format==='png'?bytes.length>=24&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&bytes.readUInt32BE(16)===(index===13?392:196)&&bytes.readUInt32BE(20)===196:format==='gif'&&index<13&&bytes.length>=14&&/^GIF8[79]a$/.test(bytes.subarray(0,6).toString())&&bytes.readUInt16LE(6)===196&&bytes.readUInt16LE(8)===196&&bytes.at(-1)===0x3b;
   if(!valid)throw Error('잘못된 장치 이미지 형식 또는 크기');
   return {index,png:bytes,format};
  });
  transport.schedule(values,mode,false,token);return true;
 }
 function requireDevice(){if(!transport?.deck.connected)throw Error('D200X 미연결');return transport;}
 function setPaused(value){if(!transport)throw Error('D200X 미연결');paused=!!value;const current=status();send('status',current);log('usb-input-pause',{paused});return current;}
 return {attach,detach,sync,status,setPaused,brightness:value=>requireDevice().setSafeBrightness(value),adjust:(direction,count)=>requireDevice().adjustBrightness(direction,count),sleep:()=>requireDevice().sleepDisplay()};
}
class TestDeck extends EventEmitter{
 constructor(){super();this.connected=false;this.pages=[];this.keys=[];}
 status(){return {connected:this.connected,message:'CI 가상 HID'};}
 async connectAsync(){this.connected=true;this.emit('status',this.status());return true;}
 disconnect(){this.connected=false;this.emit('status',this.status());}
 setWideMode(){} sendFrame(){} setBrightness(){} setSleepTime(){}
 pushPage(zip){this.pages.push(zip);}
 pushKey(zip){this.keys.push(zip);}
}
module.exports={createDeviceHost,TestDeck,isConflictingApp};
