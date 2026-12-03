'use strict';
const {randomUUID}=require('node:crypto'),{cleanBoundaries}=require('./d200x-wire-ii.cjs');
// Wire fields, not an editor UI model. See pinned protocol references in II plan.
const modes={stats:0,clock:1,blank:2};
function wireFont(){return {Align:'bottom',Color:16777215,FontName:'Source Han Sans SC',ShowTitle:true,Size:10,Weight:80};}
function slot(i){return (i%5)+'_'+Math.floor(i/5);}
function check(items,mode,whole){
 if(!Object.hasOwn(modes,mode)||!Array.isArray(items)||items.length!==(whole?14:1))throw Error('Invalid D200X image bundle');
 const ids=new Set();
 for(const a of items){
  if(!Number.isInteger(a.index)||a.index<0||a.index>13||ids.has(a.index)||!Buffer.isBuffer(a.png)||!a.png.length||!['png','gif'].includes(a.format??'png')||(a.index===13&&a.format==='gif'))throw Error('Invalid D200X image slot');
  ids.add(a.index);
 }
}
async function pack(items,mode,whole,{Zip=require('jszip'),nonce=randomUUID}={}){
 check(items,mode,whole);
 // Validate all continuation boundaries before any HID write. Vary only ZIP
 // padding; the image payload and manifest references are never modified.
 const id=nonce().replace(/-/g,''),ordered=[...items].sort((a,b)=>a.index-b.index);
 for(let offset=0;offset<1024;offset++){
  const zip=new Zip(),manifest={};
  if(offset)zip.file('padding.bin',Buffer.alloc(offset,0x5a),{compression:'STORE'});
  zip.file('Images/','');
  for(const a of ordered){
   const wide=a.index===13,view={Font:wireFont(),Text:''};
   if(!wide||mode==='blank'){
    const name='Images/k'+a.index+'_'+id+'.'+(a.format??'png');
    zip.file(name,a.png,{compression:'STORE'});view.Icon=name;
   }
   manifest[slot(a.index)]={State:0,...(wide?{SmallViewMode:modes[mode]}:{}),ViewParam:[view]};
  }
  zip.file('manifest.json',JSON.stringify(manifest));
  const bytes=await zip.generateAsync({type:'nodebuffer',compression:'STORE'});
  if(cleanBoundaries(bytes))return bytes;
 }
 throw Error('D200X ZIP continuation boundaries could not be prepared; no transmission');
}
module.exports={buildPage:(items,mode='blank',options)=>pack(items,mode,true,options),buildKeyUpdate:(item,options)=>pack([item],'blank',false,options)};
