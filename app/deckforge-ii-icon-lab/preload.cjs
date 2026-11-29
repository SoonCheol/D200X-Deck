'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const invoke=(name,...args)=>ipcRenderer.invoke('ii:'+name,...args);
const listen=(event,fn)=>ipcRenderer.on('ii:usb-'+event,(_e,value)=>fn(value));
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
 deviceConnect:()=>invoke('device-connect'),deviceDisconnect:()=>invoke('device-disconnect'),deviceStatus:()=>invoke('device-status'),
 onStatus:fn=>listen('status',fn),onKey:fn=>listen('key',fn),onSynced:fn=>listen('synced',fn),onError:fn=>listen('error-message',fn),
 syncPage:(images,mode,live,token)=>invoke('device-sync',images,mode,live,token).catch(e=>console.error(e)),ready:()=>invoke('device-ready'),
 sleepDisplay:()=>invoke('device-sleep'),setBrightness:value=>invoke('device-brightness',value),adjustBrightness:(direction,count)=>invoke('device-adjust',direction,count),setDeviceBrightness:value=>invoke('device-brightness',value),adjustDeviceBrightness:(direction,count)=>invoke('device-adjust',direction,count),
 fusionArtworkInfo:()=>invoke('fusion-artwork-info'),fusionArtworkMode:mode=>invoke('fusion-artwork-mode',mode),fusionArtworkImport:()=>invoke('fusion-artwork-import'),onFusionArtworkChanged:fn=>ipcRenderer.on('ii:fusion-artwork-changed',()=>fn()),
 fusionInfo:()=>invoke('fusion-info'),fusionCheck:()=>invoke('fusion-check'),fusionEnable:()=>invoke('fusion-enable'),fusionInstall:()=>invoke('fusion-install'),fusionQuery:(q,offset,force)=>invoke('fusion-query',q,offset,force),fusionIcon:id=>invoke('fusion-icon',id),fusionTooltip:id=>invoke('fusion-tooltip',id),fusionRun:id=>invoke('fusion-run',id),fusionManager:()=>invoke('fusion-manager'),fusionCollect:icons=>invoke('fusion-collect',icons),fusionCancel:()=>invoke('fusion-cancel'),onFusionCollect:fn=>ipcRenderer.on('ii:fusion-collect-progress',(_e,v)=>fn(v)),
 githubInfo:()=>invoke('github-info'),githubCheck:()=>invoke('github-check'),githubSave:v=>invoke('github-save',v),githubCatalog:v=>invoke('github-catalog',v),githubPoll:v=>invoke('github-poll',v),githubOpen:v=>invoke('github-open',v),
 haImportLegacy:()=>invoke('ha-import-legacy'),haInfo:()=>invoke('ha-info'),haRefresh:()=>invoke('ha-refresh'),haSave:value=>invoke('ha-save',value),haEntities:()=>invoke('ha-entities'),haServices:()=>invoke('ha-services'),haRun:(type,settings)=>invoke('ha-run',type,settings),onHA:fn=>ipcRenderer.on('ii:ha-state',(_e,value)=>fn(value)),
 startupInfo:()=>invoke('startup-info'),startupSave:v=>invoke('startup-save',v),
 settingsAbout:()=>invoke('settings-about'),settingsOpenLocation:kind=>invoke('settings-open-location',kind),
 appVersion:async()=> '0.2.21',
 labPress:(slot,pressed)=>invoke('press',slot,pressed),labOutput:payload=>invoke('output',payload),labRun:(slot,type,settings)=>invoke('run',slot,type,settings),labLog:record=>invoke('log',record),labExport:()=>invoke('export-log')
});
