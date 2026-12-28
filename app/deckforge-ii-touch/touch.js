'use strict';
(()=>{
 const bridge=window.touchBridge,grid=document.getElementById('touch-grid'),page=document.getElementById('page');
 const keys=[],held=new Map(),enabled=new Array(14).fill(false);let token=null;
 function releaseImages(root){for(const img of root.querySelectorAll?.('img')||[])if(img._deckForgeSvgUrl){URL.revokeObjectURL(img._deckForgeSvgUrl);img._deckForgeSvgUrl=null;}}
 const tags=new Set(['div','span','strong','img','b','i']);
 const styles=new Set(['display','position','top','right','bottom','left','width','height','min-width','max-width','max-height','box-sizing','background-color','border-radius','border-width','border-style','border-color','color','font-family','font-size','font-weight','font-style','line-height','text-align','text-decoration-line','white-space','overflow','overflow-wrap','text-overflow','object-fit','object-position','opacity','padding','margin','gap','flex-direction','flex-wrap','align-items','justify-content','align-self','flex','-webkit-text-stroke-width','-webkit-text-stroke-color','paint-order','clip-path','letter-spacing','z-index','transform','transform-origin','min-height']);
 const imagePattern=/^data:image\/(?:png|gif|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;
 // API v1 exports resolved styles, not a default/custom flag. Recolor only the
 // top-level legacy default solid background. Preserve all artwork and other colors.
 function create(n,depth=0){
  if(!n||depth>15)return null;
  if(typeof n.text==='string')return document.createTextNode(n.text);
  if(!tags.has(n.tag))return null;
  const el=document.createElement(n.tag);
  for(const [p,v] of Object.entries(n.style||{}))if(styles.has(p)&&typeof v==='string'&&!v.includes('url('))el.style.setProperty(p,v);
  if(n.style?.filter==='grayscale(1)')el.style.filter='grayscale(1)';
  if(depth===0&&n.tag==='div'&&/^rgb\(8,\s*9,\s*12\)$/.test(n.style?.['background-color']||''))el.style.backgroundColor='#484851';
  if(n.tag==='img'){if(typeof n.src!=='string'||!imagePattern.test(n.src))return null;el.alt=String(n.alt||'');el.draggable=false;if(/^data:image\/svg\+xml;base64,/i.test(n.src)&&window.DeckForgeSvg){try{const prepared=window.DeckForgeSvg.create(n.src,196,196);el._deckForgeSvgUrl=prepared.url;el.addEventListener('error',()=>{if(el._deckForgeSvgUrl)URL.revokeObjectURL(el._deckForgeSvgUrl);el._deckForgeSvgUrl=null;},{once:true});el.src=prepared.url;}catch(error){console.warn('Touch SVG render failed',error);return null;}}else el.src=n.src;}
  else for(const c of n.children||[]){const node=create(c,depth+1);if(node)el.append(node);}
  if(n.marquee&&typeof n.marquee.repeat==='string'&&Number.isFinite(n.marquee.duration)&&n.marquee.duration>0&&Array.isArray(n.marquee.frames)){
   el.classList.add('touch-repeat');el.dataset.repeat=n.marquee.repeat;el.style.setProperty('--repeat-gap',String(n.marquee.gap||'10px'));
   const frames=n.marquee.frames.filter(f=>typeof f.transform==='string').map(f=>({transform:f.transform,offset:f.offset}));
   if(frames.length>1)try{el.animate(frames,{duration:n.marquee.duration,iterations:Infinity,easing:'linear'});}catch{}
  }
  return el;
 }
 function send(v){bridge.command(v);}
 function finish(id,phase){
  const h=held.get(id);if(!h)return;held.delete(id);delete keys[h.index].dataset.pressed;
  // The host API handles wide slot 13 as a direct SDK press, not a tracked key.
  // Its matching release is therefore delivered through the API's cancel-all path.
  if(h.index===13)send({type:'cancel-all'});
  else send({type:'key',index:h.index,token:h.token,phase});
 }
 function cancel(){for(const id of [...held.keys()])finish(id,'cancel');send({type:'cancel-all'});}
 for(let i=0;i<14;i++){
  const b=document.createElement('button');b.type='button';b.className='deck-key'+(i===13?' wide':'');b.tabIndex=-1;b.disabled=true;
  b.addEventListener('pointerdown',e=>{if(e.button!==0||!token||b.disabled||held.has(e.pointerId)||[...held.values()].some(h=>h.index===i)||(i===13?held.size>0:[...held.values()].some(h=>h.index===13)))return;e.preventDefault();try{b.setPointerCapture(e.pointerId);}catch{}held.set(e.pointerId,{index:i,token});b.dataset.pressed='';send({type:'key',index:i,token,phase:'down'});});
  const inside=e=>{const r=b.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;};
  b.addEventListener('pointerup',e=>finish(e.pointerId,inside(e)?'up':'cancel'));
  b.addEventListener('pointermove',e=>{if(held.has(e.pointerId)&&!inside(e))finish(e.pointerId,'cancel');});
  for(const type of ['pointercancel','lostpointercapture'])b.addEventListener(type,e=>finish(e.pointerId,'cancel'));
  keys.push(b);grid.append(b);
 }
 function control(id,fn){const b=document.getElementById(id);b.addEventListener('click',fn);return b;}
 const home=control('home',()=>{if(token&&!home.disabled)send({type:'home',token});});
 const prev=control('prev',()=>{if(token)send({type:'page',token,direction:-1});}),next=control('next',()=>{if(token)send({type:'page',token,direction:1});});
 const pin=control('pin',()=>send({type:'toggle-pin'}));
 const maximize=control('maximize',()=>{cancel();send({type:'toggle-maximize'});});
 // Keep the original source metric sizes. CSS zoom scales the complete grid
 // (including embedded pixel-sized visuals) without changing the action protocol.
 function fitGrid(){
  const style=getComputedStyle(document.body);
  const edge=parseFloat(style.getPropertyValue('--edge'))||80,gap=parseFloat(style.getPropertyValue('--gap'))||11;
  const width=5*edge+4*gap,height=3*edge+2*gap;
  const scale=Math.max(.1,Math.min((innerWidth-20)/width,(innerHeight-112)/height));
  grid.style.zoom=String(Math.abs(scale-1)<.001?1:scale);
 }
 bridge.onMaximized(value=>{
  const active=value===true;document.body.toggleAttribute('data-maximized',active);
  maximize.setAttribute('aria-pressed',String(active));
  maximize.setAttribute('aria-label',active?'원래 크기로 복원':'최대화');
  maximize.title=active?'원래 크기로 복원':'최대화';fitGrid();
 });
 window.addEventListener('resize',fitGrid);
 bridge.onVersion(value=>{document.getElementById('app-version').textContent=String(value||'');});
 bridge.onPin(value=>{pin.setAttribute('aria-pressed',String(value===true));pin.title=value===true?'항상 위 해제':'항상 위 설정';});
 control('minimize',()=>{cancel();send({type:'minimize'});});control('close',()=>{cancel();send({type:'close'});});
 function clear(){
  token=null;held.clear();enabled.fill(false);
  for(const b of keys){releaseImages(b);b.replaceChildren();b.disabled=true;delete b.dataset.signature;delete b.dataset.pressed;}
  page.textContent='– / –';home.disabled=prev.disabled=next.disabled=true;home.title='최상위 1페이지';
 }
 clear();fitGrid();
 document.addEventListener('contextmenu',e=>e.preventDefault());document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
 bridge.onStatus(value=>{if(!value)clear();});
 bridge.onFrame(v=>{
  if(token!==v.token){clear();token=v.token;}
  for(const n of ['edge','gap','radius','border'])if(Number.isFinite(v.metrics[n]))document.body.style.setProperty('--'+n,v.metrics[n]+'px');
  fitGrid();
  page.textContent=v.page+' / '+v.count;home.disabled=v.locked||v.canHome!==true;home.title=typeof v.canHome==='boolean'?'최상위 1페이지':'DeckForge II 0.3.192 이상 필요';prev.disabled=v.locked||v.page<=1;next.disabled=v.locked||v.page>=v.count;
  for(const k of v.keys){
   const b=keys[k.index];if(!b)continue;enabled[k.index]=k.enabled;b.setAttribute('aria-label',String(k.label||''));
   const sig=JSON.stringify(k.nodes);if(b.dataset.signature===sig)continue;b.dataset.signature=sig;releaseImages(b);b.replaceChildren(...k.nodes.map(n=>create(n)).filter(Boolean));
  }
  for(let i=0;i<14;i++)keys[i].disabled=!enabled[i]||v.locked;
  if(v.locked&&held.size)cancel();
 });
})();
