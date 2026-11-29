'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const invoke=(name,...args)=>ipcRenderer.invoke('ii:'+name,...args);
contextBridge.exposeInMainWorld('deckBridge',{
 fixtureGif:ipcRenderer.sendSync('ii:fixture'),
 chooseImportFile:()=>invoke('file'),readClipboardImage:()=>invoke('clipboard'),
 listIconPacks:()=>invoke('packs'),importIconPack:()=>invoke('import-pack'),importIconFolder:()=>invoke('import-folder'),
 removeIconPack:id=>invoke('remove-pack',id),exportIconImages:(id,mode)=>invoke('export-pack',id,mode),
 appVersion:async()=> '0.0.1',
 labOutput:payload=>invoke('output',payload),labLog:record=>invoke('log',record),labExport:()=>invoke('export-log')
});
