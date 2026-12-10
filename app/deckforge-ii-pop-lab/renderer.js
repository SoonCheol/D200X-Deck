'use strict';
document.getElementById('version').textContent='v'+(new URLSearchParams(location.search).get('version')||'—');
let pending=false;
async function send(fn){
 if(pending)return;pending=true;
 try{if(!await fn())pending=false;}catch{pending=false;}
}
for(const button of document.querySelectorAll('[data-slot]'))button.addEventListener('click',()=>send(()=>window.popLab.choose(Number(button.dataset.slot))));
document.getElementById('close').addEventListener('click',()=>send(()=>window.popLab.close()));
document.addEventListener('keydown',e=>{if(e.key==='Escape')send(()=>window.popLab.close());});
