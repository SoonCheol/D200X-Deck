'use strict';
const fs=require('node:fs'),path=require('node:path'),{Script}=require('node:vm');
// Stage II-owned source only. No legacy action extraction or source rewriting.
module.exports=out=>{
 const editor=path.join(out,'editor');
 for(const [name,destination] of [
  ['windows-input.cjs',editor],['windows-args-ii.cjs',out],['windows-action-adapter-ii.cjs',out]
 ]){
  const source=path.join(__dirname,name),target=path.join(destination,name);
  new Script(fs.readFileSync(source,'utf8'),{filename:name});
  fs.copyFileSync(source,target);
 }
 const entry="'use strict';\nmodule.exports=require('../windows-action-adapter-ii.cjs').createWindowsActions;\n";
 new Script(entry,{filename:'lab-windows-actions.cjs'});
 fs.writeFileSync(path.join(editor,'lab-windows-actions.cjs'),entry);
 if(fs.existsSync(path.join(editor,'windows-args.cjs')))throw Error('Legacy argument module staged');
};
