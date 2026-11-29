'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const invoke=(name,...args)=>ipcRenderer.invoke('ii:'+name,...args);
contextBridge.exposeInMainWorld('deckBridge',{
 fixtureGif:ipcRenderer.sendSync('ii:fixture'),labSelfTest:ipcRenderer.sendSync('ii:self-test'),
 chooseImportFile:()=>invoke('file'),readClipboardImage:()=>invoke('clipboard'),
 listIconPacks:()=>invoke('packs'),importIconPack:()=>invoke('import-pack'),importIconFolder:()=>invoke('import-folder'),
 removeIconPack:id=>invoke('remove-pack',id),exportIconImages:(id,mode)=>invoke('export-pack',id,mode),
 choosePath:kind=>invoke('choose-path',kind),
 inspectAppFile:filePath=>invoke('action','inspect-app-file',filePath),
 audioFileUrl:filePath=>invoke('action','audio-file-url',{filePath}),
 sendHotkey:keys=>invoke('action','send-hotkey',{keys}),
 openWebsite:(url,mode,browserPath)=>invoke('action','open-website',{url,mode,browserPath}),
 openLocalPath:(filePath,target,args,alwaysNewWindow,foreground)=>invoke('action','open-local-path',{filePath,target,args,alwaysNewWindow,foreground}),
 openApplication:(filePath,target,args,foreground,preventDuplicate)=>invoke('action','open-application',{filePath,target,args,foreground,preventDuplicate}),
 closeLocalApp:(filePath,force,trace)=>invoke('action','close-local-app',{filePath,force,trace}),
 openTerminal:(admin,foreground,preventDuplicate)=>invoke('action','open-terminal',{admin,foreground,preventDuplicate}),
 mediaControl:operation=>invoke('action','media-control',{operation}),
 pasteText:(text,enter)=>invoke('action','paste-text',{text,enter}),
 typeText:(text,enter)=>invoke('action','type-text',{text,enter}),
 adjustWindows:(target,direction,count)=>invoke('action','adjust-windows',{target,direction,count}),
 scrollWindows:(axis,direction,count)=>invoke('action','scroll-windows',{axis,direction,count}),
 switchWindows:(target,direction,count)=>invoke('action','switch-windows',{target,direction,count}),
 editHistory:(operation,count)=>invoke('action','edit-history',{operation,count}),
 systemShortcut:(target,operation)=>invoke('action','system-shortcut',{target,operation}),
 appVersion:async()=> '0.2.4',
 labPress:(slot,pressed)=>invoke('press',slot,pressed),labOutput:payload=>invoke('output',payload),labRun:(slot,type,settings)=>invoke('run',slot,type,settings),labLog:record=>invoke('log',record),labExport:()=>invoke('export-log')
});
