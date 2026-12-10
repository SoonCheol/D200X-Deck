'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('popLab',Object.freeze({
 choose:index=>ipcRenderer.invoke('pop-lab:choose',index),
 close:()=>ipcRenderer.invoke('pop-lab:close')
}));
