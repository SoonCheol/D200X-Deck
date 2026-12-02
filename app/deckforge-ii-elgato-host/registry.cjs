'use strict';
const {PluginRegistry}=require('../deckforge-ii-plugin-host/registry.cjs');
const {inspectNodePackage}=require('./host.cjs');
// Use the same verified file-copy/backup machinery with distinct paths and trust.
function inspect(folder){
 const p=inspectNodePackage(folder);
 return {...p,uuid:p.manifest.UUID,supported:true,runtime:'node'};
}
function createElgatoRegistry({userData,host}){
 return new PluginRegistry({userData,host,format:'elgato',inspect});
}
module.exports={createElgatoRegistry};
