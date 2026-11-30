'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const invoke=(name,...args)=>ipcRenderer.invoke('test:'+name,...args);
contextBridge.exposeInMainWorld('lab',{
 keepalive:value=>invoke('keepalive',value),connect:()=>invoke('connect'),disconnect:()=>invoke('disconnect'),send:req=>invoke('send',req),gif:(frames,delay)=>invoke('gif',frames,delay),
 note:(slot,value)=>invoke('note',slot,value),mark:(event,data)=>invoke('mark',event,data),save:()=>invoke('save'),
 onKeepalive:fn=>{ipcRenderer.on('test:keepalive',(_,data)=>fn(data));},onStatus:fn=>{ipcRenderer.on('test:status',(_,data)=>fn(data));},onKey:fn=>{ipcRenderer.on('test:key',(_,index)=>fn(index));}
});
