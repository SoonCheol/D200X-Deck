'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const sdk=path.resolve(__dirname,'../../../app/deckforge-ii-icon-lab/vendor/ulanzi');
const out=path.resolve(process.argv[2]||path.join(__dirname,'out'));
const dir=path.join(out,'com.deckforge.reference.probe.ulanziPlugin');
if(fs.existsSync(dir))throw Error('Output already exists; use a fresh staging directory');
fs.mkdirSync(dir,{recursive:true});
for(const name of ['manifest.json','app.js','system.js','dial-log.js'])fs.copyFileSync(path.join(__dirname,name),path.join(dir,name));
fs.cpSync(sdk,path.join(dir,'sdk'),{recursive:true});
fs.cpSync(path.join(__dirname,'inspector'),path.join(dir,'inspector'),{recursive:true});
fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({name:'deckforge-reference-probe',version:'0.1.4',private:true,type:'module',dependencies:{ws:'8.22.1'}},null,2));
fs.mkdirSync(path.join(dir,'assets'));
for(const [name,color] of [['even','#234d80'],['odd','#33794f']]){
 fs.writeFileSync(path.join(dir,'assets',name+'.svg'),'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 196 196"><rect width="196" height="196" rx="14" fill="'+color+'"/><circle cx="98" cy="76" r="35" fill="none" stroke="white" stroke-width="8"/></svg>');
}
require('./assets.cjs')(path.join(dir,'assets'));
const npm=process.platform==='win32'?'npm.cmd':'npm';
const run=spawnSync(npm,['install','--omit=dev','--ignore-scripts','--no-audit','--no-fund'],{cwd:dir,stdio:'inherit',shell:process.platform==='win32'});
if(run.error||run.status!==0)throw Error('Dependency installation failed');
console.log(dir);
