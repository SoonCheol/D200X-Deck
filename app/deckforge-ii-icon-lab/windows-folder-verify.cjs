'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync,spawnSync}=require('node:child_process');
if(process.platform!=='win32')throw Error('Windows compiler required');
const compiler=path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ii-folder-'));
try{
 const exe=path.join(dir,'ii-folder-helper.exe');
 execFileSync(compiler,['/nologo','/platform:x64','/target:exe','/optimize+','/codepage:65001','/reference:Microsoft.CSharp.dll',...['UIAutomationClient.dll','UIAutomationTypes.dll','WindowsBase.dll'].map(name=>'/reference:'+path.join(path.dirname(compiler),'WPF',name)),'/out:'+exe,path.join(__dirname,'windows-folder-native.cs')],{stdio:'inherit'});
 const result=execFileSync(exe,['--self-test'],{encoding:'utf8',timeout:5000});
 if(result.trim()!=='II_FOLDER_HELPER_SELFTEST_OK')throw Error('Native folder self-test failed');
 console.log(result.trim());
 const bad=spawnSync(exe,['reuse','1'],{input:Buffer.from('relative').toString('base64')+'\n',encoding:'utf8',timeout:5000});
 if(bad.status!==1||!/Invalid or missing folder/.test(bad.stderr))throw Error('Native invalid folder check failed');
 console.log('II_FOLDER_INVALID_PATH_REJECTED');
 if(process.argv[2]){
  const stage=path.resolve(process.argv[2]);
  if(!fs.statSync(stage).isDirectory()||!fs.statSync(path.join(stage,'windows-folder.cjs')).isFile())throw Error('Folder module stage missing');
  fs.copyFileSync(exe,path.join(stage,'ii-folder-helper.exe'));
  console.log('II_FOLDER_NATIVE_STAGE_OK: x64 verified helper staged with module');
 }
}finally{fs.rmSync(dir,{recursive:true,force:true});}
