'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),JSZip=require('jszip');
const {basicIcon}=require('./fusion-basic-art.cjs');
const idOK=id=>typeof id==='string'&&/^[A-Za-z0-9._-]{1,180}$/.test(id)&&!['.','..','__proto__','constructor','prototype'].includes(id);
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const format='deckforge-ii-fusion-original-v1';
function createArtwork(dataDir,{decode,notify=()=>{}}={}){
 const root=path.join(dataDir,'FusionArtwork'),config=path.join(root,'selection.json');let serial=Promise.resolve(),revision=0;
 async function readJSON(file,max){const st=await fs.stat(file);if(!st.isFile()||st.size>max)throw Error('파일 크기 오류');return JSON.parse(await fs.readFile(file,'utf8'));}
 async function readSelection(){try{const v=await readJSON(config,8192);return {mode:v.mode==='original'?'original':'basic',pack:typeof v.pack==='string'&&/^[0-9a-f-]{36}$/.test(v.pack)?v.pack:null};}catch{return {mode:'basic',pack:null};}}
 function validateManifest(v){if(v?.format!==format||!v.icons||typeof v.icons!=='object'||Array.isArray(v.icons))throw Error('Fusion 원본 아이콘팩 형식 오류');const entries=Object.entries(v.icons);if(!entries.length||entries.length>10000)throw Error('아이콘 수 오류');for(const [id,item] of entries)if(!idOK(id)||item?.file!=='icons/'+id+'.png'||!(/^[a-f0-9]{64}$/).test(item.sha256))throw Error('아이콘 목록 오류');return v;}
 let manifestCache=null;
 async function loadPack(sel){if(!sel.pack)return null;try{const dir=path.join(root,sel.pack),file=path.join(dir,'manifest.json'),stat=await fs.stat(file);if(!stat.isFile())return null;const key=file+':'+stat.mtimeMs+':'+stat.size;if(manifestCache?.key===key)return manifestCache.value;const value={dir,manifest:validateManifest(await readJSON(file,4*1024*1024))};manifestCache={key,value};return value;}catch{manifestCache=null;return null;}}
 async function info(){const sel=await readSelection(),pack=await loadPack(sel);return {mode:sel.mode,effective:sel.mode==='original'&&pack?'original':'basic',count:pack?Object.keys(pack.manifest.icons).length:0,revision};}
 async function writeSelection(sel){await fs.mkdir(root,{recursive:true});const tmp=config+'.'+crypto.randomUUID()+'.tmp';try{await fs.writeFile(tmp,JSON.stringify(sel),{flag:'wx'});await fs.rename(tmp,config);}finally{await fs.rm(tmp,{force:true}).catch(()=>{});}revision++;manifestCache=null;notify();return info();}
 function queue(fn){const task=serial.then(fn);serial=task.catch(()=>{});return task;}
 function setMode(mode){return queue(async()=>{if(!['basic','original'].includes(mode))throw Error('아이콘 모드 오류');const sel=await readSelection();if(mode==='original'&&!await loadPack(sel))throw Error('원본 아이콘팩을 먼저 설치하세요.');return writeSelection({...sel,mode});});}
 function importPack(file){return queue(async()=>{const stat=await fs.stat(file);if(!stat.isFile()||stat.size>60*1024*1024)throw Error('아이콘팩 크기 오류');const zip=await JSZip.loadAsync(await fs.readFile(file));if(Object.keys(zip.files).length>10002)throw Error('아이콘팩 항목 수 초과');const mf=zip.file('manifest.json');if(!mf||mf._data.uncompressedSize>4*1024*1024)throw Error('목록 파일 오류');const manifest=validateManifest(JSON.parse(await mf.async('string')));await fs.mkdir(root,{recursive:true});const id=crypto.randomUUID(),dir=path.join(root,id);await fs.mkdir(path.join(dir,'icons'),{recursive:true});let total=0;
 try{for(const [key,v] of Object.entries(manifest.icons)){const entry=zip.file(v.file);if(!entry||entry._data.uncompressedSize>768*1024)throw Error('아이콘 파일 누락/크기 오류: '+key);const data=await entry.async('nodebuffer');total+=data.length;if(total>128*1024*1024||data.length>768*1024)throw Error('아이콘 크기 오류: '+key);if(hash(data)!==v.sha256)throw Error('아이콘 SHA256 불일치: '+key);if(data.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('아이콘 PNG 서명 오류: '+key);if(!decode(data))throw Error('아이콘 PNG 디코딩 오류: '+key);await fs.writeFile(path.join(dir,v.file),data);}
 await fs.writeFile(path.join(dir,'manifest.json'),JSON.stringify(manifest));const prior=await readSelection();const result=await writeSelection({mode:'basic',pack:id});if(prior.pack&&prior.pack!==id)await fs.rm(path.join(root,prior.pack),{recursive:true,force:true}).catch(()=>{});return result;
 }catch(e){await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});throw e;}});}
 async function icon(id){if(!idOK(id))return null;try{const sel=await readSelection();if(sel.mode==='original'){const pack=await loadPack(sel),item=pack&&Object.hasOwn(pack.manifest.icons,id)?pack.manifest.icons[id]:null;if(item){const file=path.join(pack.dir,item.file),st=await fs.stat(file);if(st.isFile()&&st.size<=768*1024){const data=await fs.readFile(file);if(hash(data)===item.sha256&&decode(data))return 'data:image/png;base64,'+data.toString('base64');}}}}catch{}return basicIcon(id);}
 return {info,setMode,importPack,icon};
}
module.exports={createArtwork};
