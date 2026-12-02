'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
if(process.platform!=='win32')throw Error('Windows compiler required');
const compiler=path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ii-registered-'));
try{
 const exe=path.join(dir,'ii-registered-helper.exe');
 execFileSync(compiler,['/nologo','/platform:x64','/target:exe','/optimize+','/codepage:65001','/out:'+exe,path.join(__dirname,'windows-registered-native.cs')],{stdio:'inherit'});
 const result=execFileSync(exe,['--self-test'],{encoding:'utf8',timeout:5000});
 if(result.trim()!=='II_REGISTERED_HELPER_SELFTEST_OK')throw Error('Registered helper self-test failed');
 console.log(result.trim());
 // Invalid input must fail before touching the Windows shell.
 const bad=require('node:child_process').spawnSync(exe,['open','1','1','0',String(process.pid)],{input:Buffer.from('..').toString('base64')+'\n',encoding:'utf8',timeout:5000});
 if(bad.status!==1||!/Invalid AppID/.test(bad.stderr))throw Error('Native invalid identity check failed');
 console.log('II_REGISTERED_INVALID_ID_REJECTED');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
