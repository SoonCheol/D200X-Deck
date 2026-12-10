'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const channel=process.argv.find(v=>v.startsWith('--pop-test-channel='))?.slice('--pop-test-channel='.length);
if(channel==='ii:pop-test'||channel==='ii:pop-test-ci'){
 contextBridge.exposeInMainWorld('popLab',Object.freeze({
  choose:index=>ipcRenderer.invoke(channel+':choose',index),
  close:()=>ipcRenderer.invoke(channel+':close'),
  onInput:fn=>{ipcRenderer.on(channel+':input',(_e,value)=>fn(value));}
 }));
}
