'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const RETENTION_MS=7*24*60*60*1000,MAX_BYTES=512*1024;
function createFusionSetupLog(dataDir,{now=Date.now,maxBytes=MAX_BYTES}={}){
 const file=path.join(dataDir,'fusion-setup.jsonl');
 function maintain(record){
  let tmp;
  try{
   const time=now(),cutoff=time-RETENTION_MS;let lines=[];
   try{
    const stat=fs.statSync(file);
    if(stat.isFile()){
     const size=Math.min(stat.size,maxBytes),buf=Buffer.alloc(size),fd=fs.openSync(file,'r');let read;
     try{read=fs.readSync(fd,buf,0,size,stat.size-size);}finally{fs.closeSync(fd);}
     let raw=buf.subarray(0,read).toString('utf8');
     if(stat.size>size)raw=raw.slice(raw.indexOf('\n')+1);
     lines=raw.split('\n').filter(line=>{try{const t=Date.parse(JSON.parse(line).at);return Number.isFinite(t)&&t>=cutoff&&t<=time;}catch{return false;}});
    }
   }catch(e){if(e.code!=='ENOENT')return;}
   if(record)lines.push(JSON.stringify({at:new Date(time).toISOString(),...record}));
   let bytes=lines.reduce((n,line)=>n+Buffer.byteLength(line)+1,0);
   while(lines.length&&bytes>maxBytes)bytes-=Buffer.byteLength(lines.shift())+1;
   if(!lines.length){fs.rmSync(file,{force:true});return;}
   fs.mkdirSync(dataDir,{recursive:true});
   tmp=file+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(tmp,lines.join('\n')+'\n',{flag:'wx'});fs.renameSync(tmp,file);
  }catch{}finally{if(tmp)try{fs.rmSync(tmp,{force:true});}catch{}}
 }
 maintain();
 return {write:record=>maintain(record)};
}
module.exports={createFusionSetupLog,RETENTION_MS,MAX_BYTES};
