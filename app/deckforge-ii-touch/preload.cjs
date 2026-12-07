'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('touchBridge',{
 onFrame:fn=>ipcRenderer.on('touch:frame',(_e,v)=>fn(v)),
 onStatus:fn=>ipcRenderer.on('touch:status',(_e,v)=>fn(v)),
 onPin:fn=>ipcRenderer.on('touch:pin',(_e,v)=>fn(v)),
 onMaximized:fn=>ipcRenderer.on('touch:maximized',(_e,v)=>fn(v)),
 onVersion:fn=>ipcRenderer.on('touch:version',(_e,v)=>fn(v)),
 command:v=>ipcRenderer.send('touch:command',v)
});
