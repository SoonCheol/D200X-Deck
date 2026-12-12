'use strict';
document.getElementById('version').textContent='v'+(new URLSearchParams(location.search).get('version')||'—');
const slots=[...document.querySelectorAll('[data-slot]')],selection=window.PopSelection.create(slots.length);
let pageIndex=0,pageCount=1,displayItems=null;
const prev=document.getElementById('page-prev'),next=document.getElementById('page-next'),pageLabel=document.getElementById('page-number');
function paintPage(){
 if(pageLabel)pageLabel.textContent=(pageIndex+1)+'/'+pageCount;
 if(prev)prev.disabled=pageIndex===0;if(next)next.disabled=pageIndex===pageCount-1;
 if(displayItems)for(const button of slots){const item=displayItems[pageIndex*8+Number(button.dataset.slot)],art=button.querySelector('.art'),label=button.lastElementChild;
  art.replaceChildren();if(item?.image){const img=document.createElement('img');img.src=item.image;img.alt='';art.append(img);}else art.textContent=item?.glyph||'+';
  label.textContent=item?.title||'미등록';button.title=label.textContent;button.classList.toggle('pop-empty',!item);button.classList.toggle('pop-frame',!!item?.image);button.setAttribute('aria-label',label.textContent);
 }
}
function setMenu(items){if(!Array.isArray(items)||items.length<8||items.length>128||items.length%8!==0)return;displayItems=items;pageCount=items.length/8;pageIndex=0;select(0);paintPage();}
function changePage(delta){const target=pageIndex+delta;if(selection.finished||target<0||target>=pageCount)return;pageIndex=target;select(0);paintPage();}
prev?.addEventListener('click',()=>changePage(-1));next?.addEventListener('click',()=>changePage(1));
function paint(){
 for(const button of slots){const active=Number(button.dataset.slot)===selection.selected;button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));}
}
function select(index){if(selection.select(index))paint();}
function rotate(delta){if(selection.rotate(delta))paint();}
async function send(fn){try{if(!await fn())selection.retry();}catch{selection.retry();}}
function confirm(){const index=selection.confirm();if(index!==null)void send(()=>window.popLab.choose(pageIndex*8+index));}
function cancel(){if(selection.cancel())void send(()=>window.popLab.close());}
for(const button of slots){
 const index=Number(button.dataset.slot);
 button.addEventListener('pointerenter',()=>select(index));
 button.addEventListener('click',()=>{select(index);confirm();});
}
document.getElementById('close').addEventListener('click',cancel);
// Packaged DeckForge II POP must not change selection on mouse-wheel rotation.
// The original independent lab (no page controls) retains its trial behavior.
document.querySelector('.wheel').addEventListener('wheel',e=>{
 if(!Number.isFinite(e.deltaY)||e.deltaY===0)return;
 e.preventDefault();
 if(!prev)rotate(e.deltaY>0?1:-1);
},{passive:false});
document.querySelector('.wheel').addEventListener('auxclick',e=>{
 if(e.button===1){e.preventDefault();confirm();}
});
document.addEventListener('keydown',e=>{
 if(e.repeat&&['Enter','Escape'].includes(e.key))return;
 if(e.key==='Escape'){e.preventDefault();cancel();}
 else if(e.key==='ArrowRight'||e.key==='ArrowDown'){e.preventDefault();rotate(1);}
 else if(e.key==='ArrowLeft'||e.key==='ArrowUp'){e.preventDefault();rotate(-1);}
 else if(e.key==='Enter'){e.preventDefault();confirm();}
});
paint();
paintPage();
