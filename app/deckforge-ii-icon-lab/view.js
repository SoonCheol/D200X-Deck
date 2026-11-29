'use strict';
// UI only: no DeckForge I compositor, no native SDK, no USB. Official SDK
// state messages supply the image and title; Chromium plays GIF bytes directly.
(()=>{
const cache=new WeakMap();
const dataFor=v=>{
 if(v?.icon?.kind==='file'&&/^data:image\/(?:png|gif|jpeg|webp);base64,/.test(v.icon.value))return v.icon.value;
 const c=document.createElement('canvas');c.width=c.height=196;const ctx=c.getContext('2d');
 ctx.fillStyle='#dce8f5';ctx.font='bold 100px "Segoe UI",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillText(v?.icon?.glyph||'◆',98,91);return c.toDataURL('image/png');
};
const log=record=>window.deckBridge.labLog(record).catch(()=>{});
window.d200xActionStatus=message=>{const n=document.querySelector('.prototype-note');if(n)n.textContent=message;log({event:'status',message:String(message)});};
function makeLayer(host){
 let layer=host.querySelector(':scope > .ii-visual');if(layer)return layer;
 for(const el of Array.from(host.childNodes))if(!(el.nodeType===1&&el.matches('.key-background-trigger,.press-image-number,.deck-key-press-number')))el.remove();
 layer=document.createElement('div');layer.className='ii-visual';
 const img=document.createElement('img');img.alt='';img.className='ii-image';
 const title=document.createElement('div');title.className='ii-label';const txt=document.createElement('span');txt.className='ii-text';title.append(txt);
 layer.append(img,title);host.prepend(layer);return layer;
}
function paint(host,layer,p,data,text,type,started){
 const img=layer.querySelector('.ii-image'),label=layer.querySelector('.ii-label'),txt=layer.querySelector('.ii-text');
 if(img.getAttribute('src')!==data){
  img.onload=()=>{if(type!==undefined)log({event:'image-loaded',slot:p.slot,type,ms:performance.now()-started,width:img.naturalWidth,height:img.naturalHeight});};
  img.onerror=()=>log({event:'image-error',slot:p.slot,type});
  img.src=data;
 }
 layer.style.backgroundColor=p.background?.enabled?p.background.color:'#08090c';
 const style=p.style;
 label.style.color=style.color||'#ffffff';label.style.fontFamily=style.family==='default'?'DeckForge Pretendard,sans-serif':style.family||'sans-serif';
 label.style.fontSize=(Number(style.size||12)*100/72)+'cqw';label.style.fontWeight=style.bold?'700':'400';
 label.dataset.align=style.align||'bottom';label.hidden=!text;
 const normalized=String(text||'').replace(/<br\s*\/?>/gi,'\n');
 const labelKey=JSON.stringify([normalized,style.family,style.size,style.bold,style.marquee,style.marqueeSpeed]);
 if(label.dataset.signature!==labelKey){
  label.dataset.signature=labelKey;txt.getAnimations().forEach(a=>a.cancel());txt.textContent=normalized;
  label.classList.toggle('ii-marquee',style.marquee===true);
  if(style.marquee===true)requestAnimationFrame(()=>{
   if(!txt.isConnected||label.dataset.signature!==labelKey)return;
   const distance=txt.scrollWidth+label.clientWidth;
   if(txt.scrollWidth>label.clientWidth&&label.clientWidth>0){
    const pxPerSec={1000:48,2000:32,3000:16}[style.marqueeSpeed]||48;
    txt.animate([{transform:'translateX('+label.clientWidth+'px)'},{transform:'translateX(-'+txt.scrollWidth+'px)'}],{duration:distance/pxPerSec*1000,iterations:Infinity,easing:'linear'});
   }
  });
 }
 if(type!==undefined){layer.dataset.sdkType=String(type);requestAnimationFrame(()=>{if(layer.isConnected)log({event:'screen-commit',slot:p.slot,type,ms:performance.now()-started});});}
}
window.iconLabPaint=(host,v,slot,send)=>{
 if(!host||!v)return;
 const layer=makeLayer(host),style=v.titleStyle||{},data=dataFor(v),text=style.visible===false?'':String(v.title||'');
 const p={slot,data,text,style,background:v.keyBackground||v.settings?.keyBackgrounds?.default,marquee:style.marquee===true,
 font:{Align:style.align==='middle'?'center':style.align||'bottom',Color:parseInt((style.color||'#ffffff').slice(1),16),FontName:style.family||'default',ShowTitle:style.visible!==false,Size:Number(style.size)||12,Weight:style.bold?80:50}};
 const sig=JSON.stringify(p);
 if(!send){paint(host,layer,p,data,text,undefined,performance.now());return;}
 let c=cache.get(host);if(!c){c={active:false,last:null,next:null};cache.set(host,c);}
 if(c.last===sig||c.next?.sig===sig)return;
 c.next={p,sig,started:performance.now()};
 const drain=async()=>{
  if(c.active)return;c.active=true;
  while(c.next){
   const q=c.next;c.next=null;
   if(q.sig===c.last)continue;
   try{
    const msg=await window.deckBridge.labOutput(q.p);
    if(!c.next&&host.isConnected){paint(host,layer,q.p,msg.type===3?msg.gifdata:msg.data,msg.showtext?msg.textData:'',msg.type,q.started);}
    c.last=q.sig;
   }catch(e){window.d200xActionStatus(String(e));c.last=null;}
  }
  c.active=false;
 };void drain();
};
window.iconLabReady=()=>{
 const root=document.getElementById('inspector');
 const disable=()=>{
  for(const control of root.querySelectorAll('[data-style=italic],[data-style=underline],#outline-width,#outline-color,#outline-color-palette,#title-background-enabled,#title-background-color,#title-background-color-palette,#title-background-opacity')){
   control.disabled=true;control.title='Ulanzi 일반 버튼 출력 규격 미확인 · 이번 시험 제외';
  }
 };
 new MutationObserver(disable).observe(root,{childList:true,subtree:true});disable();
 document.getElementById('ii-log').addEventListener('click',()=>window.deckBridge.labExport());
 window.d200xActionStatus('화면 시험 준비 · USB/실행 없음 · 로그 저장 가능');
 document.addEventListener('input',e=>{if(e.target.closest('#inspector'))log({event:'edit',slot:state.selected,control:e.target.id||e.target.className});},true);
};
})();
