'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('touchBridge',{
 onFrame:fn=>ipcRenderer.on('ii-touch:frame',(_event,value)=>fn(value)),
 command:value=>ipcRenderer.send('ii-touch:command',value)
});
