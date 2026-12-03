'use strict';
/* Isolated, explicit-save workspace. Never opens the old production store. */
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {validate}=require('./profile-pages-ii.cjs');
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function createWorkspace(directory){
 if(!path.isAbsolute(directory))throw Error('절대 작업 경로가 필요합니다.');
 const file=path.join(directory,'ii-rebuild-workspace.json'),backup=file+'.bak';
 let queue=Promise.resolve();
 async function read(){
  let bytes;try{bytes=await fs.readFile(file);}catch(e){if(e.code==='ENOENT')return {state:null,revision:null};throw e;}
  const state=validate(JSON.parse(bytes.toString('utf8')));
  return {state,revision:digest(bytes)};
 }
 async function save(state,expectedRevision){
  // Snapshot at submission time; later mutations cannot change a queued write.
  const snapshot=validate(JSON.parse(JSON.stringify(state)));
  if(expectedRevision!==null&&!(typeof expectedRevision==='string'&&/^[a-f0-9]{64}$/.test(expectedRevision)))throw Error('저장 리비전 오류');
  const bytes=Buffer.from(JSON.stringify(snapshot,null,2)+'\n');
  const task=queue.catch(()=>{}).then(async()=>{
   const prior=await read();
   if(prior.revision!==expectedRevision)throw Error('프로필이 변경되었습니다. 다시 읽으세요.');
   await fs.mkdir(directory,{recursive:true});
   const tmp=file+'.'+crypto.randomUUID()+'.tmp',backupTmp=tmp+'.bak';
   async function writeDurable(target,data){
    const h=await fs.open(target,'wx');try{await h.writeFile(data);await h.sync();}finally{await h.close();}
   }
   try{
    await writeDurable(tmp,bytes);
    if(prior.revision!==null){
     const old=await fs.readFile(file);
     if(digest(old)!==prior.revision)throw Error('저장 중 프로필 변경 감지');
     await writeDurable(backupTmp,old);await fs.rename(backupTmp,backup);
    }
    if((await read()).revision!==expectedRevision)throw Error('저장 직전 프로필 변경 감지');
    await fs.rename(tmp,file);
    return {revision:digest(bytes)};
   }finally{await Promise.all([fs.rm(tmp,{force:true}),fs.rm(backupTmp,{force:true})]);}
  });
  queue=task;return task;
 }
 return {read,save,file,backup};
}
module.exports={createWorkspace};
