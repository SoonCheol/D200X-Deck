'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),JSZip=require('jszip');
const {basicIcon}=require('./fusion-basic-art.cjs');
const idOK=id=>typeof id==='string'&&/^[A-Za-z0-9._-]{1,180}$/.test(id)&&!['.','..','__proto__','constructor','prototype'].includes(id);
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const format='deckforge-ii-fusion-original-v1';
const bundledMenuHash='773cbf6ba757edc4feed4b95bf34464b6359a30bf7f173075e8ddbc0ac6580df';
let bundledMenuPromise;
function bundledMenu(){return bundledMenuPromise??=(async()=>{
 const data=await fs.readFile(path.join(__dirname,'fusion-basic-menu.streamDeckIconPack'));
 if(hash(data)!==bundledMenuHash)throw Error('Fusion 내장 기본팩 SHA-256 불일치');
 const zip=await JSZip.loadAsync(data,{checkCRC32:true}),root='com.deckforge.fusion-menu-basic.sdIconPack/';
 const list=JSON.parse(await zip.file(root+'icons.json').async('string'));
 if(!Array.isArray(list)||list.length!==321)throw Error('Fusion 내장 기본팩 수량 오류');
 const map=new Map();
 for(const item of list){
  const id=typeof item.path==='string'&&item.path.endsWith('.png')?item.path.slice(0,-4):null;
  if(!idOK(id)||map.has(id))throw Error('Fusion 내장 기본팩 ID 오류');
  const entry=zip.file(root+'icons/'+id+'.png');if(!entry)throw Error('Fusion 내장 기본 아이콘 누락: '+id);
  const png=await entry.async('nodebuffer');
  if(png.length<24||png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||png.readUInt32BE(16)!==144||png.readUInt32BE(20)!==144)throw Error('Fusion 내장 기본 아이콘 규격 오류: '+id);
  map.set(id,'data:image/png;base64,'+png.toString('base64'));
 }
 return map;
 })();}

