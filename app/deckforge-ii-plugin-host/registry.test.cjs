'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {UlanziHost}=require('./host.cjs'),{PluginRegistry,actionMatches}=require('./registry.cjs');
const source=path.resolve(process.argv[2]),{WebSocketServer}=require(path.join(source,'node_modules','ws'));
function hashes(root){
 const out={};function visit(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isDirectory())visit(f);else out[path.relative(root,f)]=createHash('sha256').update(fs.readFileSync(f)).digest('hex');}}visit(root);return out;
}
async function main(){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'df-ii-registry-')),userData=path.join(temp,'II');
 const host=new UlanziHost({WebSocketServer});
 try{
  const registry=new PluginRegistry({userData,host}),before=hashes(source);
  const original=host.inspect(source),uuid=original.uuid;
  assert.equal(registry.list().plugins.length,0);
  const installed=registry.install(source),target=path.join(registry.root,installed.folder);
  assert.equal(installed.uuid,uuid);assert.deepEqual(hashes(target),before);assert.deepEqual(hashes(source),before);
  assert.equal(host.plugins.size,0);
  assert.throws(()=>registry.install(source),/already installed/);
  assert.equal(registry.list().plugins[0].actions.length,25);
  assert.equal(registry.list({controller:'Keypad'}).plugins[0].actions.length,24);
  const encoder=registry.list({controller:'Encoder'}).plugins[0];assert.equal(encoder.actions.length,1);assert.equal(encoder.actions[0].controllers[0],'Encoder');
  assert.equal(registry.list().plugins[0].softwareMinVersion,'3.0.11');
  assert.equal(registry.list().plugins[0].trusted,false);
  await assert.rejects(registry.start(uuid),/trust required/);
  await registry.setTrusted(uuid,true);
  const reopened=new PluginRegistry({userData,host});assert.equal(reopened.list().plugins[0].trusted,true);
  const launch=await reopened.start(uuid);assert.equal(launch.uuid,uuid);assert.equal(reopened.list().plugins[0].running,true);
  const c={uuid:original.manifest.Actions[1].UUID,key:'0_0',actionid:'installed-test'};
  const visual=new Promise((ok,fail)=>{const timer=setTimeout(()=>fail(Error('Installed plugin no title')),5000);function receive(v){if(v.message.cmd==='setTitle'&&v.message.param?.actionid===c.actionid){clearTimeout(timer);host.off('visual',receive);ok(v.message.param.text);}}host.on('visual',receive);});
  host.mount(uuid,c);assert.equal(await visual,'0');
  await reopened.setTrusted(uuid,false);assert.equal(host.plugins.size,0);await assert.rejects(reopened.start(uuid),/trust required/);
  await reopened.setTrusted(uuid,true);await reopened.start(uuid);
  const removed=await reopened.remove(uuid);assert.equal(host.plugins.size,0);assert.equal(fs.existsSync(target),false);assert.equal(reopened.list().plugins.length,0);
  assert.deepEqual(hashes(removed.backup),before);assert.deepEqual(hashes(source),before);
  reopened.install(source);assert.equal(reopened.list().plugins[0].trusted,false);
  // Manifest filter tests use separate data, not modified Reference Probe.
  for(const [devices,expected] of [[[],true],[['D200X'],true],[['D200'],false],[['~Dial'],true],[['~D200X'],false],[['D200','~Dial'],false],[['D200X','~D200X'],false]]){
   assert.equal(actionMatches({Devices:devices},{device:'D200X',controller:'Keypad'}),expected);
  }
  assert.equal(actionMatches({Controllers:['Encoder']},{controller:'Keypad'}),false);
  assert.equal(actionMatches({Controllers:['Keypad','Encoder']},{controller:'Encoder'}),true);
  const bad=path.join(temp,'bad.ulanziPlugin');fs.mkdirSync(bad);fs.writeFileSync(path.join(bad,'manifest.json'),'{bad');
  assert.throws(()=>reopened.install(bad));assert.equal(reopened.list().plugins.length,1);
  console.log('ULANZI_REGISTRY_PHASE2_OK: byte-identical import, original untouched, duplicate rejection, device/controller filters, persistent trust, actual installed launch, revoke, removal backup, reinstall');
 }finally{await host.close();fs.rmSync(temp,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
