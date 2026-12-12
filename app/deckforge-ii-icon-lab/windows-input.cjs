'use strict';
const path=require('node:path'),{spawn}=require('node:child_process'),{createInterface}=require('node:readline');
// Independent II input planner. Existing UI supplies its canonical hotkey descriptor.
const names=new Set(['adjust-windows','scroll-windows','edit-history','switch-windows','send-hotkey','system-shortcut','media-control','type-text','paste-text']);
const steps=new Set([1,2,5,10]);
const ext=k=>[0x21,0x22,0x23,0x24,0x25,0x26,0x27,0x28,0x2d,0x2e,0x5b,0x5c,0xa3,0xa5].includes(k)?1:0;
const chord=(held,key,count=1,scan=0,flags=ext(key))=>{
 const rows=held.map(k=>[k,0,ext(k)]);
 for(let i=0;i<count;i++)rows.push([key,scan,flags],[key,scan,flags|2]);
 return rows.concat(held.slice().reverse().map(k=>[k,0,ext(k)|2]));
};
const media={previous:0xb1,playpause:0xb3,next:0xb0,stop:0xb2,mute:0xad,up:0xaf,down:0xae};
const shortcuts={
 'screenshot':{capture:[[0x5b,0x10],0x53]},
 'clipboard-edit':{copy:[[0x11],0x43],paste:[[0x11],0x56],cut:[[0x11],0x58]},
 'window-state':{maximize:[[0x5b],0x26],minimize:[[0x5b],0x28]},
 'window-monitor':{left:[[0x5b,0x10],0x25],right:[[0x5b,0x10],0x27]},
 'explorer-open':{open:[[0x5b],0x45]},
 'brush-size':{increase:[[],0xdd],decrease:[[],0xdb]},
 'timeline-step':{next:[[],0x27],previous:[[],0x25]},
 'timeline-zoom':{in:[[0x11],0xbb],out:[[0x11],0xbd]}
};
const bad=()=>{throw Error('지원하지 않는 Windows 입력입니다.');};
const countOf=a=>{const c=a.count??1;if(!steps.has(c))bad();return c;};
const dirOf=a=>{if(a.direction!==1&&a.direction!==-1)bad();return a.direction;};
function plan(name,a,resolveHotkey){
 if(!a||typeof a!=='object'||!names.has(name))bad();
 let rows,copy;
 switch(name){
  case 'adjust-windows': {
   const c=countOf(a);
   if(a.target==='mute'||a.target==='zoom-reset'){
    if(a.direction!==0||c!==1)bad();
    if(a.target==='mute')return {wire:'A|M'};
    rows=chord([0x11],0x30);break;
   }
   const d=dirOf(a);
   if(a.target==='volume')return {wire:'A|'+(d*c)};
   else if(a.target==='zoom')rows=chord([0x11],d>0?0xbb:0xbd,c);
   else bad();
   break;
  }
  case 'scroll-windows':{
   if(!['vertical','horizontal'].includes(a.axis))bad();
   const d=dirOf(a),c=countOf(a),h=a.axis==='horizontal';
   return {wire:'W|'+(h?4096:2048)+','+(120*d*c*(h?1:-1))};
  }
  case 'edit-history':
   if(!['undo','redo'].includes(a.operation))bad();
   rows=chord([0x11],a.operation==='undo'?0x5a:0x59,countOf(a));break;
  case 'switch-windows':{
   const d=dirOf(a),c=countOf(a);
   if(a.target==='window')rows=chord(d<0?[0x12,0x10]:[0x12],0x09,c);
   else if(a.target==='desktop')rows=chord([0x11,0x5b],d<0?0x25:0x27,c);
   else bad();break;
  }
  case 'send-hotkey':{
   const p=resolveHotkey(a.keys);
   if(!p||!Array.isArray(p.held)||!Number.isInteger(p.key))bad();
   rows=chord(p.held,p.key,1,p.scan||0,p.extended?1:ext(p.key));break;
  }
  case 'media-control':
   if(!Object.hasOwn(media,a.operation))bad();
   rows=chord([],media[a.operation]);break;
  case 'system-shortcut':{
   if(!Object.hasOwn(shortcuts,a.target)||!Object.hasOwn(shortcuts[a.target],a.operation))bad();
   const [held,key]=shortcuts[a.target][a.operation];rows=chord(held,key);break;
  }
  case 'type-text':
  case 'paste-text':
   if(typeof a.text!=='string'||a.text.length>2048||typeof a.enter!=='boolean')bad();
   if(name==='paste-text'){copy=a.text;rows=chord([0x11],0x56);}
   else {rows=[];for(let i=0;i<a.text.length;i++){const u=a.text.charCodeAt(i);rows.push([0,u,4],[0,u,6]);}}
   if(a.enter)rows.push(...chord([],0x0d));
   if(!rows.length)return null;break;
 }
 return {wire:'K|'+rows.map(r=>r.join(',')).join(';'),copy};
}
function physicalExe(directory){
 const parent=path.dirname(directory);
 return path.join(path.basename(parent)==='app.asar'?path.join(parent+'.unpacked',path.basename(directory)):directory,'ii-input-helper.exe');
}
function createTransport({launch=()=>spawn(physicalExe(__dirname),[],{windowsHide:true,stdio:['pipe','pipe','pipe']}),startupMs=5000,responseMs=3000}={}){
 let session=null,closed=false;
 function retire(s,error){
  if(s.dead)return;s.dead=true;clearTimeout(s.timer);
  if(session===s)session=null;s.rejectReady(error);
  for(const row of s.pending.splice(0))row.reject(error);
  s.reader.close();s.child.stdin.destroy();s.child.kill();
 }
 function flush(s){
  if(s.dead||!s.ready||s.busy||!s.pending.length)return;
  const item=s.pending[0];
  // A POP clipboard paste owns the queue through its foreground preflight
  // and final guarded send. No unrelated request may interleave.
  const preflight=!!item.foreground&&!item.checked;
  if(!preflight)try{item.before?.();}catch(e){s.pending.shift();item.reject(e);flush(s);return;}
  s.busy=true;s.timer=setTimeout(()=>retire(s,Error('Windows 입력 응답 시간 초과')),responseMs);
  s.child.stdin.write((preflight?'F':item.wire)+'\n',e=>{if(e)retire(s,e);});
 }
 function start(){
  if(closed)throw Error('Windows 입력 처리기 종료됨');
  if(session)return session;
  const child=launch(),s={child,pending:[],ready:false,busy:false,dead:false,timer:null};
  s.reader=createInterface({input:child.stdout});
  s.readyPromise=new Promise((resolve,reject)=>{s.resolveReady=resolve;s.rejectReady=reject;});s.readyPromise.catch(()=>{});
  session=s;
  child.stderr.resume();child.on('error',e=>retire(s,e));child.stdin.on('error',e=>retire(s,e));child.on('close',()=>retire(s,Error('Windows 입력 처리기 종료됨')));
  s.timer=setTimeout(()=>retire(s,Error('Windows 입력 처리기 시작 시간 초과')),startupMs);
  s.reader.on('line',line=>{
   if(s.dead)return;
   const value=line.trim();
   if(!s.ready&&value==='READY'){clearTimeout(s.timer);s.ready=true;s.resolveReady(true);flush(s);return;}
   const item=s.pending[0],preflight=!!item?.foreground&&!item.checked;
   const foreground=(item?.wire==='F'||item?.wire==='C'||preflight)&&/^F\|(?:0|[1-9][0-9]{0,19}:[1-9][0-9]{0,9}:[1-9][0-9]{0,9})$/.test(value);
   const imageReply=!preflight&&(item?.wire.startsWith('I|')||item?.wire.startsWith('J|'))&&value.length<=87400&&/^I\|(?:0|[A-Za-z0-9+/]+={0,2})$/.test(value);
   if(!s.ready||!s.busy||(!foreground&&!imageReply&&!['OK','ERR'].includes(value))){retire(s,Error('잘못된 Windows 입력 응답'));return;}
   clearTimeout(s.timer);s.busy=false;
   if(preflight){
    if(foreground&&value.slice(2)===item.foreground)item.checked=true;
    else{s.pending.shift();item.reject(Error('POP 대상 창이 변경되었습니다.'));}
    flush(s);return;
   }
   const row=s.pending.shift();if(foreground||imageReply)row.resolve(value.slice(2));else if(value==='OK'&&row.wire!=='F'&&row.wire!=='C'&&!row.wire.startsWith('I|')&&!row.wire.startsWith('J|'))row.resolve(true);else row.reject(Error('Windows 입력 전송 실패'));
   flush(s);
  });
  return s;
 }
 async function send(wire,before,foreground){
  const s=start();return new Promise((resolve,reject)=>{s.pending.push({wire,before,foreground,checked:false,resolve,reject});flush(s);});
 }
 return {send,warm:async()=>start().readyPromise,probe:()=>send('P'),close(){closed=true;if(session)retire(session,Error('Windows 입력 처리기 종료됨'));}};
}
function decodePopImage(encoded){
 if(typeof encoded!=='string'||encoded==='0'||encoded.length>87384||encoded.length%4!==0)return null;
 const bytes=Buffer.from(encoded,'base64');
 if(bytes.length%2!==0||bytes.toString('base64')!==encoded)return null;
 const image=bytes.toString('utf16le');
 if(!/^(?:[a-z]:\\|\\\\)/i.test(image)||image.includes('\0')||image.length>32767)return null;
 return image;
}
function validPopTicket(target){return typeof target==='string'&&/^[1-9][0-9]{0,19}:[1-9][0-9]{0,9}:[1-9][0-9]{0,9}$/.test(target);}
function createInputActions({resolveHotkey,clipboard,transport=createTransport()}){
 return {has:name=>names.has(name),async run(name,args){
  const p=plan(name,args,resolveHotkey);if(!p)return false;
  return transport.send(p.wire,p.copy===undefined?undefined:()=>clipboard.writeText(p.copy));
 },async capturePopForeground(){const target=await transport.send('F');return target==='0'?null:target;},
 async capturePopTarget(){const target=await transport.send('C');return target==='0'?null:target;},
 async readPopTargetApp(target){if(!validPopTicket(target))return null;return decodePopImage(await transport.send('J|'+target));},
 async activatePopTarget(target,original,before){if(!validPopTicket(target)||!validPopTicket(original))return false;return transport.send('T|'+target+'|'+original,before);},
 async readPopForegroundApp(target){
  if(typeof target!=='string'||!/^[1-9][0-9]{0,19}:[1-9][0-9]{0,9}:[1-9][0-9]{0,9}$/.test(target))return null;
  return decodePopImage(await transport.send('I|'+target));
 },
 async sendPopHotkey(keys,target,before){
  if(typeof target!=='string'||!/^[1-9][0-9]{0,19}:[1-9][0-9]{0,9}:[1-9][0-9]{0,9}$/.test(target))throw Error('POP 대상 창이 없습니다.');
  const p=plan('send-hotkey',{keys},resolveHotkey);
  return transport.send('G|'+target+'|'+p.wire,before);
 },async sendPopText(text,enter,mode,target,before){
  if(typeof target!=='string'||!/^[1-9][0-9]{0,19}:[1-9][0-9]{0,9}:[1-9][0-9]{0,9}$/.test(target))throw Error('POP 대상 창이 없습니다.');
  if(!['typing','clipboard'].includes(mode))bad();
  const p=plan(mode==='clipboard'?'paste-text':'type-text',{text,enter},resolveHotkey);
  if(!p)return false;
  const wire='G|'+target+'|'+p.wire;
  if(p.copy===undefined)return transport.send(wire,before);
  return transport.send(wire,()=>{before?.();clipboard.writeText(p.copy);},target);
 },warm:()=>transport.warm(),probe:()=>transport.probe(),close:()=>transport.close()};
}
module.exports={plan,createTransport,createInputActions,physicalExe};
