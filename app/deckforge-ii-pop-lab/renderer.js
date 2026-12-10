'use strict';
document.getElementById('version').textContent='v'+(new URLSearchParams(location.search).get('version')||'—');
const slots=[...document.querySelectorAll('[data-slot]')],selection=window.PopSelection.create(slots.length);
function paint(){
 for(const button of slots){const active=Number(button.dataset.slot)===selection.selected;button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));}
}
function select(index){if(selection.select(index))paint();}
function rotate(delta){if(selection.rotate(delta))paint();}
async function send(fn){try{if(!await fn())selection.retry();}catch{selection.retry();}}
function confirm(){const index=selection.confirm();if(index!==null)void send(()=>window.popLab.choose(index));}
function cancel(){if(selection.cancel())void send(()=>window.popLab.close());}
for(const button of slots){
 const index=Number(button.dataset.slot);
 button.addEventListener('pointerenter',()=>select(index));
 button.addEventListener('click',()=>{select(index);confirm();});
}
document.getElementById('close').addEventListener('click',cancel);
// Native drag regions may consume mouse events. Keep the central button and
// all action buttons as no-drag surfaces for wheel and middle-click trials.
document.querySelector('.wheel').addEventListener('wheel',e=>{
 if(!Number.isFinite(e.deltaY)||e.deltaY===0)return;
 e.preventDefault();rotate(e.deltaY>0?1:-1);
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
