'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),JSZip=require('jszip'),{archive,encodeGif}=require('./archive.cjs');
function png(index){const b=Buffer.alloc(24);Buffer.from('89504e470d0a1a0a','hex').copy(b);b.writeUInt32BE(index===13?392:196,16);b.writeUInt32BE(196,20);return {index,format:'png',data:b.toString('base64')};}
test('GIF archive format, native text, full page and single key',async()=>{
 const g=encodeGif([new Uint8Array(196*196),new Uint8Array(196*196).fill(1)],100);
 assert.match(g.subarray(0,6).toString(),/^GIF8[79]a$/);assert.equal(g.readUInt16LE(6),196);assert.equal(g.at(-1),0x3b);
 const item={index:2,format:'gif',data:g.toString('base64')};
 const a=await archive([item],'key',0,'fresh','abc');const z=await JSZip.loadAsync(a.payload);const m=JSON.parse(await z.file('manifest.json').async('string'));assert.deepEqual(Object.keys(m),['2_0']);assert(m['2_0'].ViewParam[0].Icon.endsWith('.gif'));assert.deepEqual(await z.file(m['2_0'].ViewParam[0].Icon).async('nodebuffer'),g);
 const items=Array.from({length:14},(_,i)=>i===2?item:{...png(i),text:i===3?'native title':''});
 for(const level of [0,1,6]){const b=await archive(items,'page',level,'hash','abc');assert.equal(Object.keys(b.manifest).length,14);assert.equal(b.manifest['3_0'].ViewParam[0].Text,'native title');assert.equal(b.manifest['3_2'].SmallViewMode,2);}
 const fresh=await archive([item],'key',6,'fresh','def');assert.notEqual(fresh.manifest['2_0'].ViewParam[0].Icon,m['2_0'].ViewParam[0].Icon);
 const fixed=await archive([item],'key',6,'fixed','abc'),fixed2=await archive([item],'key',6,'fixed','def');assert.equal(fixed.manifest['2_0'].ViewParam[0].Icon,fixed2.manifest['2_0'].ViewParam[0].Icon);
 await assert.rejects(archive([png(13)],'key',6,'fresh','abc'));await assert.rejects(archive([png(1)],'page',6,'fresh','abc'));
});
