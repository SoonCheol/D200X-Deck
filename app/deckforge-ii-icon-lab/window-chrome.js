'use strict';
(() => {
 window.addEventListener('DOMContentLoaded',()=>{
  const bridge=window.deckBridge,bar=document.getElementById('ii-window-titlebar');
  if(!bridge||!bar)return;
  const pin=document.getElementById('ii-window-pin'),max=document.getElementById('ii-window-max');
  const apply=state=>{
   if(!state)return;
   pin.setAttribute('aria-pressed',String(state.alwaysOnTop===true));
   pin.title=state.alwaysOnTop?'항상 위 해제':'항상 위 설정';
   max.setAttribute('aria-pressed',String(state.maximized===true));
   max.title=state.maximized?'원래 크기로 복원':'최대화';max.setAttribute('aria-label',max.title);
   document.body.toggleAttribute('data-ii-maximized',state.maximized===true);
  };
  bridge.onEditorWindowState(apply);
  void bridge.editorWindowCommand('state').then(apply).catch(console.error);
  void bridge.appVersion().then(v=>{document.getElementById('ii-window-version').textContent=v+' Beta';}).catch(console.error);
  for(const [id,cmd] of [['ii-window-pin','pin'],['ii-window-min','minimize'],['ii-window-max','maximize'],['ii-window-close','close']]){
   document.getElementById(id).addEventListener('click',()=>void bridge.editorWindowCommand(cmd).then(apply).catch(console.error));
  }
 });
})();
