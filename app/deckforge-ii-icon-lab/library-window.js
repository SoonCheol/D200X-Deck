'use strict';
(()=>{
 const margin=8,gap=8,clamp=(v,min,max)=>Math.max(min,Math.min(v,Math.max(min,max)));
 const overlay=()=>document.getElementById('icon-library'),panel=()=>overlay().querySelector('.icon-library-dialog');
 let position=null,frame=0,drag=null,observer=null;
 function region(){
  const w=innerWidth,h=innerHeight,root=document.getElementById('inspector'),clip=root.getBoundingClientRect();
  const cards=[...root.querySelectorAll('.sdk-state-icon,#icon-preview')].map(e=>e.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0&&r.bottom>clip.top&&r.top<clip.bottom&&r.right>clip.left&&r.left<clip.right);
  if(!cards.length)return {left:margin,top:margin,right:w-margin,bottom:h-margin,center:w/2};
  const left=Math.min(...cards.map(r=>Math.max(r.left,clip.left))),right=Math.max(...cards.map(r=>Math.min(r.right,clip.right))),top=Math.min(...cards.map(r=>Math.max(r.top,clip.top))),bottom=Math.max(...cards.map(r=>Math.min(r.bottom,clip.bottom))),center=(left+right)/2;
  const above={left:margin,top:margin,right:w-margin,bottom:top-gap,center};
  if(above.bottom-above.top>=155)return above;
  const choices=[above,{left:margin,top:margin,right:left-gap,bottom:h-margin,center:left/2},{left:right+gap,top:margin,right:w-margin,bottom:h-margin,center:(right+w)/2},{left:margin,top:bottom+gap,right:w-margin,bottom:h-margin,center}];
  const size=r=>Math.max(0,r.right-r.left)*Math.max(0,r.bottom-r.top);
  return choices.filter(r=>r.right-r.left>=280&&r.bottom-r.top>=140).sort((a,b)=>size(b)-size(a))[0]||choices.sort((a,b)=>size(b)-size(a))[0];
 }
 function fit(initial=false){
  if(overlay().hidden)return;
  const p=panel(),r=region(),width=Math.max(1,r.right-r.left),height=Math.max(1,r.bottom-r.top);
  const old=p.getBoundingClientRect(),targetW=Math.min(position?.width||455,width),targetH=Math.min(position?.height||360,height);
  const minW=Math.min(280,width),minH=Math.min(140,height);
  p.style.minWidth=minW+'px';p.style.minHeight=minH+'px';
  const x=clamp(initial||!position?r.center-targetW/2:position.x,r.left,r.right-targetW);
  const y=clamp(initial||!position?r.bottom-targetH:position.y,r.top,r.bottom-targetH);
  p.style.left=x+'px';p.style.top=y+'px';
  p.style.maxWidth=Math.max(1,r.right-x)+'px';p.style.maxHeight=Math.max(1,r.bottom-y)+'px';
  if(initial||!position||Math.abs(old.width-targetW)>.5)p.style.width=targetW+'px';
  if(initial||!position||Math.abs(old.height-targetH)>.5)p.style.height=targetH+'px';
  const actual=p.getBoundingClientRect();position={x,y,width:actual.width,height:actual.height};
 }
 function schedule(){
  if(frame||!overlay()||overlay().hidden)return;
  frame=requestAnimationFrame(()=>{frame=0;if(!overlay().hidden)fit();});
 }
 function open(){
  const o=overlay(),p=panel();o.hidden=false;o.classList.add('ii-library-floating');position=null;fit(true);
  if(!observer){observer=new ResizeObserver(()=>{
   if(o.hidden||!position)return;const r=p.getBoundingClientRect();
   position.width=r.width;position.height=r.height;
  });observer.observe(p);}
 }
 function close(){const o=overlay();o.hidden=true;position=null;drag=null;if(frame){cancelAnimationFrame(frame);frame=0;}}
 function bind(){
  const o=overlay(),p=panel(),header=p.querySelector('.icon-library-heading');
  header.addEventListener('pointerdown',e=>{
   if(e.button!==0||e.target.closest('button'))return;
   const r=p.getBoundingClientRect();drag={pointer:e.pointerId,dx:e.clientX-r.left,dy:e.clientY-r.top};
   try{header.setPointerCapture(e.pointerId);}catch{}e.preventDefault();
  });
  header.addEventListener('pointermove',e=>{
   if(!drag||drag.pointer!==e.pointerId||!position)return;
   position.x=e.clientX-drag.dx;position.y=e.clientY-drag.dy;fit();
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])header.addEventListener(type,()=>{drag=null;});
  document.getElementById('inspector').addEventListener('scroll',schedule,{passive:true});
  o.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();document.getElementById('close-icon-library').click();}});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
 window.IILibraryWindow={open,close,fit,schedule};
})();
