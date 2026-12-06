'use strict';
// Touch-owned release channel. Never inspect or launch a main DeckForge II installer.
const fs=require('node:fs'),path=require('node:path'),https=require('node:https');
const {createHash}=require('node:crypto'),{Transform}=require('node:stream'),{pipeline}=require('node:stream/promises'),{spawn}=require('node:child_process');
const REPO='SoonCheol/D200X-Deck',TAG='deckforge-ii-touch-v',MAX=512*1024*1024,MIN=30*1024*1024;
const parse=v=>typeof v==='string'&&/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v)&&v.split('.').map(Number).every(Number.isSafeInteger)?v.split('.').map(Number):null;
function compare(a,b){const x=parse(a),y=parse(b);if(!x||!y)throw Error('잘못된 버전');for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;}
function identity(version){if(!parse(version))throw Error('잘못된 버전');const name='DeckForge-II-Touch-'+version+'-Setup-win-x64.exe';return {name,url:'https://github.com/'+REPO+'/releases/download/'+TAG+version+'/'+name};}
function select(releases,current){
 if(!Array.isArray(releases)||!parse(current))throw Error('릴리스 조회 응답 오류');
 let latest=null;
 for(const release of releases){
  if(release?.draft!==false||release.prerelease!==true||typeof release.tag_name!=='string'||!release.tag_name.startsWith(TAG))continue;
  const version=release.tag_name.slice(TAG.length);if(!parse(version)||compare(version,current)<=0||latest&&compare(version,latest.version)<=0)continue;
  const {name,url}=identity(version);
  const a=Array.isArray(release.assets)?release.assets.find(x=>x?.name===name&&x.state==='uploaded'&&x.browser_download_url===url&&Number.isSafeInteger(x.size)&&x.size>=MIN&&x.size<=MAX&&typeof x.digest==='string'&&/^sha256:[a-f0-9]{64}$/i.test(x.digest)):null;
  if(a)latest={version,name,url,size:a.size,sha256:a.digest.slice(7).toLowerCase()};
 }
 return latest;
}
function response(url,signal,timeout,headers={}){
 return new Promise((ok,fail)=>{
  const req=https.get(url,{signal,headers:{'User-Agent':'DeckForge-II-Touch-Updater',...headers}},res=>ok(res));
  req.setTimeout(timeout,()=>req.destroy(Error('업데이트 통신 시간 초과')));req.on('error',fail);
 });
}
async function list(signal){
 const out=[];
 for(let page=1;page<=10;page++){
  const url='https://api.github.com/repos/'+REPO+'/releases?per_page=100&page='+page;
  const res=await response(url,signal,15000,{'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Cache-Control':'no-cache'});
  if(res.statusCode!==200){res.resume();throw Error('GitHub API '+res.statusCode);}
  const chunks=[];let size=0;
  for await(const chunk of res){size+=chunk.length;if(size>16*1024*1024){res.destroy();throw Error('릴리스 응답 용량 초과');}chunks.push(chunk);}
  const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!Array.isArray(data))throw Error('릴리스 응답 오류');
  out.push(...data);if(data.length<100||!String(res.headers.link||'').includes('rel="next"'))break;
 }
 return out;
}
function allowed(url,original){try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(u.href===original||['release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(u.hostname));}catch{return false;}}
async function assetResponse(url,original,signal,hops=5){
 if(!allowed(url,original))throw Error('허용되지 않은 다운로드 주소');
 const res=await response(url,signal,60000,{'Accept':'application/octet-stream'});
 if([301,302,303,307,308].includes(res.statusCode)){
  res.resume();if(hops<=0||!res.headers.location)throw Error('다운로드 주소 이동 오류');
  return assetResponse(new URL(res.headers.location,url).href,original,signal,hops-1);
 }
 if(res.statusCode!==200){res.resume();throw Error('설치 파일 HTTP '+res.statusCode);}
 return res;
}
async function verify(file,asset){
 try{const st=await fs.promises.lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.size!==asset.size)return false;
  const hash=createHash('sha256');for await(const chunk of fs.createReadStream(file))hash.update(chunk);return hash.digest('hex')===asset.sha256;
 }catch{return false;}
}
async function download(asset,root,{signal,onProgress=()=>{},open=assetResponse}={}){
 const expected=identity(asset.version);if(expected.name!==asset.name||expected.url!==asset.url||!Number.isSafeInteger(asset.size)||asset.size<MIN||asset.size>MAX||!/^[a-f0-9]{64}$/.test(asset.sha256))throw Error('Touch 설치 파일 정보 오류');
 await fs.promises.mkdir(root,{recursive:true});const st=await fs.promises.lstat(root);if(!st.isDirectory()||st.isSymbolicLink())throw Error('업데이트 폴더 오류');
 const existing=path.join(root,asset.name);if(await verify(existing,asset)){onProgress(100);return existing;}
 const tmp=await fs.promises.mkdtemp(path.join(root,'.touch-download-'));const part=path.join(tmp,'installer.part');
 try{
  const res=await open(asset.url,asset.url,signal);let bytes=0,last=-1;
  const counter=new Transform({transform(chunk,_encoding,done){bytes+=chunk.length;if(bytes>asset.size)return done(Error('설치 파일 용량 초과'));const p=Math.min(99,Math.floor(bytes*100/asset.size));if(p!==last){last=p;onProgress(p);}done(null,chunk);}});
  await pipeline(res,counter,fs.createWriteStream(part,{flags:'wx'}),{signal});
  if(!await verify(part,asset))throw Error('SHA-256 또는 파일 크기 불일치');
  // Never overwrite another executable. Keep verified current and prior installers.
  let dest=existing;
  try{await fs.promises.copyFile(part,dest,fs.constants.COPYFILE_EXCL);}
  catch(error){if(error.code!=='EEXIST')throw error;const dir=await fs.promises.mkdtemp(path.join(root,'verified-'));dest=path.join(dir,asset.name);await fs.promises.copyFile(part,dest,fs.constants.COPYFILE_EXCL);}
  if(!await verify(dest,asset))throw Error('저장된 설치 파일 검증 실패');
  onProgress(100);return dest;
 }finally{await fs.promises.rm(tmp,{recursive:true,force:true}).catch(()=>{});}
}
async function launch(file,asset,spawnProcess=spawn){
 if(path.basename(file)!==identity(asset.version).name||!await verify(file,asset))throw Error('설치 직전 Touch 설치 파일 검증 실패');
 await new Promise((ok,fail)=>{const child=spawnProcess(file,[],{cwd:path.dirname(file),detached:true,stdio:'ignore',shell:false,windowsHide:false});child.once('error',fail);child.once('spawn',()=>{child.unref();ok();});});
}
module.exports={compare,identity,select,list,allowed,verify,download,launch};
