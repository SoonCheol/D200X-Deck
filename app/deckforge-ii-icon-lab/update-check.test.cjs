'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{Readable}=require('node:stream'),{createHash}=require('node:crypto');
const U=require('./update-check.cjs');
const name=v=>'DeckForge-II-'+v+'-Setup-win-x64.exe';
const bytes=v=>Buffer.from('installer '+v);
const rel=v=>({tag_name:'deckforge-ii-v'+v,draft:false,prerelease:true,assets:[{name:name(v),state:'uploaded',size:bytes(v).length,digest:'sha256:'+createHash('sha256').update(bytes(v)).digest('hex'),browser_download_url:U.releaseDownloadUrl(v)}]});
test('II releases only, digest mandatory',async()=>{const v='0.3.1',r=rel(v);assert.equal(U.verifiedInstallerAsset([{...r,tag_name:'deckforge-v'+v}],v),null);assert.equal(U.verifiedInstallerAsset([{...r,assets:[{...r.assets[0],digest:null}]}],v),null);assert.equal((await U.checkUpdateStatus('0.3.0',async()=>[r])).state,'available');assert.equal((await U.checkUpdateStatus(v,async()=>[r])).state,'current');assert.equal((await U.checkUpdateStatus(v,async()=>[])).state,'unavailable');});
test('verified download, reuse, previous installer and bad hash',async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ii-update-'));try{const versions=['0.3.0','0.3.1','0.3.2'];let n=0;const options={requestJson:async()=>versions.map(rel),openResponse:async url=>{n++;return Readable.from([bytes(versions.find(v=>U.releaseDownloadUrl(v)===url))]);}};for(const v of versions)await U.downloadPublishedInstaller(v,dir,options);await U.downloadPublishedInstaller('0.3.2',dir,options);assert.equal(n,3);assert.deepEqual(fs.readdirSync(dir).sort(),[name('0.3.1'),name('0.3.2')]);await assert.rejects(U.downloadPublishedInstaller('0.3.0',dir,{...options,openResponse:async()=>Readable.from([Buffer.from('wrong')])}));assert.deepEqual(fs.readdirSync(dir).sort(),[name('0.3.1'),name('0.3.2')]);}finally{fs.rmSync(dir,{recursive:true,force:true});}});

test('latest II installer selected among mixed unordered releases',async()=>{const old=rel('0.3.1'),latest=rel('0.3.2'),other={...rel('9.9.9'),tag_name:'deckforge-v9.9.9'};const info=await U.checkUpdateStatus('0.3.1',async()=>[old,other,latest]);assert.equal(info.state,'available');assert.equal(info.latestVersion,'0.3.2');assert.equal(info.downloadUrl,U.releaseDownloadUrl('0.3.2'));});

const {EventEmitter}=require('node:events');
test('installer launches detached without shell and acknowledges only spawn',async()=>{
 const file=path.resolve('directory with spaces','DeckForge-II-0.3.9-Setup-win-x64.exe');let unrefs=0;
 const child=new EventEmitter();child.unref=()=>unrefs++;
 const promise=U.launchInstaller(file,(exe,args,opts)=>{assert.equal(exe,file);assert.deepEqual(args,[]);assert.deepEqual(opts,{cwd:path.dirname(file),detached:true,stdio:'ignore',shell:false,windowsHide:false});return child;});
 assert.equal(unrefs,0);child.emit('spawn');assert.equal(await promise,'');assert.equal(unrefs,1);
 const failed=new EventEmitter();failed.unref=()=>assert.fail('failed child unref');
 const rejection=U.launchInstaller(file,()=>failed);failed.emit('error',Error('access denied'));await assert.rejects(rejection,/access denied/);
});
test('installer never launches or quits on cancel or unsafe editor; quit only after successful launch',async()=>{
 for(const state of ['deferred','blocked','error','installing']){
  const calls=[];const run=U.startVerifiedInstaller('verified.exe',{
   confirm:async()=>{calls.push('confirm');return state!=='deferred';},
   prepare:async()=>{calls.push('prepare');return state!=='blocked';},
   openInstaller:async()=>{calls.push('launch');if(state==='error')throw Error('launch failed');return '';},
   quit:()=>calls.push('quit')
  });
  if(state==='error')await assert.rejects(run,/launch failed/);else assert.equal(await run,state);
  assert.deepEqual(calls,({deferred:['confirm'],blocked:['confirm','prepare'],error:['confirm','prepare','launch'],installing:['confirm','prepare','launch','quit']})[state]);
 }
});

test('interrupted download resumes exact range and verifies full hash',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ii-resume-')),v='0.3.48',data=bytes(v),offsets=[];
 try{
  const file=await U.downloadPublishedInstaller(v,dir,{requestJson:async()=>[rel(v)],retryDelay:async()=>{},openResponse:async(url,original,remaining,offset)=>{
   offsets.push(offset);
   if(!offset)return Readable.from((async function*(){yield data.subarray(0,5);await new Promise(r=>setTimeout(r,30));throw Error('aborted');})());
   const r=Readable.from([data.subarray(offset)]);r.statusCode=206;r.headers={'content-range':'bytes '+offset+'-'+(data.length-1)+'/'+data.length};return r;
  }});
  assert.deepEqual(offsets,[0,5]);assert.deepEqual(fs.readFileSync(file),data);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('ignored range restarts safely; repeated interruption never exposes exe',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ii-retry-')),v='0.3.48',data=bytes(v);let n=0;
 try{
  const opts={requestJson:async()=>[rel(v)],retryDelay:async()=>{},openResponse:async()=>{n++;return Readable.from([data.subarray(0,3)]);}};
  await assert.rejects(U.downloadPublishedInstaller(v,dir,opts),/자동 재시도 3회/);assert.equal(n,4);assert.deepEqual(fs.readdirSync(dir),[]);
  n=0;const file=await U.downloadPublishedInstaller(v,dir,{...opts,openResponse:async()=>Readable.from([++n===1?data.subarray(0,3):data])});
  assert.equal(n,2);assert.deepEqual(fs.readFileSync(file),data);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
