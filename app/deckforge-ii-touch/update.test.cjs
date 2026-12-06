'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{select,identity,allowed,verify,download,launch}=require('./update.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto'),{Readable}=require('node:stream'),{EventEmitter}=require('node:events');
function release(v){const {name,url}=identity(v);return {tag_name:'deckforge-ii-touch-v'+v,draft:false,prerelease:true,assets:[{name,browser_download_url:url,state:'uploaded',size:40*1024*1024,digest:'sha256:'+'a'.repeat(64)}]};}
test('Touch channel only, verified prereleases, newest numeric version, no downgrade',()=>{
 const host={...release('99.0.0'),tag_name:'deckforge-ii-v99.0.0'};
 const bad=release('9.0.0');bad.assets[0].digest=null;
 const draft={...release('8.0.0'),draft:true};
 const wrong=release('7.0.0');wrong.assets[0].browser_download_url='https://evil.invalid/file.exe';
 assert.equal(select([host,bad,draft,wrong,release('0.1.9'),release('0.1.10')],'0.1.4').version,'0.1.10');
 assert.equal(select([host,release('0.1.3')],'0.1.4'),null);
});
test('redirect allowlist',()=>{
 const {url}=identity('0.1.5');assert(allowed(url,url));assert(allowed('https://release-assets.githubusercontent.com/test',url));
 for(const u of ['http://release-assets.githubusercontent.com/test','https://evil.invalid/test','https://github.com/SoonCheol/D200X-Deck/releases/download/deckforge-ii-v9.0.0/file.exe','https://user@objects.githubusercontent.com/test'])assert(!allowed(u,url));
});
test('download verifies size/hash; launch refuses tampered installer',async()=>{
 const root=await fs.promises.mkdtemp(path.join(os.tmpdir(),'touch-update-test-'));
 try{
  const bytes=Buffer.alloc(30*1024*1024,42),asset={version:'0.1.5',...identity('0.1.5'),size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
  const file=await download(asset,root,{open:async()=>Readable.from([bytes])});assert(await verify(file,asset));
  let invoked=0;
  await launch(file,asset,()=>{invoked++;const child=new EventEmitter();child.unref=()=>{};queueMicrotask(()=>child.emit('spawn'));return child;});assert.equal(invoked,1);
  await fs.promises.writeFile(file,'tampered');await assert.rejects(launch(file,asset,()=>{invoked++;}));assert.equal(invoked,1);
  await assert.rejects(download(asset,root,{open:async()=>Readable.from([Buffer.from('bad')])}),/SHA-256/);
  const files=await fs.promises.readdir(root);assert(!files.some(n=>n.startsWith('.touch-download-')));
 }finally{await fs.promises.rm(root,{recursive:true,force:true});}
});
