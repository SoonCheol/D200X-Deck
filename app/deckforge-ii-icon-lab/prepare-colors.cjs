'use strict';
module.exports=function patchColors(s){
 function replace(a,b){if(s.split(a).length!==2)throw Error('II color anchor: '+a.slice(0,80));s=s.replace(a,()=>b);}
 function span(a,b,next){const i=s.indexOf(a),j=s.indexOf(b,i);if(i<0||j<0)throw Error('II color span: '+a);s=s.slice(0,i)+next+'\n'+s.slice(j);}
 const oldIcon=s.match(/const PALETTE_ICON=('[^'\r\n]+');/);
 if(!oldIcon)throw Error('Original palette SVG missing');
 span('const SHARED_COLOR_PALETTE=','// Anchor each state popup','const II_KEY_COLOR_ICON='+oldIcon[1]+';\n'+`function validPaletteColor(value){return typeof value==='string'&&/^#[0-9a-fA-F]{6}$/.test(value);}`);
 span('function positionAppearancePalette(popup,trigger){','// Prefer the action panel beside',`// Snap only pointer-driven ranges, so arrow keys retain exact 1-unit control.
function iiRangeCenterSnap(input,center,radius){
  let pointer=null;
  const signal=inspectorListener.signal;
  input.addEventListener('pointerdown',e=>{if(e.button===0)pointer=e.pointerId;},{signal});
  const release=e=>{if(e.pointerId===pointer)pointer=null;};
  for(const name of ['pointerup','pointercancel'])window.addEventListener(name,release,{signal,capture:true});
  input.addEventListener('lostpointercapture',release,{signal});
  input.addEventListener('keydown',()=>{pointer=null;},{signal});
  return ()=>{
    const raw=Number(input.value),centers=Array.isArray(center)?center:[center],nearest=centers.find(n=>Math.abs(raw-n)<=radius),value=pointer!==null&&nearest!==undefined?nearest:raw;
    input.value=String(value);return value;
  };
}
function iiIconScaleControls(item,key){
  const slider=document.createElement('input'),percent=document.createElement('button');
  slider.type='range';slider.className='ii-icon-scale';slider.min='80';slider.max='120';slider.step='1';
  slider.title='80–120%';slider.setAttribute('aria-label','아이콘 배율');
  percent.type='button';percent.className='ii-icon-scale-value';percent.title='100% 복원';percent.setAttribute('aria-label','아이콘 배율 100% 복원');
  const refresh=()=>{slider.value=String(window.iiIconScalePercent(item,key));percent.textContent=slider.value+'%';};
  const save=value=>{if(!item||!isCurrentInspectorAction(item))return;item.settings??={};item.settings.iconScales??={};item.settings.iconScales[key]=value;refresh();persistInspectorChange();renderGrid();refreshTitlePreview(item);};
  slider.disabled=percent.disabled=!item;
  const snapped=iiRangeCenterSnap(slider,100,2);
  slider.addEventListener('input',event=>{event.stopPropagation();save(snapped());});
  slider.addEventListener('change',event=>event.stopPropagation());
  percent.addEventListener('click',event=>{event.stopPropagation();save(100);});
  refresh();return [slider,percent];
}
function iiIconPositionControls(preview,item,key){
  const frame=document.createElement('div');frame.className='ii-icon-position-frame';
  const inputs={};let baseY=98;
  const clamp=n=>Math.max(-98,Math.min(98,Math.round(n)));
  const refresh=()=>{const p=window.iiIconPosition(item,key);for(const axis of ['x','y']){const value=clamp(p[axis]+(axis==='y'?baseY-98:0));inputs[axis].value=String(value);inputs[axis].title=(axis==='x'?'가로 ':'세로 ')+(value+98)+'px · 더블클릭 기본 위치 복원';inputs[axis].setAttribute('aria-valuetext',(value+98)+'px');}inputs.y.dataset.base=String(baseY);};
  const setVisual=v=>{baseY=window.iiIconTitleLayout(v,state.selected)?.centerY||98;refresh();};
  const save=(x,y)=>{
    if(!item||!isCurrentInspectorAction(item))return;
    const next={x:clamp(x),y:clamp(y+baseY-98)-(baseY-98)},old=window.iiIconPosition(item,key);
    if(next.x===old.x&&next.y===old.y)return;
    item.settings??={};item.settings.iconPositions??={};
    if(next.x||next.y)item.settings.iconPositions[key]=next;else delete item.settings.iconPositions[key];
    if(!Object.keys(item.settings.iconPositions).length)delete item.settings.iconPositions;
    refresh();persistInspectorChange();renderGrid();refreshTitlePreview(item);
  };
  frame.append(preview);
  for(const axis of ['x','y']){
    const input=document.createElement('input');inputs[axis]=input;
    input.type='range';input.className='ii-icon-position ii-icon-position-'+axis;input.min='-98';input.max='98';input.step='1';input.disabled=!item;
    input.setAttribute('aria-label',axis==='x'?'아이콘 가로 위치':'아이콘 세로 위치');
    for(const event of ['pointerdown','click','change'])input.addEventListener(event,e=>e.stopPropagation());
    const snapped=iiRangeCenterSnap(input,axis==='y'?[-25,0,25]:0,4);
    input.addEventListener('input',e=>{e.stopPropagation();const value=snapped(),p=window.iiIconPosition(item,key);save(axis==='x'?value:p.x,axis==='y'?value-(baseY-98):p.y);});
    input.addEventListener('dblclick',e=>{e.preventDefault();e.stopPropagation();const p=window.iiIconPosition(item,key);save(axis==='x'?0:p.x,axis==='y'?0:p.y);});
    frame.append(input);
  }
  // Drag the actual picture only; the representative-number badge stays clickable.
  if(item){
    preview.classList.add('ii-position-draggable');
    let drag=null;
    preview.addEventListener('pointerdown',e=>{
      if(e.button!==0||e.target.closest('button,input')||!isCurrentInspectorAction(item))return;
      const p=window.iiIconPosition(item,key),r=preview.getBoundingClientRect();if(!r.width||!r.height)return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:p,w:r.width,h:r.height};
      preview.setPointerCapture(e.pointerId);e.preventDefault();e.stopPropagation();
    });
    preview.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;save(drag.start.x+(e.clientX-drag.x)*196/drag.w,drag.start.y+(e.clientY-drag.y)*196/drag.h);});
    for(const event of ['pointerup','pointercancel','lostpointercapture'])preview.addEventListener(event,e=>{if(drag?.id===e.pointerId)drag=null;});
  }
  preview._iiRefreshPosition=setVisual;
  if(item){const visual=item.type==='ha-toggle'?window.iconLabHAVisual(item,key==='second'):key==='default'?item:resolveStateTitle(item,key==='second');setVisual(visual);}else refresh();return frame;
}
function bindKeyBackgroundControl(preview,item,key){
  if(!preview||state.selected>=13)return;
  const signal=inspectorListener.signal,control=document.createElement('span');
  control.className='key-background-control';
  const toggle=document.createElement('input'),trigger=document.createElement('button');
  toggle.type='checkbox';trigger.type='button';toggle.className='key-background-toggle';trigger.className='key-background-trigger ii-key-palette';trigger.innerHTML=II_KEY_COLOR_ICON;
  trigger.setAttribute('aria-label','단추 배경색');toggle.setAttribute('aria-label','단추 배경색 사용');
  if(window.iiIconScaleAllowed(item,state.selected)){control.append(...iiIconScaleControls(item,key));control._iiPositionTarget={item,key};}
  control.append(toggle,trigger);preview.append(control);
  const get=()=>item.settings?.keyBackgrounds?.[key]||(item.type==='multi-switch'?item.settings?.keyBackgrounds?.default:null)||{enabled:false,color:'#08090c'};
  const refresh=()=>{const value=get();window.IIColor.set(trigger,value.color);toggle.checked=value.enabled===true;toggle.title=value.enabled===true?'단추 배경색 끄기':'단추 배경색 켜기';};
  const save=next=>{
    item.settings??={};item.settings.keyBackgrounds??={};
    item.settings.keyBackgrounds[key]={...get(),...next};refresh();persistInspectorChange();renderGrid();refreshTitlePreview(item);
  };
  refresh();
  control.addEventListener('pointerdown',event=>event.stopPropagation());
  toggle.addEventListener('click',event=>event.stopPropagation());
  toggle.addEventListener('change',event=>{event.stopPropagation();save({enabled:toggle.checked});});
  trigger.addEventListener('click',async event=>{
    event.stopPropagation();
    const chosen=await window.IIColor.choose(trigger);
    if(chosen!==null&&!signal.aborted&&trigger.isConnected)save({color:chosen,enabled:true});
  });
}
function iiKeyPreviewCell(preview){
  if(preview.parentElement?.classList.contains('ii-key-preview-cell'))return preview.parentElement;
  const cell=document.createElement('div');cell.className='ii-key-preview-cell';
  const control=preview.querySelector(':scope > .key-background-control');
  const target=control?._iiPositionTarget;
  const placeholder=!control&&!!preview.querySelector(':scope > .key-background-trigger:disabled');
  cell.append(target||placeholder?iiIconPositionControls(preview,target?.item||null,target?.key||'default'):preview);
  if(control){
    const toggle=control.querySelector('.key-background-toggle'),label=document.createElement('label'),caption=document.createElement('span');
    label.className='ii-key-background-label';caption.textContent='배경색';label.append(toggle,caption);control.insertBefore(label,control.querySelector('.key-background-trigger'));
    cell.append(control);
  }else{
    const palette=preview.querySelector(':scope > .key-background-trigger');
    if(palette){
      const row=document.createElement('span'),label=document.createElement('label'),toggle=document.createElement('input'),caption=document.createElement('span');
      row.className='key-background-control';label.className='ii-key-background-label';toggle.type='checkbox';toggle.disabled=true;toggle.className='key-background-toggle';toggle.setAttribute('aria-label','단추 배경색 사용');caption.textContent='배경색';label.append(toggle,caption);row.append(...iiIconScaleControls(null,'default'),label,palette);cell.append(row);
    }
  }
  return cell;
}`);
 for(const [before,after] of [
   ['card.append(heading,titleRow,image,buttons);','card.append(heading,titleRow,iiKeyPreviewCell(image),buttons);'],
   ['down.append(label,row,preview,controls);','down.append(label,row,iiKeyPreviewCell(preview),controls);'],
   ['group.append(image,buttons);','group.append(iiKeyPreviewCell(image),buttons);'],
   ['card.append(preview,buttons);','card.append(iiKeyPreviewCell(preview),buttons);'],
   ['card.append(heading,image,buttons);','card.append(heading,iiKeyPreviewCell(image),buttons);'],
   ['card.append(heading,titleLine,line,image,buttons);','card.append(heading,titleLine,line,iiKeyPreviewCell(image),buttons);'],
   ['down.card.append(down.heading,downTitle,downNumber,down.image,down.buttons);','down.card.append(down.heading,downTitle,downNumber,iiKeyPreviewCell(down.image),down.buttons);']
 ])replace(before,after);
 replace("node.matches('.key-background-trigger,.press-image-number')","node.matches('.key-background-control,.key-background-trigger,.press-image-number')");
 replace("palette.innerHTML=PALETTE_ICON;palette.disabled=true;","palette.classList.add('ii-key-palette');palette.innerHTML=II_KEY_COLOR_ICON;palette.disabled=true;");
 for(const [id,label] of [['title-color','글꼴 색상'],['outline-color','외곽선 색상'],['title-background-color','제목 배경색']]){
   replace('<input id="'+id+'" type="color" aria-label="'+label+'">','<button type="button" id="'+id+'" class="ii-color-swatch" aria-label="'+label+'"></button>');
   const tag=new RegExp('<button type="button" id="'+id+'-palette"[^>]*>[^<]*</button>');
   if(!tag.test(s))throw Error('II color markup '+id);s=s.replace(tag,'');
 }
 replace('<div id="title-palette" class="title-palette" hidden>${sharedPaletteMarkup(\'title-palette\',\'글자 색상\')}</div>','');
 replace("lookup('title-background-color').value=validPaletteColor(style.backgroundColor)?style.backgroundColor:'#000000';","window.IIColor.set(lookup('title-background-color'),validPaletteColor(style.backgroundColor)?style.backgroundColor:'#000000');");
 replace("lookup('title-color').value=style.color;","window.IIColor.set(lookup('title-color'),style.color);");
 replace("lookup('outline-color').value=style.outlineColor;","window.IIColor.set(lookup('outline-color'),style.outlineColor);");
 span('  // The same palette and saved colors','  syncTitleBackgroundInputs(style,$);',`  const colorFields=[["title-color","color"],["outline-color","outlineColor"],["title-background-color","backgroundColor"]];
  const signal=inspectorListener.signal;
  colorFields.forEach(([id,field])=>{
    const color=$(id);window.IIColor.set(color,style[field]??DEFAULT_TITLE_STYLE[field]);
    color.addEventListener("input",()=>{if(validPaletteColor(color.value)){window.IIColor.set(color,color.value);save(field,color.value);}});
    color.addEventListener('click',async event=>{
      event.stopPropagation();const targetStyle=style;
      const chosen=await window.IIColor.choose(color);
      if(chosen!==null&&!signal.aborted&&color.isConnected&&targetStyle===style){
        window.IIColor.set(color,chosen);save(field,chosen);
      }
    });
  });`);
 replace('renderPresetOptions();palette.hidden=true;','renderPresetOptions();');
 replace('    if(palette)palette.hidden=true;','');
 replace('const closeTitlePopover=()=>{menu.hidden=true;palette.hidden=true;','const closeTitlePopover=()=>{menu.hidden=true;');
 replace('      palette.hidden=true;menu.hidden=true;','      menu.hidden=true;');
 if(/PALETTE_ICON|sharedPaletteMarkup|bindSharedColorPalette|type="color"|title-palette-open|activeKeyBackgroundClose/.test(s))throw Error('old color UI remains in prepared editor');
 return s;
};
