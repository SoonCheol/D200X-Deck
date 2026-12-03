'use strict';
// Elgato icon pack data contract: https://docs.elgato.com/stream-deck/icons/api/
// Preserve original raster bytes; no executable content, no unpack-to-disk import.
const fs=require('node:fs/promises'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto');
const MAX_FILE=32*1024*1024,MAX_TOTAL=512*1024*1024,MAX_ENTRIES=50000;
const mime={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.svg':'image/svg+xml'};
function relative(name){
 if(typeof name!=='string'||!name||name.includes('\\')||name.startsWith('/')||name.split('/').some(s=>!s||s==='.'||s==='..'||/[\x00-\x1f<>:"|?*]/.test(s)||/[. ]$/.test(s)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s)))throw Error('아이콘 경로 오류: '+name);
 return name;
}
function kind(name){return mime[path.posix.extname(name).toLowerCase()]||null;}
function raster(bytes,type){
 if(type==='image/png')return bytes.length>=24&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a';
 if(type==='image/jpeg')return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217;
 if(type==='image/gif')return bytes.length>=14&&/^GIF8[79]a$/.test(bytes.subarray(0,6).toString())&&bytes.at(-1)===59;
 if(type==='image/webp')return bytes.length>=12&&bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'&&bytes.readUInt32LE(4)+8===bytes.length;
 return false;
}
function budget(){let total=0;return n=>{total+=n;if(total>MAX_TOTAL)throw Error('아이콘팩 전체 용량 초과');};}
async function readZip(zip,entry,charge){
 if(!entry||entry.dir)throw Error('아이콘 파일 누락');
 return new Promise((resolve,reject)=>{
  const chunks=[];let size=0,finished=false;
  const stream=entry.internalStream('nodebuffer');
  stream.on('data',chunk=>{
   if(finished)return;
   try{size+=chunk.length;if(size>MAX_FILE)throw Error('개별 아이콘 용량 초과');charge(chunk.length);chunks.push(chunk);}
   catch(error){finished=true;stream.pause();chunks.length=0;reject(error);}
  }).on('error',error=>{if(!finished){finished=true;reject(error);}})
    .on('end',()=>{if(!finished){finished=true;resolve(Buffer.concat(chunks,size));}}).resume();
 });
}
function json(bytes){return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));}
function dataUrl(type,b){return 'data:'+type+';base64,'+b.toString('base64');}
function validateRows(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>MAX_ENTRIES)throw Error('아이콘 목록 형식 오류');
 const seen=new Set();
 return rows.map(r=>{
  if(!r||typeof r.name!=='string'||!r.name.trim()||!Array.isArray(r.tags)||r.tags.some(t=>typeof t!=='string'))throw Error('아이콘 메타데이터 오류');
  const filename=relative(r.path),key=filename.toLowerCase();
  if(seen.has(key))throw Error('아이콘 이름 중복');seen.add(key);
  if(!kind(filename))throw Error('지원하지 않는 이미지 형식: '+filename);
  return {filename,name:r.name,tags:[...r.tags]};
 });
}
async function makePack({manifest,rows,read,identity,options}){
 const entries=validateRows(rows),icons=[];
 const name=manifest?.Name;
 if(typeof name!=='string'||!name.trim())throw Error('아이콘팩 이름 오류');
 const hash=createHash('sha256');
 hash.update(identity||name);
 for(const entry of entries){
  const bytes=await read(entry.filename),type=kind(entry.filename);
  if(type==='image/svg+xml')throw Error('SVG 안전 변환 미연결: '+entry.filename);
  if(!raster(bytes,type))throw Error('손상되었거나 잘못된 이미지: '+entry.filename);
  hash.update(entry.filename).update(bytes);
  const originalImage=dataUrl(type,bytes);
  const image=options?.normalize&&['image/png','image/jpeg'].includes(type)?await options.normalize(bytes,type):originalImage;
  if(typeof image!=='string'||!/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(image))throw Error('아이콘 변환 오류');
  icons.push({...entry,image,originalImage});
 }
 const id=identity&&/^[a-z0-9][a-z0-9._-]{0,180}$/i.test(identity)?identity:'ii-pack-'+hash.digest('hex').slice(0,24);
 return {id,name,version:typeof manifest.Version==='string'?manifest.Version:'1.0.0',author:typeof manifest.Author==='string'?manifest.Author:'',description:typeof manifest.Description==='string'?manifest.Description:'',source:'user',purpose:typeof manifest.DeckForgePurpose==='string'?manifest.DeckForgePurpose:'general',packageProfile:'raster-images',manifest:{...manifest},icons};
}
async function parseIconPack(bytes,options,fallback='가져온 아이콘팩'){
 if(!Buffer.isBuffer(bytes)||bytes.length>MAX_TOTAL)throw Error('아이콘팩 용량 또는 형식 오류');
 const Zip=require('jszip'),zip=await Zip.loadAsync(bytes,{createFolders:false}),entries=Object.values(zip.files);
 if(!entries.length||entries.length>MAX_ENTRIES)throw Error('아이콘팩 항목 개수 오류');
 const files=new Map(),names=new Set(),charge=budget();
 for(const e of entries){
  if(e.unsafeOriginalName!==undefined&&e.unsafeOriginalName!==e.name)throw Error('안전하지 않은 ZIP 경로');
  const n=relative(e.name.replace(/\/$/,'')),key=n.toLowerCase();
  if(names.has(key))throw Error('ZIP 경로 중복');names.add(key);
  const mode=Number(e.unixPermissions||0)&0o170000;
  if(mode&&mode!==(e.dir?0o040000:0o100000))throw Error('ZIP 링크 또는 특수 파일');
  if(!e.dir)files.set(n,e);
 }
 const roots=[...files.keys()].filter(n=>n==='manifest.json'||/^[^/]+\.sdIconPack\/manifest\.json$/i.test(n));
 if(roots.length>1)throw Error('아이콘팩 루트가 여러 개입니다.');
 if(roots.length){
  const root=roots[0].slice(0,-'manifest.json'.length);
  const manifest=json(await readZip(zip,files.get(root+'manifest.json'),charge));
  const rows=json(await readZip(zip,files.get(root+'icons.json'),charge));
  const identity=root.replace(/\.sdIconPack\/$/i,'')||null;
  return makePack({manifest,rows,identity,options,read:n=>readZip(zip,files.get(root+'icons/'+n),charge)});
 }
 const rows=[...files.keys()].filter(kind).sort().map(n=>({path:n,name:path.posix.parse(n).name,tags:[]}));
 return makePack({manifest:{Name:fallback,Version:'1.0.0'},rows,identity:null,options,read:n=>readZip(zip,files.get(n),charge)});
}
async function parseIconFolder(root,options){
 const top=await fs.lstat(root);if(!top.isDirectory()||top.isSymbolicLink())throw Error('일반 폴더를 선택하세요.');
 const base=await fs.realpath(root),files=new Map(),charge=budget();let count=0;
 async function walk(dir,rel){
  for(const entry of await fs.readdir(dir,{withFileTypes:true})){
   if(++count>MAX_ENTRIES)throw Error('폴더 항목 개수 초과');
   const n=relative(rel?rel+'/'+entry.name:entry.name),full=path.join(base,...n.split('/')),st=await fs.lstat(full);
   if(st.isSymbolicLink())throw Error('아이콘 폴더 링크는 지원하지 않습니다.');
   if(st.isDirectory())await walk(full,n);
   else if(st.isFile())files.set(n,full);
   else throw Error('특수 파일은 가져올 수 없습니다.');
  }
 }
 await walk(base,'');
 async function read(n){
  const file=files.get(relative(n));if(!file)throw Error('아이콘 파일 누락: '+n);
  const st=await fs.lstat(file),actual=await fs.realpath(file);
  if(!st.isFile()||st.isSymbolicLink()||!actual.startsWith(base+path.sep)||st.size>MAX_FILE)throw Error('아이콘 파일 오류');
  const b=await fs.readFile(file);if(b.length>MAX_FILE)throw Error('개별 아이콘 용량 초과');charge(b.length);return b;
 }
 if(files.has('manifest.json')||files.has('icons.json')){
  const manifest=json(await read('manifest.json')),rows=json(await read('icons.json'));
  return makePack({manifest,rows,identity:path.basename(base).replace(/\.sdIconPack$/i,''),options,read:n=>read('icons/'+n)});
 }
 const rows=[...files.keys()].filter(kind).sort().map(n=>({path:n,name:path.posix.parse(n).name,tags:[]}));
 return makePack({manifest:{Name:path.basename(base),Version:'1.0.0'},rows,options,read});
}
const queues=new Map();
async function readStore(file){
 let bytes;try{bytes=await fs.readFile(file);}catch(e){if(e.code==='ENOENT')return {data:[],packs:[],bytes:null};throw e;}
 const data=json(bytes),packs=Array.isArray(data)?data:data?.packs;
 if(!Array.isArray(packs)||packs.some(p=>!p||typeof p.id!=='string'||!Array.isArray(p.icons))||new Set(packs.map(p=>p.id)).size!==packs.length)throw Error('기존 아이콘팩 저장 형식 미확인 · 원본을 보존합니다.');
 return {data,packs,bytes};
}
async function readPacks(file){return (await readStore(file)).packs;}
function mutate(file,fn){
 const key=path.resolve(file);
 const task=(queues.get(key)||Promise.resolve()).catch(()=>{}).then(async()=>{
  const prior=await readStore(key),result=fn(prior.packs.slice());
  if(!result.changed)return result.value;
  const current=await readStore(key);
  if(prior.bytes===null?current.bytes!==null:!current.bytes||!prior.bytes.equals(current.bytes))throw Error('아이콘팩 저장 충돌');
  const data=Array.isArray(prior.data)?result.packs:{...prior.data,packs:result.packs};
  await fs.mkdir(path.dirname(key),{recursive:true});
  const tmp=key+'.'+randomUUID()+'.tmp',backup=tmp+'.bak';
  try{
   if(prior.bytes){await fs.writeFile(backup,prior.bytes,{flag:'wx'});await fs.rename(backup,key+'.bak');}
   await fs.writeFile(tmp,JSON.stringify(data),{flag:'wx'});await fs.rename(tmp,key);
  }finally{await Promise.all([fs.rm(tmp,{force:true}),fs.rm(backup,{force:true})]);}
  return result.value;
 });
 queues.set(key,task);const clear=()=>{if(queues.get(key)===task)queues.delete(key);};task.then(clear,clear);return task;
}
function registerPack(file,pack){
 if(!pack||typeof pack.id!=='string'||!Array.isArray(pack.icons)||!pack.icons.length)throw Error('아이콘팩 등록 오류');
 return mutate(file,packs=>{const i=packs.findIndex(p=>p.id===pack.id);if(i<0)packs.push(pack);else packs[i]=pack;return {changed:true,packs,value:packs};});
}
function removePack(file,id){return mutate(file,packs=>{const i=packs.findIndex(p=>p.id===id);if(i<0)return {changed:false,value:false};if(packs[i].source==='bundled')throw Error('내장 아이콘팩 삭제 금지');packs.splice(i,1);return {changed:true,packs,value:true};});}
async function exportIconImages(pack,target,mode){
 if(mode!=='zip'&&mode!=='folder'&&mode!=='images')throw Error('지원하지 않는 내보내기 방식');
 if(!Array.isArray(pack?.icons)||!pack.icons.length)throw Error('내보낼 아이콘 없음');
 const names=new Set(),rows=pack.icons.map(icon=>{
  const filename=relative(icon.filename),key=filename.toLowerCase();
  if(names.has(key))throw Error('아이콘 이름 중복');names.add(key);
  const m=/^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(icon.originalImage||icon.image);
  if(!m||m[1]!==kind(filename))throw Error('원본 이미지 형식 미확인');
  const bytes=Buffer.from(m[2],'base64');if(!raster(bytes,m[1]))throw Error('원본 이미지 오류');
  return {filename,bytes};
 });
 if(mode==='zip'){
  const Zip=require('jszip'),zip=new Zip();for(const r of rows)zip.file(r.filename,r.bytes);
  await fs.writeFile(target,await zip.generateAsync({type:'nodebuffer',compression:'STORE'}),{flag:'wx'});
 }else{
  await fs.mkdir(target,{recursive:false});
  try{for(const r of rows){const file=path.join(target,...r.filename.split('/'));await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,r.bytes,{flag:'wx'});}}
  catch(e){throw Error('내보내기 일부 실패 · 생성된 파일을 확인하세요: '+String(e.message||e));}
 }
 return {count:rows.length,path:target};
}
module.exports={parseIconPack,parseIconFolder,readPacks,registerPack,removePack,exportIconImages};
