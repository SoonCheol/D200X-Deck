'use strict';
const JSZip=require('jszip'),{randomUUID}=require('node:crypto');
const {DEFAULT_FONT,COLUMNS,WIDE_INDEX,WIDE_SLOT}=require('./constants-ii.cjs');
const MODES={stats:0,clock:1,blank:2};
async function pack(items,mode){
 const zip=new JSZip(),manifest={},nonce=randomUUID().replace(/-/g,'');zip.file('Images/','');
 for(const item of items){
  const i=item.index,wide=i===WIDE_INDEX,view={Font:DEFAULT_FONT,Text:''};
  if(!wide||mode==='blank'){const name='Images/k'+i+'_'+nonce+'.'+(item.format==='gif'?'gif':'png');zip.file(name,item.png);view.Icon=name;}
  manifest[wide?WIDE_SLOT:i%COLUMNS+'_'+Math.floor(i/COLUMNS)]={State:0,...(wide?{SmallViewMode:MODES[mode]}:{}),ViewParam:[view]};
 }
 zip.file('manifest.json',JSON.stringify(manifest));return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:6}});
}
module.exports={buildPage:(items,mode='blank')=>pack(items,mode),buildKeyUpdate:item=>pack([item],'blank')};
