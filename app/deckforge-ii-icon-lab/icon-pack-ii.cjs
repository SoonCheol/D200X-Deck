'use strict';
// DeckForge II independent icon library; no editor or Electron imports.
const Zip = require('jszip');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { createReadStream } = require('node:fs');
const LIMIT = Object.freeze({archive:60*1024**2, expanded:100*1024**2, icon:6*1024**2, json:4*1024**2, icons:10000, packs:32});
const types = new Map(Object.entries({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',svg:'image/svg+xml'}));
const extensions = {'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp','image/svg+xml':'svg'};
const purposes = new Set(['fusion-original','fusion-basic','home-assistant']);
const fail = message => { throw new Error(message); };
const hash = value => createHash('sha256').update(value).digest('hex').slice(0,20);
const mime = name => types.get(String(name).split('.').pop().toLowerCase());
const part = v => typeof v==='string' && v.length>0 && v.length<=250 && !/[\\/\x00-\x1f\x7f]/.test(v) && v!=='.' && v!=='..';
const safePath = v => typeof v==='string' && v.length<500 && v.split('/').every(part);
const windowsPart = v => part(v) && !/[<>:"|?*]/.test(v) && !/[. ]$/.test(v) && !/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(v);
const exportPath = v => safePath(v) && v.split('/').every(windowsPart);
const uri = (data, type) => `data:${type};base64,${data.toString('base64')}`;
const label = (v, fallback, max) => typeof v==='string' && v.trim() ? v.trim().slice(0,max) : fallback;
const tags = v => Array.isArray(v) ? v.filter(x=>typeof x==='string').slice(0,30).map(x=>x.slice(0,60)) : [];
const object = v => v!==null && typeof v==='object' && !Array.isArray(v);
const json = (bytes, name) => {
  if(bytes.length>LIMIT.json)fail(name+' JSON 용량 제한 초과');
  try{return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''),(k,v)=>['__proto__','constructor','prototype'].includes(k)?undefined:v);}
  catch{fail(name+' JSON 형식이 올바르지 않습니다.');}
};
function validImageBytes(data,type){
  if(!Buffer.isBuffer(data)||!data.length||data.length>LIMIT.icon)return false;
  switch(type){
    case 'image/png':return data.length>=24&&data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
    case 'image/jpeg':return data.length>4&&data[0]===255&&data[1]===216;
    case 'image/gif':return /^GIF8[79]a$/.test(data.toString('ascii',0,6));
    case 'image/webp':return data.length>=12&&data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP';
    case 'image/svg+xml':{
      const xml=data.toString('utf8');
      // Conservative prefilter only; SVG still requires an explicit safe renderer.
      return /^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(xml)
        && !/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet|<\s*(?:[\w.-]+:)?(?:script|foreignObject|animate\w*|set|discard)\b|\son[\w:-]+\s*=|@import|\burl\s*\(\s*['"]?\s*(?!#)/i.test(xml)
        && !/(?:href|src)\s*=\s*(['"])(?!\s*#)[\s\S]*?\1/i.test(xml);
    }
    default:return false;
  }
}
function imageData(value){
  const m=typeof value==='string'&&/^data:(image\/(?:png|jpeg|gif|webp|svg\+xml));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!m||m[2].length>4*Math.ceil(LIMIT.icon/3))fail('올바르지 않은 이미지 데이터');
  const bytes=Buffer.from(m[2],'base64');
  if(!validImageBytes(bytes,m[1]))fail('아이콘 이미지가 올바르지 않습니다.');
  return {bytes,type:m[1]};
}
// Count every emitted chunk BEFORE retaining it. Pause the inflater immediately
// on violation; never call entry.async() on untrusted compressed data.
function unpack(entry, cap, budget){
  return new Promise((resolve,reject)=>{
    const stream=entry.internalStream('nodebuffer');
    let chunks=[],size=0,done=false;
    const abort=e=>{if(done)return;done=true;chunks=[];stream.pause();reject(e);};
    stream.on('data',chunk=>{
      if(done)return;
      if(size+chunk.length>cap||budget.used+chunk.length>LIMIT.expanded){abort(new Error('압축 해제 용량 제한 초과'));return;}
      size+=chunk.length;budget.used+=chunk.length;chunks.push(chunk);
    }).on('error',abort).on('end',()=>{
      if(done)return;done=true;resolve(Buffer.concat(chunks,size));chunks=[];
    }).resume();
  });
}
async function parseIconPack(input,render,displayName='가져온 아이콘팩'){
  if(!Buffer.isBuffer(input)||input.length<10||input.length>LIMIT.archive)fail('아이콘팩 크기는 60MB 이하여야 합니다.');
  if(input.toString('ascii',0,2)!=='PK')fail('ZIP 기반 아이콘팩이 아닙니다.');
  const archive=await Zip.loadAsync(input,{checkCRC32:false,createFolders:false});
  const entries=Object.values(archive.files);
  if(entries.length>LIMIT.icons+30)fail('압축 파일에 항목이 너무 많습니다.');
  let declared=0;
  for(const e of entries){
    if(e.dir)continue;
    if(!safePath(e.name)||(e.unsafeOriginalName!==undefined&&e.unsafeOriginalName!==e.name))fail('안전하지 않은 압축 경로');
    const n=e._data?.uncompressedSize;
    if(!Number.isSafeInteger(n)||n<0||(declared+=n)>LIMIT.expanded)fail('압축 해제 용량 제한 초과');
  }
  const files=entries.filter(e=>!e.dir), indexes=files.filter(e=>/(^|\/)icons\.json$/i.test(e.name));
  const indexed=indexes.length===1, root=indexed?indexes[0].name.slice(0,-10):'';
  const budget={used:0}, manifestEntry=archive.file(root+'manifest.json');
  const manifest=manifestEntry?json(await unpack(manifestEntry,LIMIT.json,budget),'manifest'):{};
  if(!object(manifest))fail('manifest JSON 형식이 올바르지 않습니다.');
  const list=indexed?json(await unpack(indexes[0],LIMIT.json,budget),'icons'):files.filter(e=>mime(e.name)&&!/(^|\/)(icon|categoryicon|preview)\.(png|svg|jpe?g)$/i.test(e.name)).map(e=>({path:e.name,name:path.posix.basename(e.name).replace(/\.[^.]+$/,'')}));
  if(!Array.isArray(list)||!list.length||list.length>LIMIT.icons)fail('아이콘은 1~10000개만 지원합니다.');
  const icons=[];
  for(const item of list){
    if(!object(item)||!safePath(item.path)||!mime(item.path))fail('아이콘 파일 경로 또는 형식이 올바르지 않습니다.');
    const entry=archive.file((indexed?root+'icons/':'')+item.path);
    if(!entry)fail('아이콘 파일이 없습니다: '+item.path);
    const bytes=await unpack(entry,LIMIT.icon,budget),type=mime(item.path);
    if(!validImageBytes(bytes,type))fail('아이콘 이미지가 올바르지 않습니다: '+item.path);
    const original=uri(bytes,type);
    const image=render?await render(bytes,type,item.path):type==='image/svg+xml'?null:original;
    if(!image)fail('SVG 이미지 변환기가 필요합니다.');
    if(render){const result=imageData(image);if(type==='image/svg+xml'&&result.type==='image/svg+xml')fail('SVG는 래스터 이미지로 변환해야 합니다.');}
    icons.push({name:typeof item.name==='string'&&item.name.trim()?item.name.slice(0,100):item.path,filename:item.path,tags:tags(item.tags),image,...(image!==original?{originalImage:original}:{})});
  }
  const name=label(manifest.Name||manifest.name,displayName,120),version=label(manifest.Version||manifest.version,'1.0.0',40);
  if(!name||!version)fail('아이콘팩 이름 또는 버전이 올바르지 않습니다.');
  return {id:hash(input),name,version,purpose:purposes.has(manifest.DeckForgePurpose)?manifest.DeckForgePurpose:'general',packageProfile:indexed?(/\.sdIconPack\/$/i.test(root)?'elgato-icon-index':'indexed-icons'):'raster-images',author:typeof manifest.Author==='string'?manifest.Author.slice(0,120):'',icons};
}
async function readBoundedFile(file,limit){
  const chunks=[];let size=0;
  for await(const chunk of createReadStream(file)){
    size+=chunk.length;if(size>limit)fail('아이콘팩 용량 제한 초과');chunks.push(chunk);
  }
  return Buffer.concat(chunks,size);
}
async function parseIconFolder(folder,render){
  const root=path.resolve(folder),info=await fs.lstat(root);
  if(!info.isDirectory()||info.isSymbolicLink())fail('아이콘팩 폴더를 선택하세요.');
  const archive=new Zip();let count=0,total=0;
  async function walk(dir,relative,depth){
    if(depth>8)fail('아이콘팩 폴더 깊이 제한 초과');
    for(const e of await fs.readdir(dir,{withFileTypes:true})){
      const name=relative?relative+'/'+e.name:e.name,full=path.join(dir,e.name);
      if(!safePath(name)||e.isSymbolicLink())fail('안전하지 않은 경로 또는 심볼릭 링크');
      if(e.isDirectory()){await walk(full,name,depth+1);continue;}
      if(!e.isFile())continue;
      if(++count>LIMIT.icons+30)fail('아이콘팩 항목 개수 제한 초과');
      const stat=await fs.lstat(full);
      if(!stat.isFile()||stat.isSymbolicLink())fail('안전하지 않은 파일');
      const isImage=!!mime(name),isJSON=/(^|\/)(icons|manifest)\.json$/i.test(name);
      if(stat.size>LIMIT.expanded-total||isImage&&stat.size>LIMIT.icon||isJSON&&stat.size>LIMIT.json)fail('아이콘팩 용량 제한 초과');
      if(isImage||isJSON){const data=await readBoundedFile(full,Math.min(LIMIT.expanded-total,isImage?LIMIT.icon:LIMIT.json));total+=data.length;archive.file(name,data,{createFolders:false});}
      else total+=stat.size;
    }
  }
  await walk(root,'',0);
  const pack=await parseIconPack(await archive.generateAsync({type:'nodebuffer',compression:'DEFLATE'}),render,path.basename(root));
  return {...pack,id:hash('folder:'+root.toLowerCase())};
}
async function readPacks(file){
  let raw;try{raw=await fs.readFile(file,'utf8');}catch(e){if(e.code==='ENOENT')return [];throw e;}
  const packs=JSON.parse(raw.replace(/^\uFEFF/,''));
  if(!Array.isArray(packs))fail('저장된 아이콘팩 목록이 손상되었습니다.');
  return packs.filter(p=>object(p)&&typeof p.id==='string'&&Array.isArray(p.icons)).slice(0,LIMIT.packs);
}
const pending=new Map();
function serialized(file,fn){
  const key=process.platform==='win32'?path.resolve(file).toLowerCase():path.resolve(file);
  const job=(pending.get(key)||Promise.resolve()).catch(()=>{}).then(fn);
  pending.set(key,job);
  return job.finally(()=>{if(pending.get(key)===job)pending.delete(key);});
}
async function store(file,packs){
  await fs.mkdir(path.dirname(file),{recursive:true});
  const temp=file+'.'+randomUUID()+'.tmp';
  try{await fs.writeFile(temp,JSON.stringify(packs),{encoding:'utf8',flag:'wx'});await fs.rename(temp,file);}
  catch(e){await fs.rm(temp,{force:true}).catch(()=>{});throw e;}
}
const protectedId=id=>['builtin-fluentui-filled','builtin-fluentui-regular'].includes(id);
async function registerPack(file,pack){
  if(!object(pack)||typeof pack.id!=='string'||!pack.id||!Array.isArray(pack.icons)||!pack.icons.length||pack.icons.length>LIMIT.icons)fail('잘못된 아이콘팩');
  return serialized(file,async()=>{
    const all=await readPacks(file),i=all.findIndex(p=>p.id===pack.id);
    if(i<0&&all.length>=LIMIT.packs)fail('아이콘팩 최대 32개까지 등록할 수 있습니다.');
    if(i<0)all.push(pack);else all[i]=pack;
    await store(file,all);return all;
  });
}
async function removePack(file,id){
  if(typeof id!=='string'||!id||id.length>128||protectedId(id))fail('기본 아이콘팩은 삭제할 수 없습니다.');
  return serialized(file,async()=>{
    const all=await readPacks(file),found=all.find(p=>p.id===id);
    if(!found)return false;if(found.source==='bundled')fail('기본 아이콘팩은 삭제할 수 없습니다.');
    await store(file,all.filter(p=>p.id!==id));return true;
  });
}
function imageEntries(pack,restoreNames){
  if(!Array.isArray(pack?.icons)||!pack.icons.length||pack.icons.length>LIMIT.icons)fail('아이콘팩 개수 오류');
  const files=new Set(),dirs=new Set(),entries=[];let total=0,converted=0;
  for(const icon of pack.icons){
    const {bytes,type}=imageData(icon.originalImage||icon.image);let name=icon.filename||icon.name;
    if(restoreNames&&typeof name==='string'&&/^\d{3,}\.[^./]+$/.test(path.posix.basename(name))&&typeof icon.name==='string'){
      const title=icon.name.trim();if(windowsPart(title)&&/\p{L}/u.test(title))name=path.posix.join(path.posix.dirname(name),mime(title)?title:title+path.posix.extname(name));
    }
    if(!exportPath(name))fail('안전하지 않은 파일명: '+name);
    if(mime(name)!==type){name=name.replace(/\.[^./]+$/,'')+'.'+extensions[type];converted++;}
    if(!exportPath(name))fail('안전하지 않은 파일명: '+name);
    const key=name.toLowerCase(),components=key.split('/');
    if(files.has(key)||dirs.has(key))fail('중복 파일명: '+name);
    for(let i=1;i<components.length;i++){const dir=components.slice(0,i).join('/');if(files.has(dir))fail('파일과 폴더 이름 충돌');dirs.add(dir);}
    files.add(key);total+=bytes.length;if(total>LIMIT.expanded)fail('내보내기 용량 제한 초과');
    entries.push({name,bytes,icon});
  }
  return {entries,converted,total};
}
async function encodeStandardPack(pack,{cover,fallback}={}){
  const {entries,total}=imageEntries(pack,false),zip=new Zip(),root='com.deckforge.'+String(pack.id).replace(/[^a-z0-9.-]/gi,'-')+'.sdIconPack/';
  const list=entries.map(e=>({path:e.name,name:e.icon.name,tags:tags(e.icon.tags)}));
  const description=pack.purpose==='fusion-original'?'Fusion에서 수집한 개인용 원본 아이콘':pack.purpose==='fusion-basic'?'사용자 원본 기반 개인용 기본 아이콘':'개인용 아이콘팩';
  const manifest={Name:pack.name,Version:pack.version||'1.0.0',Author:pack.author||'DeckForge',Icon:'icon.png',DeckForgePurpose:purposes.has(pack.purpose)?pack.purpose:'general',Description:description};
  const index=Buffer.from(JSON.stringify(list)),meta=Buffer.from(JSON.stringify(manifest));
  const representative=(cover?await cover(entries[0].bytes,entries[0].name):null)||fallback;
  if(!validImageBytes(representative,'image/png'))fail('아이콘팩 대표 이미지 생성 실패');
  if(index.length>LIMIT.json||meta.length>LIMIT.json||total+index.length+meta.length+representative.length>LIMIT.expanded)fail('내보내기 용량 제한 초과');
  for(const e of entries)zip.file(root+'icons/'+e.name,e.bytes,{createFolders:false});
  zip.file(root+'icon.png',representative,{createFolders:false});zip.file(root+'icons.json',index,{createFolders:false});zip.file(root+'manifest.json',meta,{createFolders:false});
  const data=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});if(data.length>LIMIT.archive)fail('ZIP 크기 60MB 제한 초과');return data;
}
async function exportIconImages(pack,target,mode){
  const {entries,converted}=imageEntries(pack,true);
  if(mode==='zip'){
    if(path.extname(target).toLowerCase()!=='.zip')fail('ZIP 확장자를 사용하세요.');
    const zip=new Zip();for(const e of entries)zip.file(e.name,e.bytes,{createFolders:false});
    const data=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});if(data.length>LIMIT.archive)fail('ZIP 크기 60MB 제한 초과');
    await fs.writeFile(target,data,{flag:'wx'});
  }else if(mode==='folder'){
    const root=path.resolve(target);await fs.mkdir(root,{recursive:false});
    for(const e of entries){const file=path.resolve(root,...e.name.split('/')),relative=path.relative(root,file);if(!relative||relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))fail('안전하지 않은 내보내기 경로');await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,e.bytes,{flag:'wx'});}
  }else fail('내보내기 형식 오류');
  return {kind:'exported',name:pack.name,count:entries.length,converted,path:target};
}
module.exports={parseIconPack,parseIconFolder,readPacks,registerPack,removePack,exportIconImages,encodeStandardPack,validImageBytes};
