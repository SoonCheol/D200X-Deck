'use strict';
// UI only: no DeckForge I compositor, no native SDK, no USB. Official SDK
// state messages supply the image and title; Chromium plays GIF bytes directly.
(()=>{
const cache=new WeakMap();
const artworkCache=new Map();
let githubTextMeasure;
window.iiMarqueeGeometry=(width,fontSize,textWidth)=>{
 if(!Number.isFinite(width)||!Number.isFinite(fontSize)||!Number.isFinite(textWidth)||width<=0||fontSize<=0||textWidth<=width)return null;
 const gap=Math.max(width*.45,Math.min(width*.85,width-fontSize*1.5));
 return {gap,distance:textWidth+gap};
};
function updateMarquee(label){
 const txt=label.querySelector('.ii-text');if(!txt)return;
 txt.getAnimations().forEach(a=>a.cancel());label.classList.remove('ii-marquee-running');delete txt.dataset.repeat;
 if(!label.classList.contains('ii-marquee')||label.hidden||!label.isConnected)return;
 const width=label.clientWidth,geometry=window.iiMarqueeGeometry(width,parseFloat(getComputedStyle(txt).fontSize),txt.getBoundingClientRect().width);
 if(!geometry)return;
 const speed=({1000:48,2000:32,3000:16}[label.dataset.speed]||48)*width/180;
 label.classList.add('ii-marquee-running');txt.dataset.repeat=txt.textContent;txt.style.setProperty('--ii-marquee-gap',geometry.gap+'px');
 txt.animate([{transform:'translateX(0px)'},{transform:'translateX(-'+geometry.distance+'px)'}],{duration:geometry.distance/speed*1000,iterations:Infinity,easing:'linear'});
}
function refreshMarquees(){document.querySelectorAll('.ii-label.ii-marquee').forEach(updateMarquee);}
window.addEventListener('resize',refreshMarquees);
document.fonts?.addEventListener?.('loadingdone',refreshMarquees);
function fitGitHubText(text,size){githubTextMeasure??=document.createElement('canvas').getContext('2d');githubTextMeasure.font='700 '+size+'px "DeckForge Pretendard",sans-serif';const width=githubTextMeasure.measureText(String(text||'')).width;return (size*Math.min(1,184/Math.max(1,width))/196*100)+'cqw';}
// Shared proportions for screen and physical key composition.
function haSensorLayout(count,title,style,valuesOnly=false){
 const hasTitle=style?.visible!==false&&!!String(title||'').trim();
 if(valuesOnly){
  const top=count>1?(hasTitle?.39:.45):.52,bottom=hasTitle?.22:(count>1?.12:.22);
  const step=(1-top-bottom)/Math.max(1,count);
  const valueSize=count>1?Math.min(.185,step*.95):Math.min(.21,step*.8);
  return {top,bottom,step,nameSize:0,valueSize};
 }
 const top=.06,bottom=hasTitle?.22:.04;
 const step=(1-top-bottom)/Math.max(1,count);
 return {top,bottom,step,nameSize:Math.min(.143,step*.42),valueSize:Math.min(.173,step*.45)};
}
window.iiHASensorLayout=haSensorLayout;
// Shared geometry: automatically resolved Fusion artwork only; preserve explicit user images.
window.iiFusionArtworkLayout=item=>{
 if(item?.fusionCommandArtwork!==true||item.icon?.kind!=='file')return {scale:1,offset:0};
 const custom=[...Object.values(item.settings?.keyPressIcons||{}),...Object.values(item.settings?.sdkStateIcons||{})];
 if(custom.some(icon=>icon?.kind==='file'&&icon.value===item.icon.value))return {scale:1,offset:0};
 const style=item.titleStyle||{},visible=style.visible!==false&&!!String(item.title||'').trim();
 return {scale:.85,offset:visible?(style.align==='top'?.04:style.align==='middle'?0:-.04):0};
};
// Ordinary titled keys use a fixed 45px title band plus 5px bottom gap,
 // in the 196px logical image. Never shrink further for large/multiline titles.
 window.iiIconScalePercent=(item,key='default')=>{const v=item?.settings?.iconScales?.[key];return Number.isInteger(v)?Math.max(50,Math.min(150,v)):100;};
 window.iiIconScaleAllowed=(item,index)=>!!item&&Number.isInteger(index)&&index>=0&&index<13&&!['sd-plugin','wide-display','folder-back','press-empty'].includes(item.type)&&!String(item.type||'').startsWith('fusion')&&!item.settings?.runtime&&!item.fusionCommandArtwork&&!item.marqueeDiagnostic;
 window.iiIconPosition=(item,key='default')=>{const p=item?.settings?.iconPositions?.[key];const axis=(n,limit)=>Number.isInteger(n)?Math.max(-limit,Math.min(limit,n)):0;return {x:axis(p?.x,98),y:axis(p?.y,123)};};
 window.iiIconRenderPosition=(item,index)=>{if(!window.iiIconScaleAllowed(item,index))return {x:0,y:0};const p=item.iconPosition||window.iiIconPosition(item);const axis=n=>Number.isInteger(n)?n:0;const base=window.iiIconTitleLayout(item,index)?.centerY||98;return {x:Math.max(-98,Math.min(98,axis(p.x))),y:Math.max(-base,Math.min(196-base,axis(p.y)))};};
 window.iiIconScaleFactor=(item,index)=>{if(!window.iiIconScaleAllowed(item,index))return 1;const value=item.iconScale;return (Number.isInteger(value)?Math.max(50,Math.min(150,value)):window.iiIconScalePercent(item))/100;};
 const titleKeyLayout=Object.freeze({edge:196,band:45,bottom:5,topInset:4});
 window.iiTitleKeyLayout=titleKeyLayout;
 window.iiIconTitleLayout=(item,index)=>{
  if(!item||index===13||item.type==='wide-display'||item.type==='folder-back'||
     item.type==='indicator'||item.type==='sd-plugin'||item.type==='press-empty'||
     String(item.type||'').startsWith('fusion')||item.fusionCommandArtwork||
     item.settings?.runtime||item.sensorDisplay||item.sensorOverlay||item.haRows?.length||
     item.ghDisplay||item.marqueeDiagnostic)return null;
  if(!window.iiIconScaleAllowed(item,index))return null;
  const style=item.titleStyle||{},align=({left:'bottom',center:'middle',right:'top'})[style.align]||style.align||'bottom';
  if(style.visible===false||!String(item.title||'').trim())return null;
  const centerY=align==='top'?123:align==='middle'?98:73;
  return {centerY,top:centerY-73,height:146};
 };
 window.iiTitleReserve=(item,index)=>window.iiIconTitleLayout(item,index)?.centerY===73?50:0;
 const dataFor=async v=>{
 if(v?.icon?.kind==='file'&&/^data:image\/(?:png|gif|jpeg|webp);base64,/.test(v.icon.value))return v.icon.value;
 // Built-in SDK output accepts raster bytes only. External SVGs bypass it.
 if(v?.icon?.kind==='file'&&/^data:image\/svg\+xml;base64,/.test(v.icon.value)){
  let prepared=null;try{prepared=window.DeckForgeSvg?.create(v.icon.value,196,196)||null;const image=new Image();image.src=prepared?.url||v.icon.value;await new Promise((resolve,reject)=>{if(image.complete&&image.naturalWidth>0)return resolve();image.onload=resolve;image.onerror=()=>reject(Error('SVG image load failed'));});const c=document.createElement('canvas');c.width=c.height=196;const scale=Math.min(196/image.naturalWidth,196/image.naturalHeight),w=image.naturalWidth*scale,h=image.naturalHeight*scale;c.getContext('2d').drawImage(image,(196-w)/2,(196-h)/2,w,h);return c.toDataURL('image/png');}catch(error){console.warn('SVG preview failed',error);}finally{prepared?.revoke();}
 }
 const art=!v?.icon?.glyph&&window.D200XPanelIcons?.keyArtwork(v?.type);
 if(v?.sensorDisplay&&!v.icon){const c=document.createElement('canvas');c.width=c.height=196;return c.toDataURL('image/png');}
 if(art){if(!artworkCache.has(art))artworkCache.set(art,new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=196;canvas.getContext('2d').drawImage(image,22,22,152,152);resolve(canvas.toDataURL('image/png'));};image.onerror=reject;image.src=art;}));try{return await artworkCache.get(art);}catch{artworkCache.delete(art);}}
 const c=document.createElement('canvas');c.width=c.height=196;const ctx=c.getContext('2d');
 ctx.fillStyle='#dce8f5';ctx.font='bold 100px "Segoe UI",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillText(v?.icon?.glyph||'◆',98,91);return c.toDataURL('image/png');
};
const log=record=>window.deckBridge.labLog(record).catch(()=>{});
window.d200xActionStatus=message=>log({event:'status',message:String(message)});
function makeLayer(host){
 let layer=host.querySelector(':scope > .ii-visual');if(layer)return layer;
 for(const el of Array.from(host.childNodes))if(!(el.nodeType===1&&el.matches('.key-background-control,.key-background-trigger,.press-image-number,.deck-key-press-number')))el.remove();
 layer=document.createElement('div');layer.className='ii-visual';
 const img=document.createElement('img');img.alt='';img.className='ii-image';
 const title=document.createElement('div');title.className='ii-label';const txt=document.createElement('span');txt.className='ii-text';title.append(txt);
 const sensor=document.createElement('div');sensor.className='ii-ha-readings';layer.append(img,sensor,title);host.prepend(layer);return layer;
}
function paint(host,layer,p,data,text,type,started){
 const img=layer.querySelector('.ii-image'),label=layer.querySelector('.ii-label'),txt=layer.querySelector('.ii-text');
 if(img.getAttribute('data-render-source')!==data){
  if(img._deckForgeSvgUrl){URL.revokeObjectURL(img._deckForgeSvgUrl);img._deckForgeSvgUrl=null;}
  img.setAttribute('data-render-source',data);
  img.onload=()=>{if(type!==undefined)log({event:'image-loaded',slot:p.slot,type,ms:performance.now()-started,width:img.naturalWidth,height:img.naturalHeight});};
  img.onerror=()=>log({event:'image-error',slot:p.slot,type});
  if(/^data:image\/svg\+xml;base64,/i.test(data)&&window.DeckForgeSvg){try{const prepared=window.DeckForgeSvg.create(data,196,196);img._deckForgeSvgUrl=prepared.url;img.dataset.renderSource=data;img.src=prepared.url;}catch(error){log({event:'external-svg-error',slot:p.slot,message:String(error?.message||error)});img.removeAttribute('src');img.removeAttribute('data-render-source');}}
  else{img.removeAttribute('data-render-source');img.src=data;}
 }
 img.hidden=p.haValuesOnly===true;label.style.bottom='';
 const rows=p.haRows||[],sensorLayout=haSensorLayout(rows.length,p.text,p.style,p.haValuesOnly===true);
 const geometry=p.artworkLayout||{scale:1,offset:0},reserve=text?p.titleReserve||0:0,layout=p.iconTitleLayout;
 const factor=p.iconScale||1,position=p.iconPosition||{x:0,y:0},moved=!!(position.x||position.y);
 img.style.inset='auto';
 if(p.haValuesOnly&&sensorLayout.icon){
  const box=sensorLayout.icon,centerX=box.left+box.width/2,centerY=box.top+box.height/2;
  const left=.5+(centerX-.5)*factor+position.x/196-box.width*factor/2;
  const top=.5+(centerY-.5)*factor+position.y/196-box.height*factor/2;
  img.style.width=box.width*factor*100+'%';img.style.height=box.height*factor*100+'%';
  img.style.left=left*100+'%';img.style.top=top*100+'%';img.style.transform='';img.style.clipPath='';
 }else{
  if(layout){
   img.style.width='100%';img.style.height=(layout.height/196*100)+'%';
   img.style.left='0%';img.style.top=(layout.top/196*100)+'%';
  }else{
   img.style.width=img.style.height=(geometry.scale*100)+'%';
   img.style.left=((1-geometry.scale)*50)+'%';img.style.top=((1-geometry.scale)*50+geometry.offset*100)+'%';
  }
  // Offsets are in the 196px device coordinate system, not the CSS preview size.
  if(moved){
   img.style.left=(parseFloat(img.style.left)+position.x/196*100)+'%';
   img.style.top=(parseFloat(img.style.top)+position.y/196*100)+'%';
  }
  img.style.transform=factor===1?'':'scale('+factor+')';
  img.style.clipPath=!moved&&factor>1?'inset('+((1-1/factor)*50)+'%)':'';
 }
 // Keep the lower edge anchored; allow larger titles to extend upwards over art.
 label.style.bottom=reserve?(titleKeyLayout.bottom/titleKeyLayout.edge*100)+'%':'';
 label.style.lineHeight=reserve?'1.13':'';
 layer.style.backgroundColor=p.background?.enabled?p.background.color:'#08090c';
 const readings=layer.querySelector('.ii-ha-readings');readings.replaceChildren();
 layer.classList.toggle('ii-ha-sensor-live',rows.length>0);
 readings.classList.toggle('ii-ha-values-only',p.haValuesOnly===true);
 readings.style.transform=p.haValuesOnly?'translate('+((Number(position.x)||0)/196*100)+'cqw,'+((Number(position.y)||0)/196*100)+'cqw) scale('+factor+')':'';
 readings.style.transformOrigin='center center';
 if(rows.length){
  readings.style.top=sensorLayout.top*100+'%';readings.style.bottom=sensorLayout.bottom*100+'%';
  readings.style.setProperty('--ii-sensor-name-size',sensorLayout.nameSize*100+'cqw');
  readings.style.setProperty('--ii-sensor-value-size',sensorLayout.valueSize*100+'cqw');
 }else{readings.style.top='';readings.style.bottom='';}
 for(const row of rows){const line=document.createElement('div'),value=document.createElement('strong');value.textContent=row.value;if(p.haValuesOnly){line.append(value);}else{const name=document.createElement('span');name.textContent=row.name;line.append(name,value);}readings.append(line);}
 readings.hidden=!rows.length;readings.style.fontSize='';
 layer.dataset.haState=p.haState||'';layer.classList.toggle('ii-fusion-offline',!!p.fusionOffline);layer.classList.toggle('ii-github-live',!!p.ghDisplay);
 readings.classList.toggle('ii-github-progress',Number.isFinite(p.ghDisplay?.progress));
 if(p.ghDisplay){const d=p.ghDisplay;readings.hidden=false;const a=document.createElement('strong'),b=document.createElement('strong');a.textContent=d.status;a.title=d.detail||d.status;a.style.color=d.color;a.style.fontSize=fitGitHubText(a.textContent,35);b.textContent=d.number;b.style.fontSize=fitGitHubText(b.textContent,32);readings.replaceChildren(a,b);if(Number.isFinite(d.progress)){const bar=document.createElement('div'),fill=document.createElement('span');bar.className='ii-gh-progress-track';bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','표시된 실행 단계 완료 비율');bar.setAttribute('aria-valuenow',String(Math.round(100*d.progress)));bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');fill.style.width=(100*d.progress)+'%';fill.style.backgroundColor=d.color;bar.append(fill);readings.append(bar);}}
 const style=p.style;
 label.style.color=style.color||'#ffffff';label.style.fontFamily=!style.family||style.family==='default'||style.family==='DeckForge Pretendard'?'"DeckForge Pretendard",sans-serif':style.family;
 label.style.fontSize=(Number(style.size||12)*100/72)+'cqw';label.style.fontWeight=style.bold?'700':'400';
 // Screen-only title treatment. Do not invent extra Ulanzi state fields or
 // bake any text into the GIF. Background alpha does not affect text alpha.
 label.style.fontStyle=style.italic===true?'italic':'normal';
 txt.style.textDecorationLine=style.underline===true?'underline':'none';
 const outline={none:0,thin:1/16,medium:1/10,thick:1/6}[style.outlineWidth||'thin']??1/16;
 txt.style.webkitTextStrokeWidth=outline+'em';
 txt.style.webkitTextStrokeColor=/^#[0-9a-f]{6}$/i.test(style.outlineColor||'')?style.outlineColor:'#000000';
 txt.style.paintOrder='stroke fill';
 const color=/^#[0-9a-f]{6}$/i.test(style.backgroundColor||'')?style.backgroundColor:'#000000';
 const alpha=Number.isFinite(style.backgroundOpacity)?Math.max(0,Math.min(100,style.backgroundOpacity))/100:0.65;
 const bg='rgba('+[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)).join(',')+','+alpha+')';
 label.classList.toggle('ii-title-bg',style.backgroundEnabled===true);
 label.style.setProperty('--ii-title-bg',bg);
 label.dataset.align=style.align||'bottom';label.style.top=layout?.centerY===123?(5+titleKeyLayout.topInset/titleKeyLayout.edge*100)+'%':'';label.hidden=!text;
 const normalized=String(text||'').replace(/<br\s*\/?>/gi,'\n');
 const displayed=style.marquee===true?normalized.replace(/\r?\n/g,' '):normalized;
 const labelKey=JSON.stringify([normalized,style.family,style.size,style.bold,style.italic,style.marquee,style.marqueeSpeed]);
 if(label.dataset.signature!==labelKey){
  label.dataset.signature=labelKey;txt.textContent=displayed;
  label.classList.toggle('ii-marquee',style.marquee===true);label.dataset.speed=String(style.marqueeSpeed||1000);
  updateMarquee(label);
  if(style.marquee===true)requestAnimationFrame(()=>{if(txt.isConnected&&label.dataset.signature===labelKey&&!label.classList.contains('ii-marquee-running'))updateMarquee(label);});
 }
 if(type!==undefined){layer.dataset.sdkType=String(type);requestAnimationFrame(()=>{if(layer.isConnected)log({event:'screen-commit',slot:p.slot,type,ms:performance.now()-started});});}
}
const revisions=new WeakMap();
window.iconLabClear=host=>{revisions.set(host,(revisions.get(host)||0)+1);const c=cache.get(host);if(c){c.next=null;c.last=null;}const layer=host.querySelector(':scope > .ii-visual');for(const img of layer?.querySelectorAll('img')||[])if(img._deckForgeSvgUrl){URL.revokeObjectURL(img._deckForgeSvgUrl);img._deckForgeSvgUrl=null;}layer?.remove();};
window.iconLabPaint=async(host,v,slot,send)=>{
 if(!host||!v)return;
 host._iiRefreshPosition?.(v);
 // The external host already resolves image state and title. Do not send
 // these frames through the separate built-in SDK visual round trip.
 if(['ulanzi-original','elgato-original'].includes(v.settings?.runtime)){
  revisions.set(host,(revisions.get(host)||0)+1);const pending=cache.get(host);if(pending){pending.next=null;pending.last=null;}
  const layer=makeLayer(host),image=layer.querySelector('.ii-image'),label=layer.querySelector('.ii-label');
  const data=v.icon?.kind==='file'&&/^data:image\/(?:png|gif|jpeg|webp|svg\+xml);base64,/.test(v.icon.value)?v.icon.value:'';
  if(data){
   if(image.dataset.renderSource!==data||image.getAttribute('src')!==(image._deckForgeSvgUrl||data)){
    if(image._deckForgeSvgUrl){URL.revokeObjectURL(image._deckForgeSvgUrl);image._deckForgeSvgUrl=null;}
    image.dataset.renderSource=data;
    if(/^data:image\/svg\+xml;base64,/i.test(data)&&window.DeckForgeSvg){
     try{const prepared=window.DeckForgeSvg.create(data,196,196);image._deckForgeSvgUrl=prepared.url;image.src=prepared.url;}
     catch(error){log({event:'external-svg-error',slot,message:String(error?.message||error)});image.removeAttribute('src');image.removeAttribute('data-render-source');}
    }else image.src=data;
   }
   image.hidden=false;
  }else{if(image._deckForgeSvgUrl){URL.revokeObjectURL(image._deckForgeSvgUrl);image._deckForgeSvgUrl=null;}image.removeAttribute('src');image.removeAttribute('data-render-source');image.hidden=true;}
  image.style.cssText='inset:0;width:100%;height:100%;object-fit:contain';
  const title=v.titleStyle?.visible===false?'':String(v.title||'');
  const txt=label.querySelector('.ii-text');txt.getAnimations().forEach(a=>a.cancel());delete txt.dataset.repeat;delete label.dataset.signature;
  label.className='ii-label';label.dataset.align='bottom';label.style.cssText='color:#fff;font-family:Malgun Gothic,Segoe UI,sans-serif;font-weight:700;font-size:14.2857cqw;line-height:1.08;bottom:3.0612%';
  txt.style.cssText='-webkit-text-stroke:0.75px #000;paint-order:stroke fill';txt.textContent=title;label.hidden=!title;
  layer.style.backgroundColor='#08090c';layer.querySelector('.ii-ha-readings').hidden=true;layer.dataset.haState='';layer.classList.remove('ii-ha-sensor-live','ii-github-live','ii-fusion-offline');delete layer.dataset.indicatorNumber;delete layer.dataset.sdkType;
  return;
 }
 if(v.type==='indicator'&&window.prepareDeckKeyImage){
  const rev=(revisions.get(host)||0)+1;revisions.set(host,rev);
  const layer=makeLayer(host),img=layer.querySelector('.ii-image');
  layer.querySelector('.ii-label').hidden=true;layer.querySelector('.ii-ha-readings').hidden=true;
  layer.dataset.haState='';layer.classList.remove('ii-ha-sensor-live','ii-github-live','ii-fusion-offline');
  try{const png=await window.prepareDeckKeyImage(v,slot).render();if(revisions.get(host)!==rev||!layer.isConnected)return;
   if(img._deckForgeSvgUrl){URL.revokeObjectURL(img._deckForgeSvgUrl);img._deckForgeSvgUrl=null;}img.removeAttribute('data-render-source');img.hidden=false;img.style.cssText='inset:0;width:100%;height:100%;object-fit:contain';img.src='data:image/png;base64,'+png;layer.dataset.indicatorNumber=String(v.indicatorNumber??'');layer.dataset.sdkType='1';
  }catch(e){window.d200xActionStatus(String(e));}return;
 }
 const rev=(revisions.get(host)||0)+1;revisions.set(host,rev);
 await document.fonts?.ready;
 if(revisions.get(host)!==rev)return;
 const layer=makeLayer(host),originalStyle=v.titleStyle||{},style=originalStyle.marquee===true&&window.iiMarqueeBlocked?.(v,slot)?{...originalStyle,marquee:false}:originalStyle,data=await dataFor(v),text=style.visible===false?'':String(v.title||'');
 delete layer.dataset.indicatorNumber;
 if(revisions.get(host)!==rev||!layer.isConnected)return;
 const p={slot,data,text,style,...(v.type==='github-multi'?{multiGitHubTitle:true}:{}),haRows:v.haRows,haValuesOnly:v.haValuesOnly===true,haState:v.haState,ghDisplay:v.ghDisplay,fusionOffline:v.fusionOffline,artworkLayout:window.iiFusionArtworkLayout(v),titleReserve:window.iiTitleReserve(v,slot),iconTitleLayout:window.iiIconTitleLayout(v,slot),iconScale:window.iiIconScaleFactor(v,slot),iconPosition:window.iiIconRenderPosition(v,slot),background:v.keyBackground||v.settings?.keyBackgrounds?.default,marquee:style.marquee===true,
 font:{Align:style.align==='middle'?'center':style.align||'bottom',Color:parseInt((style.color||'#ffffff').slice(1),16),FontName:style.family||'default',ShowTitle:style.visible!==false,Size:Number(style.size)||12,Weight:style.bold?80:50}};
 const sig=JSON.stringify(p);
 if(!send){paint(host,layer,p,data,text,undefined,performance.now());return;}
 let c=cache.get(host);if(!c){c={active:false,last:null,next:null};cache.set(host,c);}
 if((c.last===sig&&!c.active)||c.next?.sig===sig)return;
 c.next={p,sig,layer,started:performance.now()};
 const drain=async()=>{
  if(c.active)return;c.active=true;
  while(c.next){
   const q=c.next;c.next=null;
   if(q.sig===c.last)continue;
   try{
    const {multiGitHubTitle,titleReserve,iconTitleLayout,...output}=q.p;const msg=await window.deckBridge.labOutput(output);
    if(!c.next&&host.isConnected&&q.layer.isConnected){paint(host,q.layer,q.p,msg.type===3?msg.gifdata:msg.data,q.p.multiGitHubTitle?q.p.text:msg.showtext?msg.textData:'',msg.type,q.started);c.last=q.sig;}else c.last=null;
   }catch(e){window.d200xActionStatus(String(e));c.last=null;}
  }
  c.active=false;
 };void drain();
};
window.iconLabReady=()=>{
 const status=document.getElementById('deck-status');status.title='USB 미연결 · 설정에서 장치 연결';status.setAttribute('aria-label','USB 미연결');
 document.addEventListener('input',e=>{if(e.target.closest('#inspector'))log({event:'edit',slot:state.selected,control:e.target.id||e.target.className});},true);
};
})();
