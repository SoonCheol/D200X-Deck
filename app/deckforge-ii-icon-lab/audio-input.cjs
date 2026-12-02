'use strict';
const {spawn}=require('node:child_process'),{createInterface}=require('node:readline');
const script=String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class DFIIAudioKeys {
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  public static void Tap(byte vk, int count) {
    for(int i=0;i<count;i++) {
      keybd_event(vk,0,0,UIntPtr.Zero);
      keybd_event(vk,0,2,UIntPtr.Zero);
    }
  }
}
'@
[Console]::WriteLine('READY')
while($null -ne ($line=[Console]::ReadLine())) {
  if($line -eq 'probe') { [Console]::WriteLine('OK'); continue }
  if($line -cmatch '^(173|174|175) (1|2|5|10)$') {
    $key=[byte]$Matches[1];$count=[int]$Matches[2]
    if($key -eq 173 -and $count -ne 1) { [Console]::WriteLine('ERR'); continue }
    try { [DFIIAudioKeys]::Tap($key,$count); [Console]::WriteLine('OK') }
    catch { [Console]::WriteLine('ERR') }
  } else { [Console]::WriteLine('ERR') }
}
`;
function audioCommand(args){
 if(!args||!['volume','mute'].includes(args.target)||
   (args.target==='mute'?args.direction!==0:![-1,1].includes(args.direction))||
   ![1,2,5,10].includes(args.count??1)||(args.target==='mute'&&(args.count??1)!==1))
  throw Error('지원하지 않는 음량 조절 동작입니다.');
 return (args.target==='mute'?173:args.direction>0?175:174)+' '+(args.count??1);
}
function createAudioInput({launch=()=>spawn('powershell.exe',['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,stdio:['pipe','pipe','pipe']}),startupMs=15000,requestMs=3000}={}){
 let session=null,closed=false;
 function fail(s,error){
  if(s.dead)return;
  s.dead=true;clearTimeout(s.timer);
  if(session===s)session=null;
  s.rejectReady(error);
  for(const p of s.pending.splice(0))p.reject(error);
  s.lines.close();s.child.stdin.destroy();s.child.kill();
 }
 function pump(s){
  if(s.dead||!s.ready||!s.pending.length||s.sending)return;
  s.sending=true;clearTimeout(s.timer);
  s.timer=setTimeout(()=>fail(s,Error('음량 입력 응답 시간 초과')),requestMs);
  s.child.stdin.write(s.pending[0].command+'\n',error=>{if(error)fail(s,error);});
 }
 function start(){
  if(closed)throw Error('음량 입력 처리기 종료됨');
  if(session)return session;
  const child=launch(),s={child,lines:createInterface({input:child.stdout}),pending:[],ready:false,dead:false,sending:false,timer:null};
  s.promise=new Promise((resolve,reject)=>{s.resolveReady=resolve;s.rejectReady=reject;});s.promise.catch(()=>{});
  session=s;
  child.stderr.resume();
  child.on('error',e=>fail(s,e));child.stdin.on('error',e=>fail(s,e));
  child.on('close',()=>fail(s,Error('음량 입력 처리기 종료됨')));
  s.timer=setTimeout(()=>fail(s,Error('음량 입력 처리기 초기화 시간 초과')),startupMs);
  s.lines.on('line',line=>{
   const message=line.trim();
   if(!s.ready&&message==='READY'){clearTimeout(s.timer);s.ready=true;s.resolveReady(true);pump(s);return;}
   if(!s.ready||!s.sending||!['OK','ERR'].includes(message)){fail(s,Error('잘못된 음량 입력 응답'));return;}
   clearTimeout(s.timer);s.sending=false;
   const p=s.pending.shift();
   if(message==='OK')p.resolve(true);else p.reject(Error('Windows 음량 입력 실패'));
   pump(s);
  });
  return s;
 }
 async function request(command){
  const s=start();
  return new Promise((resolve,reject)=>{s.pending.push({command,resolve,reject});pump(s);});
 }
 return {warm:async()=>start().promise,adjust:async args=>request(audioCommand(args)),probe:()=>request('probe'),close(){closed=true;if(session)fail(session,Error('음량 입력 처리기 종료됨'));}};
}
module.exports={audioCommand,createAudioInput};
