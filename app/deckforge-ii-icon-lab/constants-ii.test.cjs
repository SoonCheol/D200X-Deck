'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const ii=require('./constants-ii.cjs');
test('II constants preserve the D200X device contract and distinguish protocol vs physical counts',()=>{
 const legacy=require('../lib/constants'),geometry=require('../lib/geometry');
 assert.deepEqual(ii,{COLUMNS:5,ROWS:3,KEY_SLOTS:15,KEY_COUNT:15,PHYSICAL_KEY_COUNT:14,WIDE_INDEX:13,WIDE_SLOT:'3_2',
  DEFAULT_FONT:{Align:'bottom',Color:0xffffff,FontName:'Source Han Sans SC',ShowTitle:true,Size:10,Weight:80}});
 for(const key of ['COLUMNS','ROWS','KEY_COUNT','WIDE_INDEX','WIDE_SLOT','DEFAULT_FONT'])assert.deepEqual(ii[key],legacy[key]);
 assert.equal(ii.PHYSICAL_KEY_COUNT,geometry.KEY_COUNT);
 assert.equal(ii.KEY_SLOTS,geometry.KEY_SLOTS);
 assert.equal(ii.WIDE_INDEX,geometry.WIDE_INDEX);
 assert.equal(ii.WIDE_INDEX,ii.PHYSICAL_KEY_COUNT-1);
});
if(process.env.DF_II_CONSTANTS_STAGE){
 const stage=path.resolve(process.env.DF_II_CONSTANTS_STAGE);
 const fromStage=createRequire(path.join(stage,'main.cjs'));
 test('staged constants have one identity; legacy geometry and action metadata are not distributed',()=>{
  const staged=fromStage('./constants-ii.cjs'),compat=fromStage('./lib/constants.js');
  assert.strictEqual(staged,compat);
  assert.deepEqual(staged,ii);
  assert.deepEqual(fs.readFileSync(path.join(stage,'constants-ii.cjs')),fs.readFileSync(require.resolve('./constants-ii.cjs')));
  for(const name of ['geometry.js','actions-meta.js'])assert.equal(fs.existsSync(path.join(stage,'lib',name)),false,name);
  const legacyPage=fromStage('./lib/page.js');
  for(const key of ['COLUMNS','ROWS','WIDE_INDEX','WIDE_SLOT','DEFAULT_FONT'])assert.strictEqual(legacyPage[key],staged[key]);
 });
 test('actual staged II page packs retain all physical slots, font and wide modes',async()=>{
  const JSZip=fromStage('jszip'),page=fromStage('./page-ii.cjs');
  const expected=['0_0','1_0','2_0','3_0','4_0','0_1','1_1','2_1','3_1','4_1','0_2','1_2','2_2','3_2'];
  const items=expected.map((_,index)=>({index,png:Buffer.from([index,10,20]),format:'png'}));
  for(const [mode,value] of [['stats',0],['clock',1],['blank',2]]){
   const zip=await JSZip.loadAsync(await page.buildPage(items,mode));
   const manifest=JSON.parse(await zip.file('manifest.json').async('string'));
   assert.deepEqual(Object.keys(manifest),expected);
   assert.equal(manifest['4_2'],undefined);
   for(let i=0;i<expected.length;i++){
    const entry=manifest[expected[i]],view=entry.ViewParam[0];
    assert.deepEqual(view.Font,ii.DEFAULT_FONT);
    assert.equal(entry.State,0);
    assert.equal(view.Text,'');
    assert.equal(entry.SmallViewMode,i===13?value:undefined);
    if(i===13&&mode!=='blank')assert.equal(view.Icon,undefined);
    else assert.deepEqual(await zip.file(view.Icon).async('nodebuffer'),items[i].png);
   }
  }
  for(const index of [0,7,12,13]){
   const item=items[index],zip=await JSZip.loadAsync(await page.buildKeyUpdate(item));
   const manifest=JSON.parse(await zip.file('manifest.json').async('string'));
   assert.deepEqual(Object.keys(manifest),[expected[index]]);
   const entry=manifest[expected[index]];
   assert.equal(entry.SmallViewMode,index===13?2:undefined);
   assert.deepEqual(await zip.file(entry.ViewParam[0].Icon).async('nodebuffer'),item.png);
  }
 });
}
