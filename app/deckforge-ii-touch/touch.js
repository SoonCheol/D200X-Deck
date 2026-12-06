'use strict';
(()=>{
 const bridge=window.touchBridge,grid=document.getElementById('touch-grid'),page=document.getElementById('page');
 const keys=[],held=new Map();let token=null;
 const command=v=>bridge.command(v);
 function finish(id,phase){const h=held.get(id);if(!h)return;held.delete(id);command({type:'key',index:h.index,token:h.token,phase});}
 function cancel(){for(const id of [...held.keys()])finish(id,'cancel');command({type:'cancel-all'});}
 for(let i=0;i<14;i++){
  const b=document.createElement('button');b.type='button';b.className='deck-key'+(i===13?' wide':'');b.tabIndex=-1;b.disabled=true;
  b.addEventListener('pointerdown',e=>{if(e.button!==0||!token||b.disabled||held.has(e.pointerId)||[...held.values()].some(h=>h.index===i))return;e.preventDefault();b.setPointerCapture(e.pointerId);held.set(e.pointerId,{index:i,token});command({type:'key',index:i,token,phase:'down'});});
  b.addEventListener('pointerup',e=>{const r=b.getBoundingClientRect();finish(e.pointerId,e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom?'up':'cancel');});
  b.addEventListener('pointermove',e=>{if(!held.has(e.pointerId))return;const r=b.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)finish(e.pointerId,'cancel');});
  for(const type of ['pointercancel','lostpointercapture'])b.addEventListener(type,e=>finish(e.pointerId,'cancel'));
  keys.push(b);grid.append(b);
 }
 function control(id,fn){const b=document.getElementById(id);b.addEventListener('click',fn);return b;}
 const prev=control('prev',()=>{if(token)command({type:'page',token,direction:-1});}),next=control('next',()=>{if(token)command({type:'page',token,direction:1});});
 control('minimize',()=>{cancel();command({type:'minimize'});});control('close',()=>{cancel();command({type:'close'});});
 prev.disabled=next.disabled=true;
 document.addEventListener('contextmenu',e=>e.preventDefault());document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
 bridge.onFrame(v=>{
  if(token!==v.token){if(held.size)cancel();token=v.token;for(const b of keys){b.replaceChildren();b.disabled=true;delete b.dataset.signature;}}
  const m=v.metrics;for(const n of ['edge','gap','radius','border'])document.body.style.setProperty('--'+n,m[n]+'px');
  page.textContent=v.page+' / '+v.count;prev.disabled=v.locked||v.page<=1;next.disabled=v.locked||v.page>=v.count;
  for(const k of v.keys){
   const b=keys[k.index];b.disabled=!k.enabled||v.locked;b.setAttribute('aria-label',k.label);
   const signature=JSON.stringify([k.html,k.marquee]);
   if(b.dataset.signature===signature)continue;b.dataset.signature=signature;b.innerHTML=k.html;
   const text=b.querySelector('.ii-text');
   if(text&&k.marquee)text.animate(k.marquee.frames,{duration:k.marquee.duration,iterations:Infinity,easing:'linear'});
  }
  if(v.locked)for(const b of keys)b.disabled=true;
 });
 command({type:'ready'});
})();
