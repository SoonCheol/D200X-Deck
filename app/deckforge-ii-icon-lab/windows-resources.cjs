'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{pathToFileURL}=require('node:url');
const win=path.win32;
const PROGRAM=/\.(exe|lnk|bat|cmd)$/i;
const AUDIO=/\.(mp3|wav|flac|ogg|m4a|aac)$/i;
function createResources({validatePath,getFileIcon,readShortcut,describeExecutable=async()=>'',extractIcon=async()=>null,stat=fs.stat,platform=process.platform}={}){
 if(typeof validatePath!=='function')throw TypeError('Path validator required');
 async function existing(value,kind){
  if(platform!=='win32')throw Error('Windows에서만 지원합니다.');
  const file=validatePath(value);
  if(kind==='audio'&&!AUDIO.test(file))throw Error('지원하지 않는 오디오 파일 확장자입니다.');
  if(kind==='program'&&!PROGRAM.test(file))throw Error('실행 파일 또는 바로가기를 선택하세요.');
  if(!(await stat(file)).isFile())throw Error('일반 파일을 지정하세요.');
  return file;
 }
 async function inspect(value){
  const filePath=await existing(value,'program'),extension=win.extname(filePath).toLowerCase();
  const shortcut=extension==='.lnk'?readShortcut(filePath):null;
  const targetPath=typeof shortcut?.target==='string'&&win.isAbsolute(shortcut.target)?shortcut.target:filePath;
  let displayName=win.parse(extension==='.lnk'?filePath:targetPath).name;
  if(/\.exe$/i.test(targetPath)){
   try{const title=String(await describeExecutable(targetPath)||'').trim();if(title&&title.length<=150)displayName=title;}catch{}
  }
  let iconDataUrl='';
  try{
   const custom=typeof shortcut?.icon==='string'&&shortcut.icon.trim()?shortcut.icon:null;
   const image=await extractIcon(custom||targetPath,custom&&Number.isInteger(shortcut.iconIndex)?shortcut.iconIndex:0)||
    await getFileIcon(extension==='.lnk'?filePath:targetPath,{size:'large'});
   if(image&&!image.isEmpty()){
    const data=image.toDataURL();
    if(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data))iconDataUrl=data;
   }
  }catch{}
  return {path:filePath,name:displayName,icon:iconDataUrl};
 }
 async function audioUrl(a){return pathToFileURL(await existing(a?.filePath,'audio'),{windows:true}).href;}
 return {inspect,audioUrl};
}
// Same Windows resource APIs and at most the same two on-demand process calls as 0.3.58.
// This is resource inspection only, never part of button input or program execution.
function createWindowsResourceProviders({execFileAsync,nativeImage}){
 const ps=(script,env,timeout,maxBuffer)=>execFileAsync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout,maxBuffer,env:{...process.env,...env}});
 const describeExecutable=async file=>{
  const script="$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; $info=(Get-Item -LiteralPath $env:II_RESOURCE_PATH).VersionInfo; @($info.FileDescription,$info.ProductName) | Where-Object {$_ -and $_.Trim()} | Select-Object -First 1";
  const {stdout}=await ps(script,{II_RESOURCE_PATH:file},5000,4096);return String(stdout||'').trim();
 };
 const extractIcon=async(file,index=0)=>{
  if(!win.isAbsolute(file))return null;
  try{
   const {stdout}=await ps(ICON_SCRIPT,{II_RESOURCE_PATH:file,II_RESOURCE_INDEX:String(index)},8000,1024*1024);
   const image=nativeImage.createFromBuffer(Buffer.from(String(stdout||'').trim(),'base64'));
   return image.isEmpty()?null:image;
  }catch{return null;}
 };
 return {describeExecutable,extractIcon};
}
const ICON_SCRIPT=`$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class IIResourceIcon {
 [DllImport("shell32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
 public static extern int SHDefExtractIconW(string file,int index,uint flags,out IntPtr icon,IntPtr small,uint size);
 [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr icon);
}
'@
$h=[IntPtr]::Zero
try {
 $hr=[IIResourceIcon]::SHDefExtractIconW($env:II_RESOURCE_PATH,[int]$env:II_RESOURCE_INDEX,0,[ref]$h,[IntPtr]::Zero,256)
 if($hr -eq 0 -and $h -ne [IntPtr]::Zero) {
  $image=[System.Drawing.Icon]::FromHandle($h)
  try {
   $bitmap=$image.ToBitmap()
   try {
    $memory=New-Object System.IO.MemoryStream
    try { $bitmap.Save($memory,[System.Drawing.Imaging.ImageFormat]::Png); [Console]::Write([Convert]::ToBase64String($memory.ToArray())) }
    finally { $memory.Dispose() }
   } finally { $bitmap.Dispose() }
  } finally { $image.Dispose() }
 }
} finally { if($h -ne [IntPtr]::Zero){[void][IIResourceIcon]::DestroyIcon($h)} }`;
module.exports={createResources,createWindowsResourceProviders};
