'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const Zip=require('jszip');
const {parseIconPack,parseIconFolder,readPacks,registerPack,removePack,exportIconImages,encodeStandardPack,validImageBytes}=require('./icon-pack-ii.cjs');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y5fAJkAAAAASUVORK5CYII=','base64');
const data='data:image/png;base64,'+png.toString('base64');
const icon={name:'Lamp',filename:'lamp.png',image:data,tags:['light']};
const sample={id:'test-pack',name:'Test',version:'1.2.3',author:'Tester',purpose:'general',icons:[icon]};
const makeZip=async entries=>{const zip=new Zip();for(const [name,value] of entries)zip.file(name,value,{createFolders:false});return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});};
const indexed=async(items,files,manifest={})=>makeZip([['pack.sdIconPack/manifest.json',JSON.stringify({Name:'Sample',Version:'2.0',...manifest})],['pack.sdIconPack/icons.json',JSON.stringify(items)],...files.map(([name,v])=>['pack.sdIconPack/icons/'+name,v])]);
const temp=async t=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ii-icons-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));return dir;};
// Change declared uncompressed sizes in both ZIP headers, leaving compressed
// payload unchanged. This is a bounded test of the actual-output guard.
function forgeLength(input,length){const out=Buffer.from(input);const central=out.indexOf(Buffer.from('504b0102','hex'));assert.ok(central>=0);out.writeUInt32LE(length,central+24);out.writeUInt32LE(length,22);return out;}
test('indexed metadata, raw ZIP, and stable content identity',async()=>{
  const input=await indexed([{path:'a.png',name:'Lamp',tags:['one','two']}],[['a.png',png]],{Author:'Tester'});
  const p=await parseIconPack(input);assert.equal(p.name,'Sample');assert.equal(p.version,'2.0');assert.equal(p.author,'Tester');assert.equal(p.packageProfile,'elgato-icon-index');assert.equal(p.icons[0].image,data);assert.deepEqual(p.icons[0].tags,['one','two']);assert.equal((await parseIconPack(input)).id,p.id);
  const raw=await parseIconPack(await makeZip([['room/on.png',png],['room/off.png',png]]),undefined,'Home');assert.equal(raw.name,'Home');assert.deepEqual(raw.icons.map(i=>i.filename),['room/on.png','room/off.png']);
});
test('all purpose values survive standard archive round-trip',async()=>{
  for(const purpose of ['fusion-original','fusion-basic','home-assistant','general','unknown']){
    const expected=purpose==='unknown'?'general':purpose;
    const result=await parseIconPack(await encodeStandardPack({...sample,purpose},{cover:async(bytes,name)=>{assert.equal(name,'lamp.png');assert.deepEqual(bytes,png);return png;}}));
    assert.equal(result.purpose,expected);assert.equal(result.name,sample.name);assert.deepEqual(result.icons,sample.icons);
  }
  await assert.rejects(encodeStandardPack(sample),/대표 이미지/);
});
test('accepts 10,000 icons and round-trip; rejects 10,001',async()=>{
  const icons=Array.from({length:10000},(_,i)=>({...icon,filename:`i${i}.png`}));
  const archive=await encodeStandardPack({...sample,icons},{fallback:png});
  const parsed=await parseIconPack(archive);assert.equal(parsed.icons.length,10000);assert.equal(parsed.icons[9999].filename,'i9999.png');
  await assert.rejects(encodeStandardPack({...sample,icons:[...icons,icon]},{fallback:png}),/개수/);
  const oversized=await indexed(Array.from({length:10001},()=>({path:'a.png'})),[['a.png',png]]);
  await assert.rejects(parseIconPack(oversized),/10000/);
});
test('60MB archive, 100MB declared expansion, 6MB image and 4MB metadata limits',async()=>{
  const MiB=1024**2;
  await assert.rejects(parseIconPack(Buffer.alloc(60*MiB+1)),/60MB/);
  const original=await makeZip([['a.png',png]]);await assert.rejects(parseIconPack(forgeLength(original,100*MiB+1)),/용량 제한/);
  const image=await makeZip([['a.png',Buffer.alloc(6*MiB+1)]]);await assert.rejects(parseIconPack(image),/용량 제한/);
  const meta=await makeZip([['manifest.json',Buffer.alloc(4*MiB+1,32)],['a.png',png]]);await assert.rejects(parseIconPack(meta),/용량 제한/);
});
test('actual inflated bytes exceed forged declarations before full collection',async()=>{
  const MiB=1024**2;
  const image=forgeLength(await makeZip([['a.png',Buffer.alloc(8*MiB,1)]]),16);
  await assert.rejects(parseIconPack(image),/압축 해제 용량 제한 초과/);
  const manifest=forgeLength(await makeZip([['manifest.json',Buffer.alloc(5*MiB,32)],['a.png',png]]),16);
  await assert.rejects(parseIconPack(manifest),/압축 해제 용량 제한 초과/);
});
test('rejects cumulative declared expansion above 100MB',async()=>{
  const MiB=1024**2,chunk=Buffer.alloc(6*MiB);png.copy(chunk);
  const zip=await makeZip(Array.from({length:18},(_,i)=>[`i${i}.png`,chunk]));
  // Accurate headers are refused before any inflation. Per-entry forged sizes
  // are separately tested above; JSZip also refuses a size mismatch at EOF.
  await assert.rejects(parseIconPack(zip),/압축 해제 용량 제한 초과/);
});
test('rejects archive traversal, missing files, corrupt signatures, invalid metadata',async()=>{
  await assert.rejects(parseIconPack(await makeZip([['../a.png',png]])),/경로/);
  await assert.rejects(parseIconPack(await indexed([{path:'../a.png'}],[['a.png',png]])),/경로/);
  await assert.rejects(parseIconPack(await indexed([{path:'missing.png'}],[['a.png',png]])),/없습니다/);
  await assert.rejects(parseIconPack(await makeZip([['a.png',Buffer.from('not an image')]])),/올바르지/);
  await assert.rejects(parseIconPack(await makeZip([['manifest.json','[]'],['a.png',png]])),/형식/);
});
test('SVG requires safe raster callback and rejects active/external content',async()=>{
  const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>');
  const zip=await makeZip([['a.svg',svg]]);
  await assert.rejects(parseIconPack(zip),/변환기/);
  const p=await parseIconPack(zip,async(bytes,mime,name)=>{assert.deepEqual(bytes,svg);assert.equal(mime,'image/svg+xml');assert.equal(name,'a.svg');return data;});
  assert.equal(p.icons[0].image,data);assert.match(p.icons[0].originalImage,/^data:image\/svg\+xml/);
  for(const content of ['<script/>','<image href="https://example.org/a"/>','<animate/>','<g onclick="alert(1)"/>','<style>@import "x";</style>']){
    const xml=Buffer.from('<svg>'+content+'</svg>');assert.equal(validImageBytes(xml,'image/svg+xml'),false);
    await assert.rejects(parseIconPack(await makeZip([['a.svg',xml]]),()=>data),/올바르지/);
  }
});
test('folder import preserves identity and blocks symbolic links',async t=>{
  const dir=await temp(t),folder=path.join(dir,'source');await fs.mkdir(folder);await fs.writeFile(path.join(folder,'a.png'),png);
  const first=await parseIconFolder(folder),second=await parseIconFolder(folder);assert.equal(first.id,second.id);assert.equal(first.name,'source');
  try{await fs.symlink(path.join(folder,'a.png'),path.join(folder,'link.png'),'file');}catch(e){if(['EPERM','EACCES','ENOSYS'].includes(e.code)){t.diagnostic('Symbolic link permission unavailable');return;}throw e;}
  await assert.rejects(parseIconFolder(folder),/심볼릭/);
});
test('storage schema compatibility, concurrent registration, 32-pack limit and protected deletion',async t=>{
  const dir=await temp(t),file=path.join(dir,'packs.json');assert.deepEqual(await readPacks(file),[]);
  const legacy={...sample,packageProfile:'elgato-icon-index',futureField:'preserved'};await fs.writeFile(file,JSON.stringify([legacy]));assert.deepEqual(await readPacks(file),[legacy]);
  await Promise.all(Array.from({length:31},(_,i)=>registerPack(file,{...sample,id:'p'+i})));assert.equal((await readPacks(file)).length,32);
  await assert.rejects(registerPack(file,{...sample,id:'overflow'}),/32개/);
  await registerPack(file,{...sample,id:'p0',name:'Updated'});assert.equal((await readPacks(file)).find(p=>p.id==='p0').name,'Updated');
  await Promise.all([removePack(file,'p0'),removePack(file,'p1')]);assert.equal((await readPacks(file)).length,30);assert.equal(await removePack(file,'p0'),false);
  await registerPack(file,{...sample,id:'bundled',source:'bundled'});await assert.rejects(removePack(file,'bundled'),/기본 아이콘팩/);await assert.rejects(removePack(file,'builtin-fluentui-filled'),/기본 아이콘팩/);assert.deepEqual((await readPacks(file)).find(p=>p.id===legacy.id),legacy);
  assert.deepEqual((await fs.readdir(dir)).sort(),['packs.json']);
});
test('ZIP/folder export preserves original bytes, restores names and prevents overwrite',async t=>{
  const dir=await temp(t),zip=path.join(dir,'export.zip'),folder=path.join(dir,'export');const p={...sample,icons:[{...icon,filename:'001.png',name:'Lamp On'}]};
  assert.equal((await exportIconImages(p,zip,'zip')).count,1);const z=await Zip.loadAsync(await fs.readFile(zip));assert.deepEqual(await z.file('Lamp On.png').async('nodebuffer'),png);
  await exportIconImages(p,folder,'folder');assert.deepEqual(await fs.readFile(path.join(folder,'Lamp On.png')),png);
  await assert.rejects(exportIconImages(p,zip,'zip'),{code:'EEXIST'});await assert.rejects(exportIconImages(p,folder,'folder'),{code:'EEXIST'});
  for(const filename of ['CON.png','../out.png','a/../../b.png','bad?.png'])await assert.rejects(exportIconImages({...sample,icons:[{...icon,filename}]},zip,'zip'),/안전하지/);
  await assert.rejects(exportIconImages({...sample,icons:[icon,{...icon,filename:'LAMP.PNG'}]},zip,'zip'),/중복/);
  await assert.rejects(exportIconImages({...sample,icons:[icon,{...icon,filename:'lamp.png/child.png'}]},zip,'zip'),/충돌/);
});
