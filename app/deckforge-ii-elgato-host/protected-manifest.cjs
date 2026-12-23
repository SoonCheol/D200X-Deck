'use strict';
// Based on Tiebe/elgato-decrypter (MIT); see LICENSE.elgato-decrypter.
// Read-only experimental compatibility for locally installed Stream Deck.
// No proprietary binary, key, or decoded manifest is distributed or written to disk.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const MASK=(1n<<64n)-1n,M32=(1n<<32n)-1n,MULT=0x5851F42D4C957F2Dn,INC=0x14057B7EF767814Fn,INIT=0x1A08EE1184BA6D32n;
const maxManifest=16*1024*1024,maxExe=256*1024*1024;
const need=(ok,message)=>{if(!ok)throw Error(message);};
const u64=n=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(n);return b;};
function slice(b,o,n){need(Number.isSafeInteger(o)&&Number.isSafeInteger(n)&&o>=0&&n>=0&&o+n<=b.length,'Invalid protected container bounds');return b.subarray(o,o+n);}
function pcg(s){const r=(s>>59n)&31n,x=((s^(s>>18n))>>27n);return Number(((x>>r)|(x<<((-r)&31n)))&M32);}
function step(s){return (s*MULT+INC)&MASK;}
function advance(s,n){let am=1n,ai=0n,m=MULT,a=INC;while(n){if(n&1n){am=am*m&MASK;ai=(ai*m+a)&MASK;}a=(m+1n)*a&MASK;m=m*m&MASK;n>>=1n;}return (am*s+ai)&MASK;}
function unwrap(bytes,seed,offset){
 if(seed===0n)return bytes;
 const h=seed^(seed>>16n);let s=advance((MULT*seed+INIT)&MASK,BigInt(offset)+((h^(h>>32n))&65535n));
 const out=Buffer.alloc(bytes.length);for(let i=0;i<bytes.length;i++){out[i]=bytes[i]^pcg(s);s=step(s);}return out;
}
function derive(indices,mask,seed){
 const p=Array.from({length:256},(_,i)=>i),inverse=new Uint8Array(256);let s=seed;
 for(let i=255;i>0;i--){const j=pcg(s)%i;s=step(s);[p[i],p[j]]=[p[j],p[i]];}
 p.forEach((x,i)=>inverse[x]=i);return Buffer.from(indices.map((x,i)=>inverse[x]^mask[i]));
}
function candidates(b){
 need(b.toString('ascii',0,2)==='MZ','Invalid Stream Deck executable');
 const pe=b.readUInt32LE(60);need(b.toString('ascii',pe,pe+4)==='PE\0\0','Invalid PE signature');
 const n=b.readUInt16LE(pe+6),table=pe+24+b.readUInt16LE(pe+20),sec=[];
 need(n>0&&n<=96,'Invalid PE table');
 for(let i=0;i<n;i++){const o=table+40*i,rva=b.readUInt32LE(o+12),size=b.readUInt32LE(o+16),raw=b.readUInt32LE(o+20);slice(b,raw,size);sec.push({rva,size,raw,exec:!!(b.readUInt32LE(o+36)&0x20000000)});}
 const offsetToRva=o=>{const s=sec.find(s=>o>=s.raw&&o<s.raw+s.size);return s?s.rva+o-s.raw:null;};
 const rvaToOffset=r=>{const s=sec.find(s=>r>=s.rva&&r<s.rva+s.size);return s?s.raw+r-s.rva:null;};
 const rip=(o,len,disp)=>{const r=offsetToRva(o+len);if(r===null)return null;return rvaToOffset(r+b.readInt32LE(o+disp));};
 const exec=o=>sec.some(s=>s.exec&&o>=s.raw&&o<s.raw+s.size);
 const mov=o=>o>=0&&(b[o]&0xf8)===0x48&&(b[o+1]&0xf8)===0xb8;
 const bounded=(pattern,start,end)=>{if(start<0||end<start+pattern.length)return -1;const i=b.indexOf(pattern,start);return i>=0&&i+pattern.length<=end?i:-1;};
 const seeds=new Set(),mult=u64(MULT),inc=u64(INC),imul=Buffer.from([0x4d,0x0f,0xaf]),bound=Buffer.from([0xff,0,0,0]);
 for(let off=b.indexOf(mult);off>=0;off=b.indexOf(mult,off+1)){
  if(!exec(off)||!mov(off-2)||bounded(imul,off+10,Math.min(b.length,off+64))<0)continue;
  let found=false;
  for(let o=Math.max(0,off-48);o<off-10;o++)if(mov(o)&&bounded(bound,o+10,Math.min(off,o+26))>=0){seeds.add(o+2);found=true;break;}
  if(found)continue;
  const io=bounded(inc,off-40,off);
  if(io<0||!mov(io-2))continue;
  for(let o=io-10;o>Math.max(0,off-64);o--)if(b[o]===0x49&&b[o+1]===0xb8){seeds.add(o+2);break;}
 }
 need(seeds.size>=3&&seeds.size<=12,'Unsupported Stream Deck executable version');
 const keys=[];
 for(const seed of seeds){
  const loc=[],start=Math.max(0,seed-4096),pat=Buffer.from([0x66,0x0f,0x6f]);
  for(let o=b.indexOf(pat,start);o>=0&&o+3<seed;o=b.indexOf(pat,o+1))if((b[o+3]&0xc7)===5)loc.push(o);
  if(loc.length<7)continue;
  const parts=loc.slice(-7,-5).map(o=>rip(o,8,4));if(parts.some(o=>o===null))continue;
  const indices=Buffer.concat(parts.map(o=>slice(b,o,16)));
  for(let o=seed;o<Math.min(b.length-7,seed+4096);o++){
   if(![0x48,0x4c].includes(b[o])||b[o+1]!==0x8d||(b[o+2]&0xc7)!==5)continue;
   const target=rip(o,7,3);if(target===null)continue;
   keys.push(derive(indices,slice(b,target,32),b.readBigUInt64LE(seed)));break;
  }
 }
 need(keys.length>=3,'Unsupported Stream Deck key layout');return keys;
}
// Only definite-length CBOR values needed by the manifest envelope are accepted.
function decodeMeta(b){
 let i=0;const take=n=>{const x=slice(b,i,n);i+=n;return x;};
 function item(depth=0){
  need(depth<16,'Invalid metadata nesting');const t=take(1)[0],major=t>>5;let n=t&31;
  if(n>=24&&n<=27){const q=take(1<<(n-24));n=0;for(const x of q)n=n*256+x;}
  else need(n<24,'Unsupported metadata type');
  need(Number.isSafeInteger(n),'Invalid metadata size');
  if(major===0)return n;if(major===1)return -1-n;if(major===2)return take(n);if(major===3)return take(n).toString('utf8');
  if(major===4){need(n<=b.length-i,'Invalid metadata array');return Array.from({length:n},()=>item(depth+1));}
  if(major===5){need(n<=(b.length-i)/2,'Invalid metadata map');const m=Object.create(null);for(let j=0;j<n;j++){const k=item(depth+1);need(typeof k==='string'&&!Object.hasOwn(m,k),'Invalid metadata key');m[k]=item(depth+1);}return m;}
  throw Error('Unsupported metadata type');
 }
 const value=item();need(i===b.length,'Invalid trailing metadata');return value;
}
function decodeProtected(raw,keys){
 need(raw.length>=32&&raw.length<=maxManifest&&raw.toString('ascii',0,6)==='ELGATO'&&raw.readUInt16LE(6)===1,'Unsupported protected container');
 const end=Number(raw.readBigUInt64LE(16)),seed=raw.readBigUInt64LE(24);
 need(raw.readBigUInt64LE(8)===BigInt(raw.length)&&end>=32&&end<=raw.length&&(end-32)%32===0,'Invalid protected container header');
 const table=unwrap(slice(raw,32,end-32),seed,32),entries=new Map();
 for(let i=0;i<table.length;i+=32){const type=table.toString('ascii',i,i+4),o=Number(table.readBigUInt64LE(i+4))+end,n=Number(table.readBigUInt64LE(i+12));if(!['META','DATA'].includes(type))continue;need(!entries.has(type),'Duplicate protected entry');slice(raw,o,n);entries.set(type,{o,n});}
 const metaEntry=entries.get('META'),data=entries.get('DATA');need(metaEntry&&data,'Missing protected entry');
 const m=decodeMeta(unwrap(slice(raw,metaEntry.o,metaEntry.n),seed,metaEntry.o));
 const {data_size:size,block_size:block,eph_pk:pub,salt,app_pk_hash:hash,IVs:ivs,tags}=m;
 const bytes=(x,n)=>Buffer.isBuffer(x)&&x.length===n;
 need(Number.isSafeInteger(size)&&size>0&&size===data.n&&Number.isSafeInteger(block)&&block>0&&block<=maxManifest&&bytes(pub,32)&&bytes(hash,32)&&Buffer.isBuffer(salt)&&Array.isArray(ivs)&&Array.isArray(tags),'Invalid protected metadata');
 const count=Math.ceil(size/block);need(ivs.length===count&&tags.length===count&&ivs.every(x=>bytes(x,12))&&tags.every(x=>bytes(x,16)),'Invalid protected block metadata');
 const matching=keys.find(k=>crypto.timingSafeEqual(crypto.createHash('sha256').update(k).digest(),hash));
 need(matching,'Stream Deck executable does not match protected manifest');
 const publicKey=crypto.createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b656e032100','hex'),pub]),type:'spki',format:'der'});
 for(const k of keys){
  if(k===matching)continue;
  try{
   const privateKey=crypto.createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b656e04220420','hex'),k]),type:'pkcs8',format:'der'});
   const shared=crypto.diffieHellman({privateKey,publicKey}),aes=crypto.hkdfSync('sha256',shared,salt,Buffer.alloc(0),32),out=[];
   for(let i=0;i<count;i++){
    const o=data.o+i*block,n=Math.min(block,size-i*block),d=crypto.createDecipheriv('aes-256-gcm',aes,ivs[i]);d.setAuthTag(tags[i]);out.push(d.update(unwrap(slice(raw,o,n),seed,o)),d.final());
   }
   return Buffer.concat(out);
  }catch{}
 }
 throw Error('Protected manifest authentication failed');
}
let cache;
function readProtectedManifest(raw,{binary}={}){
 // Use the user's installed executable, never download or execute it.
 const defaults=[process.env.ProgramW6432,process.env.ProgramFiles].filter(Boolean).map(p=>path.join(p,'Elgato','StreamDeck','StreamDeck.exe'));
 const exe=binary||defaults.find(p=>fs.existsSync(p));
 try{
  need(exe,'Install compatible Stream Deck software first');
  const st=fs.statSync(exe);need(st.isFile()&&st.size<=maxExe,'Invalid Stream Deck executable');
  const id=exe+'|'+st.size+'|'+st.mtimeMs;
  if(cache?.id!==id)cache={id,keys:candidates(fs.readFileSync(exe)),manifests:new Map()};
  const digest=crypto.createHash('sha256').update(raw).digest('hex');
  if(cache.manifests.has(digest))return cache.manifests.get(digest);
  const decoded=decodeProtected(raw,cache.keys).toString('utf8');
  if(raw.length<=1024*1024){if(cache.manifests.size>=8)cache.manifests.delete(cache.manifests.keys().next().value);cache.manifests.set(digest,decoded);}
  return decoded;
 }catch(e){throw Error('Elgato protected manifest: '+e.message);}
}
module.exports={readProtectedManifest};
