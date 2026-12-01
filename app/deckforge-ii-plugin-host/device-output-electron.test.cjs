'use strict';
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {UlanziHost}=require('./host.cjs'),{VisualStore}=require('./visuals.cjs'),{createDeviceOutput,gifInfo}=require('./device-output.cjs'),{createRasterWindow}=require('./device-raster.cjs');
const root=path.resolve(process.argv.at(-1)),{WebSocketServer}=require(path.join(root,'node_modules','ws'));
const src=path.resolve(__dirname,'../deckforge-ii-icon-lab'),staged=path.resolve(__dirname,'../host-output-build');
const {createDeviceHost,TestDeck}=require(path.join(staged,'device-host.cjs'));
const JSZip=require(path.join(staged,'node_modules','jszip')),encoder=require(path.join(staged,'node_modules','gifenc'));
const {parseState}=require(path.join(src,'sdk-state.cjs'));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'df-ii-output-'));app.setPath('userData',temp);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){const end=Date.now()+20000;while(Date.now()<end){const v=await fn();if(v)return v;await sleep(20);}throw Error('Output condition timeout');}
async function main(){
 const host=new UlanziHost({WebSocketServer}),store=new VisualStore({host,parseState}),raster=createRasterWindow(BrowserWindow),output=createDeviceOutput({...raster,encoder});
 const device=createDeviceHost({send:()=>{},log:()=>{}}),deck=new TestDeck();
 try{
  const {uuid}=await host.start(root,{trusted:true}),ctx=(kind,id)=>({uuid:uuid+'.'+kind,key:id+'_0',actionid:kind}),motion=ctx('gifpath','0'),marquee=ctx('marquee','1'),counter=ctx('counter','2');
  host.mount(uuid,motion);host.mount(uuid,marquee);host.mount(uuid,counter);
  host.input(uuid,motion,'run');host.input(uuid,marquee,'run');
  const f=await until(()=>{const v=store.get(motion);return v?.format==='gif'&&v;}),m=await until(()=>{const v=store.get(marquee);return v?.format==='gif'&&v;});
  const a=await output.prepare(f,0),b=await output.prepare(m,1);
  for(const [item,source] of [[a,'motion.gif'],[b,'marquee.gif']]){
   const original=gifInfo(fs.readFileSync(path.join(root,'assets',source))),converted=gifInfo(Buffer.from(item.png,'base64'));
   assert.equal(converted.width,196);assert.equal(converted.height,196);assert.deepEqual(converted.delays,original.delays);assert.equal(converted.repeat,original.repeat);
  }
  assert.equal(await output.prepare(f,0),a);
  const native={...f,image:'data:image/gif;base64,'+a.png,showTitle:false};
  assert.equal((await output.prepare(native,3)).png,a.png);
  const c=await until(()=>{const v=store.get(counter);return v?.title==='0'&&v;}),staticKey=await output.prepare(c,2);assert.equal(staticKey.format,'png');
  const blank=await raster.renderStatic({image:null,title:'',width:196,height:196}),wide=await raster.renderStatic({image:null,title:'',width:392,height:196});
  const images=Array.from({length:14},(_,index)=>({index,png:index===13?wide:blank,format:'png'}));images[0]=a;images[1]=b;images[2]=staticKey;
  await device.attach(deck);device.sync(images,'blank',false,'external-output-page');await until(()=>deck.pages.length===1);
  const zip=await JSZip.loadAsync(deck.pages[0]),manifest=JSON.parse(await zip.file('manifest.json').async('string'));
  assert.equal(Object.keys(manifest).length,14);assert.deepEqual(await zip.file(manifest['0_0'].ViewParam[0].Icon).async('nodebuffer'),Buffer.from(a.png,'base64'));
  assert.deepEqual(await zip.file(manifest['1_0'].ViewParam[0].Icon).async('nodebuffer'),Buffer.from(b.png,'base64'));
  device.sync(images,'blank',false,'external-output-page');await sleep(400);assert.equal(deck.keys.length,0);assert.equal(deck.pages.length,1);
  host.input(uuid,counter,'run');const c2=await until(()=>{const v=store.get(counter);return v?.title==='1'&&v;});const updated=images.slice();updated[2]=await output.prepare(c2,2);
  device.sync(updated,'blank',false,'external-output-page');await until(()=>deck.keys.length===1);
  const keyZip=await JSZip.loadAsync(deck.keys[0]),km=JSON.parse(await keyZip.file('manifest.json').async('string'));assert.deepEqual(Object.keys(km),['2_0']);assert.equal(deck.pages.length,1);
  device.sync(updated,'blank',false,'external-output-next');await until(()=>deck.pages.length===2);
  console.log('ULANZI_DEVICE_OUTPUT_OK: original 96px GIF and marquee -> 196px, all frame delays/repetitions, native GIF pass-through, original SDK state PNG, existing II PAGE/KEY transport, no duplicate transfer');
 }finally{device.detach();output.clear();raster.close();store.close();await host.close();}
}
app.whenReady().then(main).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1);});
