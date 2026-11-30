'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {UlanziHost}=require('./host.cjs'),{VisualStore}=require('./visuals.cjs');
const {parseState}=require('../deckforge-ii-icon-lab/sdk-state.cjs');
const root=path.resolve(process.argv[2]),{WebSocketServer}=require(path.join(root,'node_modules','ws'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const bytes=(f)=>Buffer.from(f.image.split(',')[1],'base64');
async function main(){
 const host=new UlanziHost({WebSocketServer}),store=new VisualStore({host,parseState}),frames=[],errors=[];
 store.on('frame',f=>frames.push(f));store.on('diagnostic',e=>errors.push(e));
 try{
  const {uuid}=await host.start(root,{trusted:true});
  const ctx=(kind,key)=>({uuid:uuid+'.'+kind,key,actionid:kind+'-1'});
  const next=async(c,pred)=>{const end=Date.now()+5000;while(Date.now()<end){const i=frames.findIndex(f=>f.context.actionid===c.actionid&&pred(f));if(i>=0)return frames.splice(i,1)[0];await sleep(10);}throw Error('Expected frame missing '+c.uuid);};
  const counter=ctx('counter','0_0');host.mount(uuid,counter);await next(counter,f=>f.title==='0'&&f.state===0);
  host.input(uuid,counter,'run');const odd=await next(counter,f=>f.title==='1'&&f.state===1);assert.equal(odd.format,'svg+xml');
  const title=ctx('titlecounter','1_0');host.mount(uuid,title);await next(title,f=>f.title==='0');host.input(uuid,title,'run');await next(title,f=>f.title==='1');
  const contexts=[['path','png','odd.png'],['base64','png','odd.png'],['gifpath','gif','motion.gif'],['gifbase64','gif','motion.gif'],['marquee','gif','marquee.gif']];
  for(const [kind,format,file] of contexts){
   const c=ctx(kind,kind+'_0');host.mount(uuid,c);await next(c,f=>f.image!==null);
   host.input(uuid,c,'run');const expected=fs.readFileSync(path.join(root,'assets',file));
   const f=await next(c,f=>f.format===format&&bytes(f).equals(expected));
   assert.deepEqual(bytes(f),expected);
   if(format==='gif'){host.input(uuid,c,'run');await next(c,f=>f.format==='svg+xml');}
  }
  const dial=ctx('dial','3_3');host.mount(uuid,dial);await next(dial,f=>f.layout==='$UA1'&&f.feedback.title?.text==='READY');
  host.input(uuid,dial,'dialdown');const down=await next(dial,f=>f.feedback.title?.text==='DOWN 0');assert(down.feedback.icon.image.startsWith('data:image/png;'));
  host.input(uuid,dial,'dialup');await next(dial,f=>f.feedback.title?.text==='UP 0');
  // Modern documented image commands on a registered context; separate contract test.
  const message=(cmd,param)=>store.receive({plugin:uuid,message:{cmd,param:{...title,...param}}});
  message('setImage',{isDefault:true,icons:[{state:0,source:'path',path:'assets/odd.png'}]});
  assert.equal(store.get(title).format,'png');
  message('setImage',{isDefault:false,icons:{source:'path',path:'assets/even.png'}});assert.deepEqual(bytes(store.get(title)),fs.readFileSync(path.join(root,'assets','even.png')));
  message('setImage',{clear:true});assert.equal(store.get(title).format,'svg+xml');
  message('setImage',{icons:{path:'../manifest.json'}});assert.equal(store.get(title).format,'svg+xml');assert.equal(errors.length,1);
  host.active(uuid,title,false);frames.length=0;message('setTitle',{text:'Hidden'});assert.equal(frames.length,0);
  host.active(uuid,title,true);await next(title,f=>f.title==='Hidden');host.clear(uuid,title);assert.equal(store.get(title),null);
  await host.close();assert.equal(store.items.size,0);
  console.log('ULANZI_VISUAL_PHASE4_OK: original legacy states, title, PNG/GIF path and data, byte-identical marquee, encoder feedback, documented setImage, active/clear isolation');
 }finally{await host.close();store.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