function createArtwork(dataDir,{decode,notify=()=>{},library=()=>null}={}){
 const root=path.join(dataDir,'FusionArtwork'),config=path.join(root,'selection.json');let serial=Promise.resolve(),revision=0;
 async function readJSON(file,max){const st=await fs.stat(file);if(!st.isFile()||st.size>max)throw Error('파일 크기 오류');return JSON.parse(await fs.readFile(file,'utf8'));}
 async function readSelection(){try{const v=await readJSON(config,8192);return {mode:v.mode==='original'?'original':'basic',pack:typeof v.pack==='string'&&/^[0-9a-f-]{36}$/.test(v.pack)?v.pack:null,libraryPack:typeof v.libraryPack==='string'?v.libraryPack:null,basicLibraryPack:typeof v.basicLibraryPack==='string'?v.basicLibraryPack:null};}catch{return {mode:'basic',pack:null};}}
 function validateManifest(v){if(v?.format!==format||!v.icons||typeof v.icons!=='object'||Array.isArray(v.icons))throw Error('Fusion 원본 아이콘팩 형식 오류');const entries=Object.entries(v.icons);if(!entries.length||entries.length>10000)throw Error('아이콘 수 오류');for(const [id,item] of entries)if(!idOK(id)||item?.file!=='icons/'+id+'.png'||!(/^[a-f0-9]{64}$/).test(item.sha256))throw Error('아이콘 목록 오류');return v;}
 let manifestCache=null;
 async function loadPack(sel){if(!sel.pack)return null;try{const dir=path.join(root,sel.pack),file=path.join(dir,'manifest.json'),stat=await fs.stat(file);if(!stat.isFile())return null;const key=file+':'+stat.mtimeMs+':'+stat.size;if(manifestCache?.key===key)return manifestCache.value;const value={dir,manifest:validateManifest(await readJSON(file,4*1024*1024))};manifestCache={key,value};return value;}catch{manifestCache=null;return null;}}
 const packIndex=new WeakMap();function indexed(pack){if(!packIndex.has(pack)){const map=new Map();for(const icon of pack.icons){const id=path.posix.basename(icon.filename).replace(/\.png$/i,'');if(idOK(id)&&/\.png$/i.test(icon.filename)&&icon.image.startsWith('data:image/png;base64,'))map.set(id,icon.image);}packIndex.set(pack,map);}return packIndex.get(pack);}
 async function localBasic(sel,id){const pack=sel.basicLibraryPack?library(sel.basicLibraryPack):null;return (pack?.purpose==='fusion-basic'?indexed(pack).get(id):null)||(await bundledMenu()).get(id)||basicIcon(id);}
 async function info(){const sel=await readSelection(),standard=sel.libraryPack?library(sel.libraryPack):null,pack=sel.libraryPack?null:await loadPack(sel),basic=sel.basicLibraryPack?library(sel.basicLibraryPack):null,count=standard?.purpose==='fusion-original'?indexed(standard).size:pack?Object.keys(pack.manifest.icons).length:0;return {mode:sel.mode,effective:sel.mode==='original'&&count?'original':'basic',count,bundledCount:(await bundledMenu()).size,basicCount:basic?.purpose==='fusion-basic'?indexed(basic).size:0,revision,libraryPack:sel.libraryPack||null,basicLibraryPack:sel.basicLibraryPack||null};}
 function useLibraryPack(pack){return queue(async()=>{if(!['fusion-original','fusion-basic'].includes(pack?.purpose)||!indexed(pack).size)throw Error('Fusion PNG 아이콘팩이 아닙니다.');const sel=await readSelection();if(pack.purpose==='fusion-basic')return writeSelection({...sel,basicLibraryPack:pack.id,mode:'basic'});return writeSelection({...sel,libraryPack:pack.id,mode:'original'});});}
 function removeLibraryPack(id){return queue(async()=>{const sel=await readSelection();if(sel.basicLibraryPack===id)return writeSelection({...sel,basicLibraryPack:null});if(sel.libraryPack===id)return writeSelection({...sel,libraryPack:null,mode:'basic'});return info();});}
 async function writeSelection(sel){await fs.mkdir(root,{recursive:true});const tmp=config+'.'+crypto.randomUUID()+'.tmp';try{await fs.writeFile(tmp,JSON.stringify(sel),{flag:'wx'});await fs.rename(tmp,config);}finally{await fs.rm(tmp,{force:true}).catch(()=>{});}revision++;manifestCache=null;notify();return info();}
 function queue(fn){const task=serial.then(fn);serial=task.catch(()=>{});return task;}
 function setMode(mode){return queue(async()=>{if(!['basic','original'].includes(mode))throw Error('아이콘 모드 오류');const sel=await readSelection();if(mode==='original'&&!(sel.libraryPack?library(sel.libraryPack)&&indexed(library(sel.libraryPack)).size:await loadPack(sel)))throw Error('원본 아이콘팩을 먼저 설치하세요.');return writeSelection({...sel,mode});});}
 function importPack(file){return queue(async()=>{const stat=await fs.stat(file);if(!stat.isFile()||stat.size>60*1024*1024)throw Error('아이콘팩 크기 오류');const zip=await JSZip.loadAsync(await fs.readFile(file));if(Object.keys(zip.files).length>10002)throw Error('아이콘팩 항목 수 초과');const mf=zip.file('manifest.json');if(!mf||mf._data.uncompressedSize>4*1024*1024)throw Error('목록 파일 오류');const manifest=validateManifest(JSON.parse(await mf.async('string')));await fs.mkdir(root,{recursive:true});const id=crypto.randomUUID(),dir=path.join(root,id);await fs.mkdir(path.join(dir,'icons'),{recursive:true});let total=0;
 try{for(const [key,v] of Object.entries(manifest.icons)){const entry=zip.file(v.file);if(!entry||entry._data.uncompressedSize>768*1024)throw Error('아이콘 파일 누락/크기 오류: '+key);const data=await entry.async('nodebuffer');total+=data.length;if(total>128*1024*1024||data.length>768*1024)throw Error('아이콘 크기 오류: '+key);if(hash(data)!==v.sha256)throw Error('아이콘 SHA256 불일치: '+key);if(data.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('아이콘 PNG 서명 오류: '+key);if(!decode(data))throw Error('아이콘 PNG 디코딩 오류: '+key);await fs.writeFile(path.join(dir,v.file),data);}
 await fs.writeFile(path.join(dir,'manifest.json'),JSON.stringify(manifest));const prior=await readSelection();const result=await writeSelection({...prior,mode:'basic',pack:id,libraryPack:null});if(prior.pack&&prior.pack!==id)await fs.rm(path.join(root,prior.pack),{recursive:true,force:true}).catch(()=>{});return result;
 }catch(e){await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});throw e;}});}
 async function icon(id){if(!idOK(id))return null;const sel=await readSelection();try{if(sel.mode==='original'){if(sel.libraryPack){const standard=library(sel.libraryPack),uri=standard?.purpose==='fusion-original'&&indexed(standard).get(id);if(uri&&decode(Buffer.from(uri.split(',')[1],'base64')))return uri;}else{const pack=await loadPack(sel),item=pack&&Object.hasOwn(pack.manifest.icons,id)?pack.manifest.icons[id]:null;if(item){const file=path.join(pack.dir,item.file),st=await fs.stat(file);if(st.isFile()&&st.size<=768*1024){const data=await fs.readFile(file);if(hash(data)===item.sha256&&decode(data))return 'data:image/png;base64,'+data.toString('base64');}}}}}catch{}return localBasic(sel,id);}
 return {info,setMode,importPack,useLibraryPack,removeLibraryPack,icon};
}
module.exports={createArtwork};
