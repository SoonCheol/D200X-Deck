'use strict';
// Independent Fusion metadata and installation. Public Autodesk API contract.
const fs=require('node:fs/promises'),path=require('node:path'),{randomUUID}=require('node:crypto');
const safeId=id=>typeof id==='string'&&/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,179}$/.test(id)&&!/[. ]$/.test(id)&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(id);
const str=(s,max=1000)=>typeof s==='string'?s.slice(0,max):'';
async function readDiscovery(file){
 try{
  const st=await fs.lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.size>8192)return null;
  const d=JSON.parse(await fs.readFile(file,'utf8'));
  if(d.protocol!==1||!Number.isInteger(d.pid)||d.pid<=0||!Number.isInteger(d.port)||d.port<1024||d.port>65535||typeof d.token!=='string'||!/^[a-f0-9]{64}$/.test(d.token))return null;
  try{process.kill(d.pid,0);}catch(e){if(e.code!=='EPERM')return null;}
  return {pid:d.pid,port:d.port,token:d.token};
 }catch{return null;}
}
function normaliseCatalog(raw){
 const result=new Map();
 const data=raw?.commands??raw;
 const rows=Array.isArray(data)?data.map(v=>[v?.id,v]):Object.entries(data||{});
 for(const [id,v] of rows){
  if(!safeId(id))continue;
  if(typeof v==='string')result.set(id,{ko:v,en:'',category:''});
  else if(v&&typeof v==='object')result.set(id,{ko:str(v.ko||v.name,300),en:str(v.en,300),category:str(v.category,300)});
 }
 return result;
}
function projectCommands(data,names=new Map(),limit=1000){
 if(data?.ok!==true||!Array.isArray(data.commands))throw Error('Fusion 명령 목록 형식 오류');
 const out=new Map();
 for(const v of data.commands){
  if(!safeId(v?.id)||out.has(v.id))continue;
  const n=names.get(v.id)||{};
  const name=str(v.name,300)||n.ko||n.en||v.id;
  out.set(v.id,{id:v.id,name,ko:str(v.ko||n.ko,300),en:str(v.en||n.en,300),category:str(v.category||n.category,300),tooltip:str(v.tooltip,limit)});
 }
 return [...out.values()];
}
function search(rows,q,offset=0,size=100){
 const tokens=String(q).normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
 const filtered=rows.filter(row=>{const hay=[row.id,row.name,row.ko,row.en,row.category,row.tooltip].filter(Boolean).join(' ').normalize('NFKC').toLowerCase();return tokens.every(token=>hay.includes(token));});
 const start=Math.max(0,Math.floor(offset));return {total:filtered.length,items:filtered.slice(start,start+size)};
}
function mergeTooltips(old,rows){
 const data=Object.create(null);let collected=0,missing=0;
 for(const [id,value] of Object.entries(old||{}))if(safeId(id)&&typeof value==='string'&&value.trim())data[id]=str(value);
 for(const row of rows){if(!safeId(row.id))continue;if(typeof row.tooltip==='string'&&row.tooltip.trim()){data[row.id]=str(row.tooltip);collected++;}else missing++;}
 return {data,scanned:rows.length,collected,missing,total:Object.keys(data).length};
}
async function installFusionAddin(source,{appData}){
 const name='DeckForgeIIBridge',files=[name+'.py',name+'.manifest'];
 const roots=['Autodesk Fusion 360','Autodesk Fusion'].map(n=>path.join(appData,'Autodesk',n,'API','AddIns'));
 const found=[];
 for(const dir of roots)try{const st=await fs.lstat(dir);if(st.isDirectory()&&!st.isSymbolicLink())found.push(await fs.realpath(dir));}catch(e){if(e.code!=='ENOENT')throw e;}
 const distinct=[...new Set(found.map(p=>p.toLowerCase()))];
 if(distinct.length!==1)throw Error('Fusion에서 실제 AddIns 폴더를 확인하세요. 자동 설치 경로가 확정되지 않았습니다.');
 const base=found[0],target=path.join(base,name),bytes=[];
 for(const file of files){const p=path.join(source,name,file),st=await fs.lstat(p);if(!st.isFile()||st.isSymbolicLink())throw Error('II 애드인 원본 누락');bytes.push(await fs.readFile(p));}
 try{
  const st=await fs.lstat(target);if(!st.isDirectory()||st.isSymbolicLink())throw Error('II 애드인 폴더 충돌');
  for(let i=0;i<files.length;i++){const p=path.join(target,files[i]),s=await fs.lstat(p);if(!s.isFile()||s.isSymbolicLink()||!(await fs.readFile(p)).equals(bytes[i]))throw Error('기존 II 애드인 파일이 다릅니다. 덮어쓰지 않습니다.');}
  return {installed:true,alreadyInstalled:true,path:target};
 }catch(e){if(e.code!=='ENOENT')throw e;}
 const work=path.join(base,'.ii-install-'+randomUUID());await fs.mkdir(work);
 try{for(let i=0;i<files.length;i++)await fs.writeFile(path.join(work,files[i]),bytes[i],{flag:'wx'});await fs.rename(work,target);return {installed:true,alreadyInstalled:false,path:target};}
 finally{await fs.rm(work,{recursive:true,force:true});}
}
module.exports={safeId,readDiscovery,normaliseCatalog,projectCommands,search,mergeTooltips,installFusionAddin};
