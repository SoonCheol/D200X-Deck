'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),{createHash,randomUUID}=require('node:crypto');
const {ElgatoNodeHost,inspectNodePackage}=require('./host.cjs');
const {createElgatoRegistry}=require('./registry.cjs');
const {installElgatoArchive}=require('./archive.cjs');
const folder=path.resolve(process.argv[2]),{WebSocketServer}=require(path.resolve(process.argv[3])),JSZip=require(path.resolve(process.argv[4]));
const meta=inspectNodePackage(folder),uuid=meta.manifest.UUID,device='deckforge-ii-virtual';
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'df-elgato-registry-')),userData=path.join(temp,'II');
const info={application:{font:'Arial',language:'en',platform:'windows',platformVersion:'10',version:'7.1.0'},devicePixelRatio:1,devices:[{id:device,name:'DeckForge II virtual test',size:{columns:5,rows:3},type:0}]};
const runtime=new ElgatoNodeHost({WebSocketServer,registrationInfo:info,settingsFile:path.join(userData,'elgato-test-settings.json')});
const host={plugins:new Map(),async start(root,options){const result=await runtime.start(root,options);this.plugins.set(result.uuid,runtime);return result;},async stop(id){if(this.plugins.has(id)){await runtime.stop();this.plugins.delete(id);}}};
function hashes(root){
 const out={};function walk(dir,relative){for(const name of fs.readdirSync(dir)){const p=path.join(dir,name),r=relative?relative+'/'+name:name;if(fs.statSync(p).isDirectory())walk(p,r);else out[r]=createHash('sha256').update(fs.readFileSync(p)).digest('hex');}}walk(root,'');return out;
}
async function archive(root,file){
 const zip=new JSZip();function walk(dir,rel){for(const name of fs.readdirSync(dir)){const p=path.join(dir,name),r=rel+'/'+name;if(fs.statSync(p).isDirectory())walk(p,r);else zip.file(r,fs.readFileSync(p));}}walk(root,path.basename(root));fs.writeFileSync(file,await zip.generateAsync({type:'nodebuffer'}));
}
async function main(){
 const {displayImage,inspectorImagePayload,ElgatoFrames}=require('./frames.cjs');
 const imageRoot=path.join(temp,'image-fixtures');fs.mkdirSync(imageRoot);
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><rect width="144" height="144" fill="red"/></svg>';
 const pngPath=path.join(imageRoot,'sample.svg'),outside=path.join(temp,'outside.svg');fs.writeFileSync(pngPath,svg);fs.writeFileSync(outside,svg);
 const oldAppData=process.env.APPDATA,cacheDir=path.join(temp,'Elgato','StreamDeck','Data','com.deckforge.test','images');fs.mkdirSync(cacheDir,{recursive:true});const cached=path.join(cacheDir,'cached.svg');fs.writeFileSync(cached,svg);
 const percent='data:image/svg+xml,'+encodeURIComponent(svg),canonical='data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64');
 assert.equal(displayImage(imageRoot,percent).data,canonical);
 assert.equal(displayImage(imageRoot,canonical).data,canonical);
 const visual=new ElgatoFrames(imageRoot,{States:[{Image:'sample.svg'}]});
 visual.apply('setImage',{image:percent});assert.equal(visual.snapshot().image,canonical);
 const payload={items:[{filePath:pngPath},{filePath:outside},{filePath:'https://example.com/a.svg'}],unrelated:pngPath};
 let adapted;try{process.env.APPDATA=temp;adapted=inspectorImagePayload(imageRoot,'com.deckforge.test',payload);assert.equal(inspectorImagePayload(imageRoot,'com.deckforge.test',{filePath:cached}).filePath,canonical);assert.equal(inspectorImagePayload(imageRoot,'com.deckforge.other',{filePath:cached}).filePath,cached);}finally{if(oldAppData===undefined)delete process.env.APPDATA;else process.env.APPDATA=oldAppData;}
 assert.equal(adapted.items[0].filePath,canonical);assert.equal(adapted.items[1].filePath,outside);assert.equal(adapted.items[2].filePath,payload.items[2].filePath);assert.equal(adapted.unrelated,pngPath);assert.equal(payload.items[0].filePath,pngPath);
 console.log('ELGATO_IMAGE_COMPAT_OK: percent SVG, frame, PI scoped paths and outside-root refusal');
 const original=hashes(folder),file=path.join(temp,uuid+'.streamDeckPlugin');await archive(folder,file);
 const registry=createElgatoRegistry({userData,host});
 assert.equal(registry.list().plugins.length,0);
 const install=f=>installElgatoArchive(f,temp,root=>registry.install(root),JSZip);
 const added=await install(file);assert.equal(added.uuid,uuid);assert.equal(added.trusted,false);
 const installed=path.join(registry.root,added.folder);assert.deepEqual(hashes(installed),original);
 assert.equal(registry.list().plugins[0].runtime,'node');assert.equal(registry.list().plugins[0].actions.length,meta.actions.size);
 await assert.rejects(registry.start(uuid),/trust required/);
 await assert.rejects(install(file),/already installed/);
 const bad=new JSZip(),badFile=path.join(temp,'bad.streamDeckPlugin');
 bad.file(path.basename(folder)+'/../manifest.json','{}');fs.writeFileSync(badFile,await bad.generateAsync({type:'nodebuffer'}));
 await assert.rejects(install(badFile),/archive path|root/i);
 await registry.setTrusted(uuid,true);await registry.start(uuid);
 const id=randomUUID();runtime.mount({actionUUID:meta.manifest.Actions[0].UUID,instanceId:id,device,coordinates:{column:0,row:0},settings:{incrementBy:2}});
 const backup=registry.backup(uuid);assert.equal(registry.backups().backups.length,1);
 await registry.remove(uuid);assert.equal(host.plugins.size,0);assert.equal(registry.list().plugins.length,0);assert.equal(registry.backups().backups.length,2);
 const restored=registry.restore(backup.id);assert.equal(restored.trusted,false);assert.deepEqual(hashes(installed),original);
 await assert.rejects(registry.start(uuid),/trust required/);
 assert.equal(registry.backups().backups.length,2);
 // Native Windows entries are installable without a Node declaration; importing never runs the executable.
 const nativeId='com.deckforge.test.native',nativeRoot=path.join(temp,nativeId+'.sdPlugin');
 fs.mkdirSync(nativeRoot);
 const nativeManifest={...meta.manifest,UUID:nativeId,CodePath:'plugin.exe',CodePathWin:'plugin.exe',Actions:meta.manifest.Actions.map((a,i)=>({...a,UUID:nativeId+'.action'+i}))};
 delete nativeManifest.Nodejs;
 fs.writeFileSync(path.join(nativeRoot,'manifest.json'),JSON.stringify(nativeManifest));
 fs.writeFileSync(path.join(nativeRoot,'plugin.exe'),Buffer.from('MZ test fixture'));
 const nativeFile=path.join(temp,nativeId+'.streamDeckPlugin');await archive(nativeRoot,nativeFile);
 const nativeAdded=await install(nativeFile);assert.equal(nativeAdded.trusted,false);
 assert.equal(registry.list().plugins.find(p=>p.uuid===nativeId).runtime,'native');
 assert.equal(host.plugins.has(nativeId),false);
 assert.deepEqual(hashes(path.join(registry.root,nativeAdded.folder)),hashes(nativeRoot));
 await assert.rejects(registry.start(nativeId),/trust required/);
 await registry.remove(nativeId);
 fs.writeFileSync(path.join(nativeRoot,'manifest.json'),'ELGATO protected fixture');
 await archive(nativeRoot,nativeFile);
 await assert.rejects(install(nativeFile),/Elgato protected manifest/);
 assert.deepEqual(hashes(folder),original);
 assert.equal(fs.existsSync(path.join(userData,'UlanziPlugins')),false);
 assert.equal(fs.existsSync(path.join(userData,'ulanzi-plugin-trust.json')),false);
 console.log('ELGATO_REGISTRY_OK: original bytes, official archive layout, duplicate/traversal refusal, explicit approval, stop/remove, backup/restore, separate storage');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await runtime.stop();fs.rmSync(temp,{recursive:true,force:true});});
