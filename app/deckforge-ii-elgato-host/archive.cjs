'use strict';
const fs=require('node:fs'),path=require('node:path'),{pipeline}=require('node:stream/promises'),{Transform}=require('node:stream');
// Official CLI emits exactly one original .sdPlugin root. Never execute on import.
const MAX_ARCHIVE=512*1024*1024,MAX_EXPANDED=1024*1024*1024,MAX_ENTRIES=50000;
function partsOf(name){
 if(typeof name!=='string'||!name||name.includes('\\')||name.startsWith('/'))throw Error('Invalid archive path');
 const parts=name.replace(/\/$/,'').split('/');
 if(parts.some(p=>!p||p==='.'||p==='..'||/[<>:"|?*\x00-\x1f]/.test(p)||/[. ]$/.test(p)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)))throw Error('Invalid archive path');
 return parts;
}
async function installElgatoArchive(file,tempRoot,install,JSZip=require('jszip')){
 const st=await fs.promises.lstat(file);
 if(!st.isFile()||st.isSymbolicLink()||st.size>MAX_ARCHIVE||!/\.(?:streamDeckPlugin|zip)$/i.test(file))throw Error('Invalid plugin archive');
 const zip=await JSZip.loadAsync(await fs.promises.readFile(file),{createFolders:false});
 const entries=Object.values(zip.files);
 if(!entries.length||entries.length>MAX_ENTRIES)throw Error('Archive entry limit');
 const seen=new Map(),rows=entries.map(entry=>{
  const parts=partsOf(entry.name);
  if(entry.unsafeOriginalName!==undefined&&entry.unsafeOriginalName!==entry.name)throw Error('Unsafe archive path');
  const kind=Number(entry.unixPermissions||0)&0o170000;
  if(kind&&kind!==(entry.dir?0o040000:0o100000))throw Error('Unsupported archive file type');
  for(let i=1;i<=parts.length;i++){
   const name=parts.slice(0,i).join('/'),key=name.toLowerCase(),dir=i<parts.length||entry.dir,old=seen.get(key);
   if(old&&(old.name!==name||old.dir!==dir||(!dir&&i===parts.length)))throw Error('Archive path collision');
   seen.set(key,{name,dir});
  }
  return {entry,parts};
 });
 const roots=new Set(rows.map(r=>r.parts[0])),folder=[...roots][0];
 if(roots.size!==1||!folder.endsWith('.sdPlugin')||!rows.some(r=>!r.entry.dir&&r.parts.join('/')===folder+'/manifest.json'))throw Error('Expected one original .sdPlugin root');
 const work=await fs.promises.mkdtemp(path.join(tempRoot,'df-elgato-import-'));
 let total=0;
 try{
  const root=path.join(work,folder);await fs.promises.mkdir(root);
  for(const {entry,parts} of rows){
   const rel=parts.slice(1);
   if(!rel.length){if(!entry.dir)throw Error('Invalid plugin root');continue;}
   const dst=path.join(root,...rel);
   if(entry.dir){await fs.promises.mkdir(dst,{recursive:true});continue;}
   await fs.promises.mkdir(path.dirname(dst),{recursive:true});
   const limit=new Transform({transform(chunk,_enc,done){total+=chunk.length;if(total>MAX_EXPANDED)return done(Error('Expanded archive size limit'));done(null,chunk);}});
   await pipeline(entry.nodeStream('nodebuffer'),limit,fs.createWriteStream(dst,{flags:'wx'}));
  }
  return await install(root);
 }finally{await fs.promises.rm(work,{recursive:true,force:true});}
}
module.exports={installElgatoArchive};
