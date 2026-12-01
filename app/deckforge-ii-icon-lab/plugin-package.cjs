'use strict';
const fs=require('node:fs'),path=require('node:path');
const {pipeline}=require('node:stream/promises');
const {Transform}=require('node:stream');
const JSZip=require('jszip');
// Only unpack a single original Ulanzi plugin. Never run code during import.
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
module.exports={installPluginPackage};
