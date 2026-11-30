'use strict';
const fs=require('node:fs'),path=require('node:path');
const out=path.join(__dirname,'../d200x-animation-test-build');
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(path.join(out,'lib'),{recursive:true});
for(const file of ['package.json','main.cjs','preload.cjs','archive.cjs','index.html','ui.js','style.css','README.md','archive.test.cjs'])fs.copyFileSync(path.join(__dirname,file),path.join(out,file));
for(const file of ['deck.js','protocol.js','constants.js','geometry.js','actions-meta.js','sysstats.js'])fs.copyFileSync(path.join(__dirname,'../lib',file),path.join(out,'lib',file));
fs.copyFileSync(path.join(__dirname,'../../LICENSE'),path.join(out,'LICENSE'));
console.log('Prepared isolated animation test');
