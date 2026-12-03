'use strict';
const fs=require('node:fs'),path=require('node:path');
const {pipeline}=require('node:stream/promises');
const {Transform}=require('node:stream');
const JSZip=require('jszip');
// Import original Ulanzi ZIP or original Elgato CLI archives. Never run code during import.
const MAX_ARCHIVE=512*1024*1024,MAX_EXPANDED=1024*1024*1024,MAX_ENTRIES=50000;
function partsOf(name){
 if(typeof name!=='string'||!name||name.includes('\\')||name.startsWith('/'))throw Error('올바르지 않은 압축 경로');
 const parts=name.replace(/\/$/,'').split('/');
 if(parts.some(p=>!p||p==='.'||p==='..'||/[<>:"|?*\x00-\x1f]/.test(p)||/[. ]$/.test(p)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)))throw Error('올바르지 않은 압축 경로');
 return parts;
}
async function installPluginPackage(file,tempRoot,install){
 const stat=await fs.promises.lstat(file);
 if(!stat.isFile()||stat.isSymbolicLink()||stat.size>MAX_ARCHIVE)throw Error('ZIP 파일 크기 또는 형식 오류');
 const zip=await JSZip.loadAsync(await fs.promises.readFile(file),{createFolders:false});
 const entries=Object.values(zip.files);
 if(!entries.length||entries.length>MAX_ENTRIES)throw Error('압축 파일 항목 개수 오류');
 const seen=new Map();
 const rows=entries.map(entry=>{
  const parts=partsOf(entry.name);
  if(entry.unsafeOriginalName!==undefined&&entry.unsafeOriginalName!==entry.name)throw Error('압축 경로 변경 감지');
  const kind=Number(entry.unixPermissions||0)&0o170000;
  if(kind&&kind!==(entry.dir?0o040000:0o100000))throw Error('링크 또는 특수 파일은 설치할 수 없습니다.');
  for(let i=1;i<=parts.length;i++){
   const name=parts.slice(0,i).join('/'),key=name.toLowerCase(),dir=i<parts.length||entry.dir,old=seen.get(key);
   if(old&&(old.name!==name||old.dir!==dir||(!dir&&i===parts.length)))throw Error('압축 경로 중복 또는 충돌');
   seen.set(key,{name,dir});
  }
  return {entry,parts};
 });
 const roots=new Set(rows.map(r=>r.parts[0]));
 if((roots.size===1&&[...roots][0].endsWith('.sdPlugin'))||/\.streamDeckPlugin$/i.test(file))return require('../deckforge-ii-elgato-host/archive.cjs').installElgatoArchive(file,tempRoot,install,JSZip);
 const nested=roots.size===1&&[...roots][0].endsWith('.ulanziPlugin');
 const folder=nested?[...roots][0]:path.basename(file).replace(/\.zip$/i,'');
 if(!folder.endsWith('.ulanziPlugin')||partsOf(folder).length!==1)throw Error('원본 .ulanziPlugin 폴더를 포함한 ZIP을 선택하세요.');
 if(!rows.some(r=>!r.entry.dir&&r.parts.join('/')===(nested?folder+'/manifest.json':'manifest.json')))throw Error('원본 manifest.json을 찾을 수 없습니다.');
 const work=await fs.promises.mkdtemp(path.join(tempRoot,'deckforge-ii-plugin-'));
 let total=0;
 try{
  const root=path.join(work,folder);await fs.promises.mkdir(root);
  for(const {entry,parts} of rows){
   const relative=nested?parts.slice(1):parts;
   if(!relative.length){if(!entry.dir)throw Error('잘못된 플러그인 폴더');continue;}
   const dst=path.join(root,...relative);
   if(entry.dir){await fs.promises.mkdir(dst,{recursive:true});continue;}
   await fs.promises.mkdir(path.dirname(dst),{recursive:true});
   const limit=new Transform({transform(chunk,_enc,done){total+=chunk.length;if(total>MAX_EXPANDED)return done(Error('압축 해제 용량 제한 초과'));done(null,chunk);}});
   await pipeline(entry.nodeStream('nodebuffer'),limit,fs.createWriteStream(dst,{flags:'wx'}));
  }
  return await install(root);
 }finally{await fs.promises.rm(work,{recursive:true,force:true});}
}
// Export an ordinary original-package ZIP, without trust, settings or wrapper metadata.
async function exportPluginPackage(root,target,tempRoot){
 const {createHash}=require('node:crypto');
 const rootStat=await fs.promises.lstat(root),folder=path.basename(root);
 if(!rootStat.isDirectory()||rootStat.isSymbolicLink()||!(/\.(?:ulanziPlugin|sdPlugin)$/.test(folder))||partsOf(folder).length!==1)throw Error('Invalid backup root');
 if(!/\.zip$/i.test(target))throw Error('ZIP extension required');
 const zip=new JSZip(),expected=new Map();let total=0,count=0;
 const hash=b=>createHash('sha256').update(b).digest('hex');
 async function walk(dir,relative){
  for(const n of await fs.promises.readdir(dir)){
   const p=path.join(dir,n),rel=relative?relative+'/'+n:n,st=await fs.promises.lstat(p);
   partsOf(folder+'/'+rel);if(++count>=MAX_ENTRIES)throw Error('압축 파일 항목 개수 오류');
   if(st.isSymbolicLink())throw Error('링크는 백업할 수 없습니다.');
   if(st.isDirectory()){zip.folder(folder+'/'+rel);expected.set(rel,null);await walk(p,rel);}
   else if(st.isFile()){
    total+=st.size;if(total>MAX_EXPANDED)throw Error('백업 용량 제한 초과');
    const bytes=await fs.promises.readFile(p);if(bytes.length!==st.size)throw Error('Backup changed during export');
    expected.set(rel,hash(bytes));zip.file(folder+'/'+rel,bytes);
   }else throw Error('Unsupported backup file');
  }
 }
 zip.folder(folder);await walk(root,'');
 const work=await fs.promises.mkdtemp(path.join(tempRoot,'deckforge-ii-export-'));
 try{
  const file=path.join(work,folder+'.zip'),bytes=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',streamFiles:true});
  if(bytes.length>MAX_ARCHIVE)throw Error('ZIP 파일 크기 제한 초과');
  await fs.promises.writeFile(file,bytes,{flag:'wx'});
  await installPluginPackage(file,tempRoot,async restored=>{
   const actual=new Map();
   async function verify(dir,relative){
    for(const n of await fs.promises.readdir(dir)){
     const p=path.join(dir,n),rel=relative?relative+'/'+n:n,st=await fs.promises.lstat(p);
     if(st.isDirectory()){actual.set(rel,null);await verify(p,rel);}
     else if(st.isFile())actual.set(rel,hash(await fs.promises.readFile(p)));
     else throw Error('Backup verification failed');
    }
   }
   await verify(restored,'');
   if(actual.size!==expected.size||[...expected].some(([k,v])=>!actual.has(k)||actual.get(k)!==v))throw Error('ZIP 백업 무결성 검증 실패');
  });
  // Exclusive copy: even after the save dialog, never overwrite another file.
  await fs.promises.copyFile(file,target,fs.constants.COPYFILE_EXCL);
  return {path:target,count:[...expected.values()].filter(v=>v!==null).length};
 }finally{await fs.promises.rm(work,{recursive:true,force:true});}
}
module.exports={installPluginPackage,exportPluginPackage};
