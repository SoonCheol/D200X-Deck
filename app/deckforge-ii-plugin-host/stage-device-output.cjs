'use strict';
const fs=require('node:fs'),path=require('node:path');
const app=path.resolve(__dirname,'..'),out=path.join(app,'host-output-build');
fs.mkdirSync(path.join(out,'editor'),{recursive:true});fs.mkdirSync(path.join(out,'lib'),{recursive:true});
for(const name of ['device-host.cjs','page-ii.cjs'])fs.copyFileSync(path.join(app,'deckforge-ii-icon-lab',name),path.join(out,name));
fs.copyFileSync(path.join(app,'deckforge-editor','transport.cjs'),path.join(out,'editor','transport.cjs'));
for(const name of ['deck.js','page.js','protocol.js','constants.js','geometry.js','actions-meta.js','sysstats.js'])fs.copyFileSync(path.join(app,'lib',name),path.join(out,'lib',name));
const deps=JSON.parse(fs.readFileSync(path.join(app,'deckforge-ii-icon-lab','package.json'),'utf8')).dependencies;
fs.writeFileSync(path.join(out,'package.json'),JSON.stringify({private:true,dependencies:{jszip:deps.jszip,gifenc:deps.gifenc}},null,2));
