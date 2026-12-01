'use strict';
// Isolated preload; no bridge API or changes to the original plugin files.
const {ipcRenderer}=require('electron');
const explicit=/^(?:save|save and close|save & close|저장|저장 후 닫기|저장 및 닫기)$/i;
window.addEventListener('click',event=>{
 if(!event.isTrusted)return;
 const button=event.composedPath().find(node=>node?.matches?.('button,input[type=submit],input[type=button],[role=button]'));
 if(!button||button.disabled||button.getAttribute('aria-disabled')==='true')return;
 const name=String(button.getAttribute('aria-label')||button.value||button.textContent||'').replace(/\s+/g,' ').trim();
 if(explicit.test(name))ipcRenderer.sendSync('ii:inspector-explicit-save');
},true);
