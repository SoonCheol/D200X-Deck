'use strict';
// Presentation only: observe the existing committed editor and forward key events.
(()=>{
 const bridge=window.deckBridge,grid=document.getElementById('key-grid');
 if(!bridge||!grid)return;
 let active=false,timer=null,token='',serial=0,identity='',last=[],meta='',held=new Map();
 const physicalPressed=window.D200XPhysicalKeyPressed;
 window.D200XPhysicalKeyPressed=index=>Boolean(physicalPressed?.(index)||held.has(index));
 const committed=()=>JSON.stringify([state.profileId,state.page,state.folderPath||[],DeckCore.activeFolder(state)?.pageIndex||0,window.D200XPageStructureEpoch?.()||0,Boolean(inspectorSession?.dirty),DeckCore.visibleActions(state).slice(0,14)]);
 function strip(source){
  const node=source.cloneNode(true);
  for(const child of [node,...node.querySelectorAll('*')]){
   if(!['DIV','SPAN','STRONG','IMG','B','I'].includes(child.tagName)){child.remove();continue;}
   for(const a of [...child.attributes]){
    if(!['class','style','hidden','src','alt','title'].includes(a.name)&&!a.name.startsWith('data-'))child.removeAttribute(a.name);
   }
   if(child.tagName==='IMG'){
    const src=child.getAttribute('src')||'';
    if(!/^data:image\/(?:png|gif|jpeg|webp|svg\+xml);base64,/i.test(src))child.removeAttribute('src');
   }
  }
  return node.outerHTML;
 }
 function cancelAll(){
  const indices=[...held.keys()];
  for(const [index,h] of held){held.delete(index);if(h.external)void window.IIExternalAssignments.touchKey(index,h.root,'cancel').catch(()=>{});else if(index<13)window.iconLabTouchInput(index,'cancel');}
  window.iconLabCancelTouch?.();
  if(indices.length){renderGrid(indices);window.scheduleDeckSync?.(0);}
 }
 function capture(){
  timer=null;if(!active||grid.children.length!==14)return;
  const current=committed(),changed=current!==identity;
  if(changed){if(held.size)cancelAll();identity=current;token='touch-'+(++serial);last=[];meta='';}
  const first=grid.children[0],rect=first.getBoundingClientRect(),css=getComputedStyle(first),gcss=getComputedStyle(grid);
  if(!rect.width||!rect.height)return;
  const metrics={edge:rect.width,gap:parseFloat(gcss.columnGap)||0,radius:parseFloat(css.borderTopLeftRadius)||0,border:parseFloat(css.borderTopWidth)||0};
  const folder=DeckCore.activeFolder(state),page=folder?(folder.pageIndex||0)+1:state.page+1,count=folder?DeckCore.folderPageCount(state):state.pages.length,locked=Boolean(inspectorSession?.dirty);
  const nextMeta=JSON.stringify([token,metrics,page,count,locked]),keys=[];
  for(let i=0;i<14;i++){
   const b=grid.children[i],root=DeckCore.visibleActions(state)[i],enabled=!!root||i===13&&(!!folder||wideDisplayAvailable());
   const content=enabled?[...b.children].filter(n=>n.matches('.ii-visual,.ii-wide-preview,.rendered-key-image,.glyph,.caption')):[];
   const text=b.querySelector('.ii-text'),animation=text?.getAnimations()[0],effect=animation?.effect;
   const marquee=effect&&Number.isFinite(effect.getTiming().duration)?{frames:effect.getKeyframes().map(f=>({transform:f.transform,offset:f.offset})),duration:effect.getTiming().duration}:null;
   const key={index:i,enabled,label:b.getAttribute('aria-label')||'',html:content.map(strip).join(''),marquee};
   const sig=JSON.stringify(key);if(last[i]!==sig){last[i]=sig;keys.push(key);}
  }
  if(keys.length||nextMeta!==meta){meta=nextMeta;bridge.touchPublish({token,page,count,metrics,locked,keys});}
 }
 function schedule(){if(active&&timer===null)timer=setTimeout(capture,30);}
 const observer=new MutationObserver(schedule);observer.observe(grid,{subtree:true,childList:true,attributes:true,characterData:true});
 const label=document.getElementById('page-label');if(label)observer.observe(label,{subtree:true,childList:true,characterData:true});
 window.addEventListener('resize',schedule);
 bridge.onTouchActive(value=>{active=value===true;if(!active){clearTimeout(timer);timer=null;cancelAll();return;}identity='';last=[];meta='';capture();});
 bridge.onTouchCommand(v=>{
  if(v.type==='cancel-all'){if(held.size)cancelAll();else window.iconLabCancelTouch?.();return;}
  if(!active||v.token!==token||committed()!==identity||inspectorSession?.dirty){if(held.size)cancelAll();schedule();return;}
  if(v.type==='page'){
   cancelAll();document.getElementById(v.direction<0?'back-page':'next-page')?.click();schedule();return;
  }
  const index=v.index,root=DeckCore.visibleActions(state)[index],prior=held.get(index);
  if(v.phase==='down'){
   if(prior)return;
   if(index===13){if(!root&&!state.folderPath?.length&&!wideDisplayAvailable())return;held.set(index,{root,token});}
   else if(root){
    const external=window.IIExternalAssignments.is(root);held.set(index,{root,token,external});
    if(external)void window.IIExternalAssignments.touchKey(index,root,'down').catch(e=>window.d200xActionStatus?.(String(e.message||e)));
    else window.iconLabTouchInput(index,'down');
   }else return;
  }else{
   if(!prior)return;held.delete(index);
   if(index===13){if(v.phase==='up')window.executeD200XKey?.({kind:1,index:13,state:1,pressed:true});}
   else if(prior.external)void window.IIExternalAssignments.touchKey(index,prior.root,v.phase).catch(()=>{});
   else window.iconLabTouchInput(index,v.phase);
  }
  renderGrid([index]);if(index<13)window.scheduleNativeDeckSync?.([index]);schedule();
 });
})();
