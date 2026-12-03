'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
require('../deckforge-ii-seal/verify.cjs').verify();
if(process.platform!=='win32'||process.arch!=='x64')throw Error('Windows x64 build required');
const stage=path.resolve(__dirname,'../deckforge-ii-lab-build','deckforge-ii-icon-lab');
if(!fs.statSync(stage).isDirectory()||fs.lstatSync(stage).isSymbolicLink())throw Error('Independent runtime staging required');
const compiler=path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
execFileSync(process.execPath,[path.join(__dirname,'build-windows-input.cjs'),path.join(__dirname,'windows-input.cs'),stage],{stdio:'inherit'});
for(const [source,name,flags,selfTest] of [
 ['windows-program-native.cs','ii-program-helper.exe',[],null],
 ['windows-registered-native.cs','ii-registered-helper.exe',[],'II_REGISTERED_HELPER_SELFTEST_OK'],
 ['windows-folder-native.cs','ii-folder-helper.exe',['/reference:Microsoft.CSharp.dll'],'II_FOLDER_HELPER_SELFTEST_OK']
]){
 const target=path.join(stage,name);
 if(fs.existsSync(target))throw Error('Refusing to replace staged binary: '+name);
 execFileSync(compiler,['/nologo','/platform:x64','/target:exe','/optimize+','/codepage:65001',...flags,'/out:'+target,path.join(__dirname,source)],{stdio:'inherit'});
 if(selfTest){
  const result=execFileSync(target,['--self-test'],{encoding:'utf8',timeout:5000});
  if(result.trim()!==selfTest)throw Error('Native helper validation failed: '+name);
 }
 const bytes=fs.readFileSync(target);
 const pe=bytes.readUInt32LE(0x3c);
 if(bytes.subarray(0,2).toString()!=='MZ'||bytes.readUInt32LE(pe)!==0x4550||bytes.readUInt16LE(pe+4)!==0x8664)throw Error('Expected x64 Windows executable: '+name);
 console.log('II_NATIVE_STAGE_OK: '+name);
}
