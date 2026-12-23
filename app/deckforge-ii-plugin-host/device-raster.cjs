'use strict';
// Chromium raster adapter; a single isolated canvas renderer, never opens HID.
// Callbacks are replaceable with the existing editor compositor on integration.
function createRasterWindow(BrowserWindow){
 let win=null,queue=Promise.resolve(),closed=false;
 const enqueue=fn=>{const task=queue.then(async()=>{if(closed)throw Error('Raster closed');if(!win){
  win=new BrowserWindow({show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  await win.loadFile(require('node:path').join(__dirname,'device-raster.html'));
  const caps=await win.webContents.executeJavaScript('({secure:isSecureContext,decoder:typeof ImageDecoder})');
  if(!caps.secure||caps.decoder!=='function'){win.destroy();win=null;throw Error('Raster WebCodecs unavailable: '+JSON.stringify(caps));}
 }return fn(win.webContents);});queue=task.catch(()=>{});return task;};
 const draw=String.raw`(canvas,image,title)=>{
  const ctx=canvas.getContext('2d',{willReadFrequently:true}),w=canvas.width,h=canvas.height;
  ctx.fillStyle='#08090c';ctx.fillRect(0,0,w,h);
  if(image){const iw=image.displayWidth||image.naturalWidth,ih=image.displayHeight||image.naturalHeight;if(!(Number.isFinite(iw)&&Number.isFinite(ih)&&iw>0&&ih>0))throw new Error('Invalid image dimensions: '+iw+'x'+ih);const s=Math.min(w/iw,h/ih);ctx.drawImage(image,(w-iw*s)/2,(h-ih*s)/2,iw*s,ih*s);}
  if(title){ctx.font='bold 28px "Malgun Gothic","Segoe UI",sans-serif';ctx.textAlign='center';ctx.textBaseline='bottom';ctx.lineJoin='round';ctx.lineWidth=3;ctx.strokeStyle='#000';ctx.fillStyle='#fff';ctx.strokeText(title,w/2,h-6,w-12);ctx.fillText(title,w/2,h-6,w-12);}
 }`;
 async function renderStatic(args){return enqueue(async w=>{const result=await w.executeJavaScript(`(async()=>{let prepared=null;try{const p=${JSON.stringify(args)},c=document.createElement('canvas');c.width=p.width;c.height=p.height;let i=null;if(p.image){let src=p.image;if(/^data:image\\/svg\\+xml;base64,/i.test(src)){prepared=window.DeckForgeSvg.create(src,p.width,p.height);src=prepared.url;}i=new Image();i.src=src;await new Promise((resolve,reject)=>{if(i.complete&&i.naturalWidth>0)return resolve();i.onload=resolve;i.onerror=()=>reject(Error('Image load failed'));});if(i.decode)try{await i.decode();}catch(e){if(!(i.complete&&i.naturalWidth>0&&i.naturalHeight>0))throw e;}}(${draw})(c,i,p.title);return {ok:true,png:c.toDataURL('image/png').split(',')[1]};}catch(e){return {ok:false,name:String(e?.name||'Error'),message:String(e?.message||e)};}finally{if(prepared)prepared.revoke();}})()`);if(!result?.ok)throw Error('Image rasterization '+(result?.name||'failed')+': '+(result?.message||'unknown error'));return result.png;});}
 function decodeGif(args,consume){return enqueue(async w=>{
  const id='__dfGifDecode';
  try{
   const result=await w.executeJavaScript(`(async()=>{try{const p=${JSON.stringify(args)},bytes=Uint8Array.from(atob(p.image.split(',')[1]),x=>x.charCodeAt(0)),d=new ImageDecoder({type:'image/gif',data:bytes});window.${id}={d,p};await d.tracks.ready;return {ok:true,count:d.tracks.selectedTrack.frameCount};}catch(e){return {ok:false,name:String(e?.name||'Error'),message:String(e?.message||e)};}})()`);
   if(!result?.ok)throw Error('GIF decode '+(result?.name||'failed')+': '+(result?.message||'unknown error'));
   const count=result.count;
   if(count!==args.frameCount)throw Error('Chromium GIF frame count mismatch');
   for(let index=0;index<count;index++){
    const result=await w.executeJavaScript(`(async()=>{try{const {d,p}=window.${id},f=await d.decode({frameIndex:${index}});try{const c=document.createElement('canvas');c.width=p.width;c.height=p.height;(${draw})(c,f.image,p.title);return {ok:true,rgba:Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data)};}finally{f.image.close();}}catch(e){return {ok:false,name:String(e?.name||'Error'),message:String(e?.message||e)};}})()`);
    if(!result?.ok)throw Error('GIF frame '+index+' '+(result?.name||'decode failed')+': '+(result?.message||'unknown error'));
    consume(Uint8Array.from(result.rgba));
   }
  }finally{await w.executeJavaScript(`(()=>{window.${id}?.d.close();delete window.${id};})()`).catch(()=>{});}
 });}
 return {renderStatic,decodeGif,close(){closed=true;if(win&&!win.isDestroyed())win.destroy();}};
}
module.exports={createRasterWindow};
