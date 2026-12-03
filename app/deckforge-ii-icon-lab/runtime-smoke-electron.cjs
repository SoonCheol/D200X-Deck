'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {app}=require('electron');
const root=path.resolve(process.argv.at(-1)),lab=path.join(root,'deckforge-ii-icon-lab');
const requireFrom=require('node:module').createRequire(path.join(root,'package.json'));
async function main(){
 assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');
 const hid=requireFrom('node-hid');assert.equal(typeof hid.devicesAsync,'function');assert.equal(typeof hid.HIDAsync.open,'function');
 const {createDeviceHost}=require(path.join(lab,'device-host.cjs'));assert.equal(typeof createDeviceHost,'function');
 const {createWindowsActions}=require(path.join(lab,'windows-dispatch.cjs'));assert.equal(typeof createWindowsActions,'function');
 const {createFusion}=require(path.join(lab,'fusion-host.cjs'));assert.equal(typeof createFusion,'function');
 const {createExternalRuntime}=require(path.join(root,'deckforge-ii-plugin-host','external-runtime.cjs'));assert.equal(typeof createExternalRuntime,'function');
 const {ElgatoFleet}=require(path.join(root,'deckforge-ii-elgato-host','fleet.cjs'));assert.equal(typeof ElgatoFleet,'function');
 const {createBundledNodeResolver}=require(path.join(root,'deckforge-ii-elgato-host','node-runtime.cjs'));
 const resolver=createBundledNodeResolver(path.join(lab,'elgato-node'));for(const major of [20,24])assert.equal(resolver(major).nodeMajor,major);
 for(const name of ['ii-input-helper.exe','ii-program-helper.exe','ii-folder-helper.exe','ii-registered-helper.exe'])assert.ok(fs.statSync(path.join(lab,name)).size>0);
 console.log('II_RUNTIME_SMOKE_OK: actual Electron, native HID module load (no device open), host imports, two official Node runtimes, four Windows helpers');
}
app.whenReady().then(main).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1);});
