'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
if(process.platform!=='win32')throw Error('Windows compiler required');
const stage=path.resolve(process.argv[2]),editor=path.join(stage,'editor');
const source=path.join(__dirname,'native-drop-host-ii.cjs'),staged=path.join(editor,'native-drop-host-ii.cjs');
if(!fs.readFileSync(source).equals(fs.readFileSync(staged)))throw Error('II drop host staging mismatch');
for(const n of ['native-drop-host.cjs','native-drop-helper.cs','build-native-drop-helper.cjs','NativeDropProbe.cs']){
 if(fs.existsSync(path.join(editor,n))||fs.existsSync(path.join(stage,n)))throw Error('Legacy drop source staged: '+n);
}
const compiler=path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ii-native-drop-'));
try{
 const exe=path.join(temp,'native-drop-helper.exe');
 execFileSync(compiler,['/nologo','/platform:x64','/target:exe','/optimize+','/codepage:65001','/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll','/reference:System.Web.Extensions.dll','/out:'+exe,path.join(__dirname,'native-drop-ii.cs')],{stdio:'inherit'});
 const result=execFileSync(exe,['--self-test'],{encoding:'utf8',timeout:30000,windowsHide:true});
 if(result.trim()!=='II_NATIVE_DROP_SELFTEST_OK')throw Error('Native drop self-test failed');
 console.log(result.trim());
 fs.copyFileSync(exe,path.join(editor,'native-drop-helper.exe'));
 console.log('II_NATIVE_DROP_STAGE_OK: independent x64 helper');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
