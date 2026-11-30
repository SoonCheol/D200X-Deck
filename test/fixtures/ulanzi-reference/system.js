import { execFile,spawn } from 'node:child_process';
import { join } from 'node:path';
const media={volumeup:0xAF,volumedown:0xAE,mute:0xAD};
export function systemRequest(kind,env=process.env){
 const root=env.SystemRoot||'C:\\Windows';
 if(kind==='launch')return {file:join(root,'System32','calc.exe'),args:[]};
 if(!Object.hasOwn(media,kind))throw Error('Unsupported operation');
 const code=media[kind];
 const script="Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class ProbeMedia { [DllImport(\"user32.dll\")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra); }'; [ProbeMedia]::keybd_event("+code+",0,0,[UIntPtr]::Zero); [ProbeMedia]::keybd_event("+code+",0,2,[UIntPtr]::Zero)";
 return {file:join(root,'System32','WindowsPowerShell','v1.0','powershell.exe'),args:['-NoProfile','-NonInteractive','-Command',script]};
}
export function runSystem(kind,{platform=process.platform,exec=execFile,start=spawn}={}){
 if(platform!=='win32')return Promise.reject(Error('Windows only'));
 const {file,args}=systemRequest(kind);
 return new Promise((resolve,reject)=>{
  if(kind==='launch'){const p=start(file,args,{detached:true,stdio:'ignore',windowsHide:false});p.once('error',reject);p.once('spawn',()=>{p.unref();resolve();});}
  else exec(file,args,{windowsHide:true,timeout:10000},err=>err?reject(err):resolve());
 });
}
