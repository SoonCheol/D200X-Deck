'use strict';
(function(root){
 function decode(uri){
  const m=/^data:image\/svg\+xml;base64,([A-Za-z0-9+/]+={0,2})$/i.exec(uri||'');if(!m)throw Error('Invalid SVG data URI');
  const bytes=Uint8Array.from(atob(m[1]),c=>c.charCodeAt(0));if(bytes.length>4194304)throw Error('SVG exceeds 4 MiB');
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/^\uFEFF/,'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
 }
 function prepare(uri,w=144,h=144){
  const doc=new DOMParser().parseFromString(decode(uri),'image/svg+xml'),err=doc.querySelector('parsererror');
  if(err)throw Error('SVG XML parse error: '+String(err.textContent||'').trim().slice(0,240));
  const svg=doc.documentElement;if(!svg||svg.localName.toLowerCase()!=='svg')throw Error('SVG root missing');
  if(!svg.hasAttribute('xmlns'))svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
  for(const el of [...doc.querySelectorAll('*')]){
   if(['script','foreignobject','iframe','object','embed'].includes(el.localName.toLowerCase())){el.remove();continue;}
   for(const a of [...el.attributes]){
    const n=a.name.toLowerCase(),v=a.value.trim();
    if(n.startsWith('on')||((n==='href'||n==='xlink:href')&&!v.startsWith('#')&&!/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(v))){el.removeAttribute(a.name);continue;}
    if(n==='style')el.setAttribute(a.name,v.replace(/@import\b[^;]*;?/gi,'').replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi,(all,q,target)=>target.trim().startsWith('#')?all:'none'));
   }
  }
  return new XMLSerializer().serializeToString(doc);
 }
 function create(uri,w,h){const url=URL.createObjectURL(new Blob([prepare(uri,w,h)],{type:'image/svg+xml;charset=utf-8'}));return {url,revoke:()=>URL.revokeObjectURL(url)};}
 root.DeckForgeSvg={prepare,create};
})(window);
