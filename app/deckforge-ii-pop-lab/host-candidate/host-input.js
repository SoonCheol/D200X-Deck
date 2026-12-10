'use strict';
window.popLab.onInput(value=>{
 if(value?.kind==='menu'&&Array.isArray(value.slots)&&value.slots.length===8){
  document.querySelectorAll('[data-slot]').forEach(button=>{
   const item=value.slots[Number(button.dataset.slot)],art=button.querySelector('.art'),label=button.lastElementChild;
   art.replaceChildren();
   if(item?.image){const img=document.createElement('img');img.src=item.image;img.alt='';art.append(img);}
   else art.textContent=item?.glyph||'+';
   label.textContent=item?.title||'미등록';button.title=label.textContent;
   button.classList.toggle('pop-empty',!item);
   button.classList.toggle('pop-frame',!!item?.image);
   button.setAttribute('aria-label',label.textContent);
  });
 }
 else if(value?.kind==='rotate'&&(value.delta===1||value.delta===-1))rotate(value.delta);
 else if(value?.kind==='confirm')confirm();
});
