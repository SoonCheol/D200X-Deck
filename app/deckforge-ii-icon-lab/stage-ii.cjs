'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const seal=require('../deckforge-ii-seal/verify.cjs');
const root=path.resolve(__dirname,'../..');
const groups={
 'deckforge-ii-icon-lab':[
  'main.cjs','preload.cjs','action-lab.js','color-dialog.cjs','color-ui.js','credentials.cjs',
  'd200x-hid-ii.cjs','d200x-transport-ii.cjs','d200x-wire-ii.cjs','device-host.cjs','device-sync-ii.js',
  'fixture.cjs','fusion-artwork.cjs','fusion-basic-art.cjs','fusion-basic-menu.streamDeckIconPack',
  'fusion-core-ii.cjs','fusion-host.cjs','fusion-ui.js','github-host.cjs','github-ui.js','ha-host.cjs',
  'hotkeys-ii.cjs','icon-pack-ii.cjs','lab.css','library-window.js','marquee-gif.cjs','page-ii.cjs',
  'plugin-package.cjs','press-engine.js','profile-pages-ii.cjs','profile-workspace-ii.cjs','profile-core-ii.js','composite-core-ii.js','sdk-state.cjs',
  'settings-ui.js','update-check.cjs','view.js','windows-dispatch.cjs','windows-file-open.cjs','windows-folder.cjs',
  'windows-input.cjs','windows-program.cjs','windows-registered-app.cjs','windows-resources.cjs',
  'fusion-bundled/DeckForgeIIBridge/DeckForgeIIBridge.py','fusion-bundled/DeckForgeIIBridge/DeckForgeIIBridge.manifest',
  'vendor/ulanzi/LICENSE','vendor/ulanzi/package.json','vendor/ulanzi/libs/constants.js','vendor/ulanzi/libs/ulanziApi.js','vendor/ulanzi/libs/utils.js'
 ],
 'deckforge-ii-plugin-host':['device-output.cjs','device-raster.cjs','device-raster.html','external-runtime.cjs','host.cjs','inspector-preload.cjs','inspector-window.cjs','inspector.cjs','page-router.cjs','registry.cjs','settings.cjs','system-bridge.cjs','visuals.cjs','window-services.cjs'],
 'deckforge-ii-elgato-host':['archive.cjs','fleet.cjs','frames.cjs','host.cjs','inspector-window.cjs','mixed-routing.cjs','node-runtime.cjs','node-runtime.json','registry.cjs']
};
const outputFiles=['device-host.cjs','d200x-hid-ii.cjs','d200x-transport-ii.cjs','d200x-wire-ii.cjs','page-ii.cjs'];
function copyTracked(relative,target){
 const source=path.join(root,relative);
 const record=execFileSync('git',['ls-files','--stage','--',relative],{cwd:root,encoding:'utf8'}).trim();
 const m=/^(100644|100755) ([a-f0-9]{40}) 0\t(.+)$/.exec(record);
 if(!m||m[3]!==relative)throw Error('Not tracked: '+relative);
 const st=fs.lstatSync(source);
 if(!st.isFile()||st.isSymbolicLink()||!fs.realpathSync(source).startsWith(root+path.sep))throw Error('Not local source: '+relative);
 const bytes=fs.readFileSync(source),blocked=new Set(fs.readFileSync(path.join(root,'app','deckforge-ii-seal','legacy-blobs.txt'),'utf8').split(/\r?\n/));
 const errors=seal.check({path:relative,sha:m[2],mode:m[1],bytes},blocked);
 if(errors.length)throw Error(errors.join('\n'));
 fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes,{flag:'wx'});
 if(!fs.readFileSync(target).equals(bytes))throw Error('Staging byte mismatch');
}
function stage(kind){
 seal.verify();
 const app=path.join(root,'app'),source=path.join(app,'deckforge-ii-icon-lab');
 const target=path.join(app,kind==='output'?'host-output-build':'deckforge-ii-lab-build');
 if(!['output','runtime'].includes(kind))throw Error('Unknown stage');
 if(fs.existsSync(target))throw Error('Stage directory already exists; use a clean workspace');
 fs.mkdirSync(target);
 try{
  const pkg=JSON.parse(fs.readFileSync(path.join(source,'package.json'),'utf8'));
  if(kind==='output'){
   for(const n of outputFiles)copyTracked('app/deckforge-ii-icon-lab/'+n,path.join(target,n));
   fs.writeFileSync(path.join(target,'package.json'),JSON.stringify({name:'deckforge-ii-output-test',private:true,dependencies:{jszip:pkg.dependencies.jszip,gifenc:pkg.dependencies.gifenc}},null,2));
  }else{
   for(const [folder,names] of Object.entries(groups))for(const name of names)copyTracked('app/'+folder+'/'+name,path.join(target,folder,name));
   copyTracked('LICENSE',path.join(target,'LICENSE'));
   fs.writeFileSync(path.join(target,'package.json'),JSON.stringify({...pkg,main:'deckforge-ii-icon-lab/main.cjs'},null,2));
  }
  console.log('II_STAGE_OK: '+kind+' (reviewed II source files only)');
  return target;
 }catch(e){fs.rmSync(target,{recursive:true,force:true});throw e;}
}
if(require.main===module)stage(process.argv[2]||'runtime');
module.exports={stage,groups,outputFiles};
