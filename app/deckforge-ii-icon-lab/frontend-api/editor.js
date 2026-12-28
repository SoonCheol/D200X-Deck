'use strict';
// Read the already-rendered editor, never export action settings or credentials.
(()=>{
 const bridge=window.deckBridge,grid=document.getElementById('key-grid');
 if(!bridge||!grid)return;
 let active=false,timer=null,heartbeat=null,identity='',roots=[],token='',serial=0,last=[],meta='';
 const held=new Map(),indicatorOwned=new Map(),physicalPressed=window.D200XPhysicalKeyPressed;
 window.D200XPhysicalKeyPressed=index=>Boolean(physicalPressed?.(index)||held.has(index));
 const scope=()=>JSON.stringify([state.profileId,state.page,state.folderPath||[],DeckCore.activeFolder(state)?.pageIndex||0,window.D200XPageStructureEpoch?.()||0,Boolean(inspectorSession?.dirty)]);
 const props=['display','position','top','right','bottom','left','width','height','min-width','max-width','max-height','box-sizing','background-color','border-radius','border-width','border-style','border-color','color','font-family','font-size','font-weight','font-style','line-height','text-align','text-decoration-line','white-space','overflow','overflow-wrap','text-overflow','object-fit','object-position','opacity','padding','margin','gap','flex-direction','flex-wrap','align-items','justify-content','align-self','flex','-webkit-text-stroke-width','-webkit-text-stroke-color','paint-order','clip-path','letter-spacing','z-index','transform','transform-origin','min-height'];
 const tags=new Set(['DIV','SPAN','STRONG','IMG','B','I']);
 const imagePattern=/^data:image\/(?:png|gif|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;
 function visual(n){
  if(n.nodeType===Node.TEXT_NODE)return {text:n.textContent};
  if(n.nodeType!==Node.ELEMENT_NODE||!tags.has(n.tagName)||n.hidden)return null;
  const css=getComputedStyle(n);if(css.display==='none')return null;
  const style=Object.fromEntries(props.map(p=>[p,css.getPropertyValue(p)]).filter(([,v])=>v&&!v.includes('url(')));
  const out={tag:n.tagName.toLowerCase(),style,children:[]};
  if(n.tagName==='IMG'){const current=n.getAttribute('src')||'',src=current.startsWith('blob:')?(n.dataset.renderSource||''):current;if(!imagePattern.test(src))return null;out.src=src;out.alt=n.alt||'';}
  else out.children=[...n.childNodes].map(visual).filter(Boolean);
  if(n.classList.contains('ii-text')&&n.dataset.repeat){
   const effect=n.getAnimations()[0]?.effect;
   const duration=effect?.getTiming().duration;
   if(Number.isFinite(duration)&&duration>0){
    delete out.style.transform;
    out.marquee={duration,frames:effect.getKeyframes().map(k=>({transform:k.transform,offset:k.offset})),repeat:n.dataset.repeat,gap:getComputedStyle(n,'::after').marginLeft||n.style.getPropertyValue('--ii-marquee-gap')};
   }
  }
  return out;
 }
 function cancelIndicator(index){const owned=indicatorOwned.get(index);indicatorOwned.delete(index);if(owned&&fixedIndicatorPresses.get(index)===owned){clearTimeout(owned.holdTimer);clearTimeout(owned.singleTimer);fixedIndicatorPresses.delete(index);}}
 function release(index,h,phase){
  if(h.external)void window.IIExternalAssignments.frontendKey(index,h.root,phase,h.externalToken).catch(()=>{});
  else if(h.indicator){if(phase==='cancel')cancelIndicator(index);else{window.executeD200XKey({kind:1,index,state:0,pressed:false});const p=fixedIndicatorPresses.get(index);if(p)indicatorOwned.set(index,p);else indicatorOwned.delete(index);}}
  else if(index===13)window.executeD200XKey({kind:1,index:13,state:0,pressed:false});
  else if(index<13)window.iiFrontendPress(index,phase);
 }
 function redraw(indices){if(indices.length){renderGrid(indices);window.scheduleNativeDeckSync?.(indices.filter(i=>i<13));}}
 function cancelAll(){
  const indices=[...held.keys()];
  for(const [index,h] of held){held.delete(index);release(index,h,'cancel');}
  for(const index of [...indicatorOwned.keys()])cancelIndicator(index);
  window.iiFrontendCancel?.();redraw(indices);
 }
 function sameScope(){
  const now=DeckCore.visibleActions(state).slice(0,14);
  return scope()===identity&&now.every((r,i)=>r===roots[i]);
 }
 function capture(){
  timer=null;if(!active||grid.children.length!==14)return;
  if(!sameScope()){cancelAll();identity=scope();roots=DeckCore.visibleActions(state).slice(0,14);token='p-'+(++serial);last=[];meta='';}
  const rect=grid.children[0].getBoundingClientRect(),css=getComputedStyle(grid.children[0]),gcss=getComputedStyle(grid);
  if(!rect.width||!rect.height)return;
  const metrics={edge:rect.width,gap:parseFloat(gcss.columnGap)||0,radius:parseFloat(css.borderTopLeftRadius)||0,border:parseFloat(css.borderTopWidth)||0};
  const folder=DeckCore.activeFolder(state),page=folder?(folder.pageIndex||0)+1:state.page+1,count=folder?DeckCore.folderPageCount(state):state.pages.length;
  const locked=Boolean(inspectorSession?.dirty),canHome=state.page!==0||Boolean(state.folderPath?.length),nextMeta=JSON.stringify([token,page,count,locked,canHome,metrics]),keys=[];
  for(let i=0;i<14;i++){
   const b=grid.children[i],root=roots[i],enabled=!!root||i===13&&(!!folder||wideDisplayAvailable());
   const nodes=enabled?[...b.children].filter(n=>n.matches('.ii-visual,.ii-wide-preview,.rendered-key-image,.glyph,.caption,.deck-key-press-number')).map(visual).filter(Boolean):[];
   if(enabled&&(b.classList.contains('pin-shared')||b.classList.contains('pin-shadowed'))){
    const css=getComputedStyle(b,'::after');
    const style=Object.fromEntries(props.map(p=>[p,css.getPropertyValue(p)]).filter(([,v])=>v&&!v.includes('url(')));
    nodes.push({tag:'span',style:{...style,filter:'grayscale(1)'},children:[{text:'📌'}]});
   }
   const k={index:i,enabled,label:b.getAttribute('aria-label')||'',nodes};
   const sig=JSON.stringify(k);if(last[i]!==sig){last[i]=sig;keys.push(k);}
  }
  if(keys.length||nextMeta!==meta){meta=nextMeta;bridge.frontendFrame({token,page,count,locked,canHome,metrics,keys});}
 }
 function schedule(){if(active&&timer===null)timer=setTimeout(capture,30);}
 const observer=new MutationObserver(schedule);
 bridge.onFrontendActive(value=>{
  active=value===true;
  if(!active){observer.disconnect();clearInterval(heartbeat);clearTimeout(timer);timer=heartbeat=null;cancelAll();return;}
  identity='';roots=[];last=[];meta='';
  observer.observe(grid,{subtree:true,childList:true,attributes:true,characterData:true});
  const label=document.getElementById('page-label');if(label)observer.observe(label,{subtree:true,childList:true,characterData:true});
  heartbeat=setInterval(schedule,300);capture();
 });
 window.addEventListener('resize',schedule);
 bridge.onFrontendCommand(v=>{
  if(v.type==='cancel-all'){cancelAll();schedule();return;}
  if(!active||v.token!==token||!sameScope()||inspectorSession?.dirty){cancelAll();schedule();return;}
  if(v.type==='home'){
   if(state.page!==0||state.folderPath?.length){
    cancelAll();cancelFolderAutoExit();
    if(DeckCore.applySideNavigation(state,{kind:'home'})){lastHardwareDown.clear();persist();render();}
   }
   schedule();return;
  }
  if(v.type==='page'){cancelAll();document.getElementById(v.direction<0?'back-page':'next-page')?.click();schedule();return;}
  const index=v.index,root=roots[index],prior=held.get(index);
  if(v.phase==='down'){
   if(prior||physicalPressed?.(index))return;
   if(index===13){
    if(!root&&!state.folderPath?.length&&!wideDisplayAvailable())return;
    // Track the frontend-owned wide press so its matching up/cancel reaches the host press tracker.
    held.set(index,{wide:true});
    window.executeD200XKey({kind:1,index:13,state:1,pressed:true});schedule();return;
   }
   if(!root)return;
   const external=window.IIExternalAssignments.is(root),indicator=root.type==='indicator';
   if(indicator&&fixedIndicatorPresses.has(index)&&fixedIndicatorPresses.get(index)!==indicatorOwned.get(index))return;
   const h={root,external,indicator,externalToken:window.D200XPageEntryToken?.()};held.set(index,h);
   if(external)void window.IIExternalAssignments.frontendKey(index,root,'down',h.externalToken).catch(()=>{});
   else if(indicator){window.executeD200XKey({kind:1,index,state:1,pressed:true});const p=fixedIndicatorPresses.get(index);if(p)indicatorOwned.set(index,p);}
   else window.iiFrontendPress(index,'down');
  }else{if(!prior)return;held.delete(index);release(index,prior,v.phase);}
  redraw([index]);schedule();
 });
})();
