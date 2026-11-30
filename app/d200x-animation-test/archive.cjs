'use strict';
const JSZip=require('jszip'),{createHash}=require('node:crypto'),{GIFEncoder}=require('gifenc');
const {DEFAULT_FONT}=require('./lib/constants');
const PALETTE=[[8,12,20],[255,255,255],[75,220,190],[255,190,65]];
function slot(index){return index%5+'_'+Math.floor(index/5);}
function decode(item){
 if(!item||!Number.isInteger(item.index)||item.index<0||item.index>13||!['png','gif'].includes(item.format)||typeof item.data!=='string'||item.data.length>4*1024*1024)throw Error('invalid test image');
 const bytes=Buffer.from(item.data,'base64'),w=item.index===13?392:196;
 const ok=item.format==='png'?bytes.length>=24&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&bytes.readUInt32BE(16)===w&&bytes.readUInt32BE(20)===196:
 item.index<13&&bytes.length>=14&&/^GIF8[79]a$/.test(bytes.subarray(0,6).toString())&&bytes.readUInt16LE(6)===196&&bytes.readUInt16LE(8)===196&&bytes.at(-1)===0x3b;
 if(!ok)throw Error('invalid test image dimensions/format at '+item.index);
 return bytes;
}
async function archive(items,kind,level,naming,sequence){
 if(!Array.isArray(items)||!['page','key'].includes(kind)||![0,1,6].includes(level)||!['fresh','fixed','hash'].includes(naming)||!/^[a-z0-9_-]+$/i.test(sequence))throw Error('invalid archive options');
 if(kind==='page'&&items.length!==14||kind==='key'&&(items.length!==1||items[0]?.index===13))throw Error('incorrect slot count');
 const zip=new JSZip(),manifest={},seen=new Set();
 zip.file('Images/','');
 for(const item of items){
  const bytes=decode(item);if(seen.has(item.index))throw Error('duplicate slot');seen.add(item.index);
  const hash=createHash('sha1').update(bytes).digest('hex');
  const name='Images/'+(naming==='hash'?hash:naming==='fixed'?'key_'+item.index:'key_'+item.index+'_'+sequence)+'.'+item.format;
  if(!zip.file(name))zip.file(name,bytes);
  const text=typeof item.text==='string'?item.text.slice(0,256):'';
  manifest[slot(item.index)]={State:0,ViewParam:[{Font:{...DEFAULT_FONT,ShowTitle:!!text},Icon:name,Text:text}]};
  if(item.index===13)manifest[slot(item.index)].SmallViewMode=2;
 }
 zip.file('manifest.json',JSON.stringify(manifest));
 const payload=await zip.generateAsync({type:'nodebuffer',compression:level===0?'STORE':'DEFLATE',compressionOptions:{level}});
 return {payload,manifest};
}
function encodeGif(frames,delay){
 if(!Array.isArray(frames)||frames.length<2||frames.length>240||![50,100,200].includes(delay))throw Error('invalid GIF test frames');
 const gif=GIFEncoder();
 frames.forEach((frame,i)=>{
  const pixels=Buffer.from(frame);
  if(pixels.length!==196*196||pixels.some(v=>v>3))throw Error('invalid indexed GIF frame');
  gif.writeFrame(pixels,196,196,{...(i===0?{palette:PALETTE,repeat:0}:{}),delay,dispose:1});
 });
 gif.finish();return Buffer.from(gif.bytes());
}
module.exports={archive,encodeGif,PALETTE,slot};
