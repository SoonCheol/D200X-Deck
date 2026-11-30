'use strict';
(()=>{
 const storageKey='d200x-streamdeck-custom-title-colors-v1';
 const valid=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
 let busy=false;
 function load(){try{const values=JSON.parse(localStorage.getItem(storageKey));return Array.isArray(values)?values.filter(valid):[];}catch{return [];}}
 function set(button,value){
   const color=valid(value)?value.toLowerCase():'#08090c';
   button.value=color;button.style.setProperty('--ii-swatch',color);
   button.title=(button.getAttribute('aria-label')||'색상 선택')+' · '+color;
 }
 async function choose(button){
   if(busy||button.disabled)return null;
   busy=true;button.dataset.colorOpen='true';
   const previous=load();
   try{
     const result=await window.deckBridge.chooseColor(button.value,previous.slice(0,16));
     if(!result||!valid(result.color))return null;
     if(Array.isArray(result.custom)&&result.custom.length===16&&result.custom.every(valid)){
       // Qt has 16 slots; retain historical extra colors rather than deleting them.
       try{localStorage.setItem(storageKey,JSON.stringify([...result.custom,...previous.slice(16)]));}
       catch{window.d200xActionStatus?.('사용자 색상을 저장하지 못했습니다.');}
     }
     return result.color;
   }catch(error){window.d200xActionStatus?.('색상 선택 오류: '+String(error?.message||error));return null;}
   finally{busy=false;delete button.dataset.colorOpen;}
 }
 window.IIColor={set,choose};
})();
