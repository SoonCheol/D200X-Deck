'use strict';
const path=require('node:path'),{execFileSync,spawn}=require('node:child_process'),{createInterface}=require('node:readline');
const source=process.argv[2],directory=process.argv[3];
if(process.platform!=='win32'||!source||!directory)throw Error('Usage: build-gpu-stats-ii.cjs source.cs output-directory');
const compiler=path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
const exe=path.resolve(directory,'ii-gpu-stats.exe');
execFileSync(compiler,['/nologo','/target:exe','/platform:x64','/optimize+','/out:'+exe,path.resolve(source)],{stdio:'inherit',windowsHide:true});
if(execFileSync(exe,['--self-test'],{encoding:'utf8',windowsHide:true,timeout:5000}).trim()!=='II_GPU_AGGREGATION_OK')throw Error('GPU aggregation self-test failed');
// A hosted CI runner may expose no GPU. Validate the protocol and termination,
// not a fabricated nonzero measurement. Actual GPU values require a real GPU.
const child=spawn(exe,[String(process.pid)],{windowsHide:true,stdio:['pipe','pipe','pipe']});
const reader=createInterface({input:child.stdout,crlfDelay:Infinity});
let seen=false,valid=false,sampleTimer=null;
const timeout=setTimeout(()=>{child.kill();console.error('GPU worker smoke timeout');process.exitCode=1;},12000);
child.stdin.on('error',()=>{});child.stderr.resume();
child.on('error',e=>{console.error(e);process.exitCode=1;});
reader.on('line',line=>{
 if(!seen&&line==='READY'){seen=true;sampleTimer=setTimeout(()=>child.stdin.write('SAMPLE\n'),1100);return;}
 if(/^(?:OK\|(?:100|[0-9]{1,2})|IDLE|UNAVAILABLE\|[A-Za-z0-9_-]+)$/.test(line)){valid=true;console.log('II_GPU_WORKER_SMOKE: '+line);}
 else{console.error('Unexpected GPU protocol: '+line);process.exitCode=1;}
 child.stdin.end('QUIT\n');
});
child.on('close',code=>{clearTimeout(timeout);clearTimeout(sampleTimer);reader.close();if(code!==0||!valid)process.exitCode=1;});
