'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
if(process.platform!=='win32')throw Error('Windows compiler required');
const csc=path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
const out=fs.mkdtempSync(path.join(os.tmpdir(),'ii-program-'));
try{
 for(const [source,exe,flags] of [['windows-program-native.cs','ii-program-helper.exe',['/target:exe']],['windows-program-probe.cs','ii-program-probe.exe',['/target:winexe','/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll']]]){
  execFileSync(csc,['/nologo','/platform:x64','/optimize+','/codepage:65001',...flags,'/out:'+path.join(out,exe),path.join(__dirname,source)],{stdio:'inherit'});
 }
 const identity=execFileSync(path.join(out,'ii-program-helper.exe'),['--validate'],{encoding:'utf8',windowsHide:true});
 if(identity.trim()!=='II_PROGRAM_IDENTITY_OK')throw Error('Native identity verification failed');console.log(identity.trim());
 execFileSync(process.execPath,['--test',path.join(__dirname,'windows-program.integration.test.cjs')],{stdio:'inherit',env:{...process.env,II_PROGRAM_TEST_DIR:out}});
 if(process.argv[2]){
  const stage=path.resolve(process.argv[2]);if(!fs.statSync(stage).isDirectory()||!fs.statSync(path.join(stage,'windows-program.cjs')).isFile())throw Error('Program module stage missing');
  fs.copyFileSync(path.join(out,'ii-program-helper.exe'),path.join(stage,'ii-program-helper.exe'));
  console.log('II_PROGRAM_NATIVE_STAGE_OK: x64 verified helper staged with module');
 }
}finally{fs.rmSync(out,{recursive:true,force:true});}
