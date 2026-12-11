'use strict';
// Patches the isolated II build only. Existing source modules are not rewritten.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function once(s,a,b){const i=s.indexOf(a);if(i<0||s.indexOf(a,i+a.length)>=0)throw Error('Frontend API integration anchor missing: '+a.slice(0,110));return s.slice(0,i)+b+s.slice(i+a.length);}
module.exports=function stage(out){
 const dir=path.join(out,'frontend-api');fs.mkdirSync(dir);
 for(const n of ['server.cjs','editor.js'])fs.copyFileSync(path.join(__dirname,n),path.join(dir,n));
 const edit=(relative,fn)=>{const p=path.join(out,relative),s=fn(fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n'));if(/\.(?:cjs|js)$/.test(relative))new vm.Script(s,{filename:relative});fs.writeFileSync(p,s);};
 edit('editor/index.html',s=>once(s,'<script src="./device-sync.js" defer></script>','<script src="./device-sync.js" defer></script><script src="../frontend-api/editor.js" defer></script>'));
 edit('action-lab.js',s=>{
  s=once(s,"const physical=fromPress==='physical',initialScope=scope();","const physical=fromPress==='physical'||fromPress==='frontend',initialScope=scope();");
  s=once(s,"record={controller,gate:null,physical};","record={controller,gate:null,physical:fromPress==='physical'};");
  s=s.replaceAll("s.physical?'physical':true","s.physical==='frontend'?'frontend':s.physical?'physical':true");
  s=once(s," inspector:openExternalInspector,\n async preview"," inspector:openExternalInspector,\n async frontendKey(slot,item,phase,token){await externalTask;if(token!==externalToken||externalAt(state,slot)?.instanceId!==item.instanceId)return false;return window.deckBridge.frontendExternalKey(token,slot,item.instanceId,phase);},\n async preview");
  s=once(s,"let pressQueue=Promise.resolve();",`const frontendRecords=new Map(),frontendSDKDown=new Set(),frontendRevision=new Map();
let frontendGeneration=0;
const frontendRev=i=>frontendRevision.get(i)||0;
function frontendRecognizer(index){if(!frontendRecords.has(index))frontendRecords.set(index,makeRecognizer());return frontendRecords.get(index);}
async function frontendSDKEvent(index,pressed){
 const event=await window.deckBridge.labPress(index,pressed);
 if(event.slot!==index||event.pressed!==pressed)throw Error('SDK 입력 불일치');
 if(pressed)frontendSDKDown.add(index);else frontendSDKDown.delete(index);
}
window.iiFrontendCancel=()=>{
 ++frontendGeneration;for(const r of frontendRecords.values())r.cancelAll();
 physicalQueue=physicalQueue.then(async()=>{for(const index of [...frontendSDKDown])await frontendSDKEvent(index,false);}).catch(e=>status('프런트엔드 입력 취소 오류: '+String(e.message||e)));
};
window.iiFrontendPress=(index,phase)=>{
 const pressed=phase==='down',s=snapshot(index,'frontend'),gen=frontendGeneration,rev=frontendRev(index),r=frontendRecognizer(index);
 const current=()=>gen===frontendGeneration&&rev===frontendRev(index)&&!!s&&scope()===s.scope&&DeckCore.visibleActions(state)[index]===s.root&&!inspectorSession?.dirty&&JSON.stringify(s.root)===s.signature;
 if(phase==='cancel'){frontendRevision.set(index,rev+1);r.cancelAll();}
 physicalQueue=physicalQueue.then(async()=>{
  if(phase==='cancel'){if(frontendSDKDown.has(index))await frontendSDKEvent(index,false);return;}
  if(pressed&&!current())return;
  if(!pressed&&!frontendSDKDown.has(index))return;
  await frontendSDKEvent(index,pressed);
  if(!current()){r.cancelAll();if(pressed&&frontendSDKDown.has(index))await frontendSDKEvent(index,false);return;}
  r.input(index,pressed,s,times);
 }).catch(e=>{frontendSDKDown.delete(index);r.cancelAll();status('프런트엔드 입력 오류: '+String(e.message||e));});
 return physicalQueue;
};
let pressQueue=Promise.resolve();`);
  s=once(s,"recognizer.cancelAll();window.iconLabCancelPhysical();return {...times};","recognizer.cancelAll();window.iconLabCancelPhysical();window.iiFrontendCancel();return {...times};");
  return s;
 });
 edit('external/external-runtime.cjs',s=>{
  s=once(s,"const frames=new Map(),slots=new Set(),inspectors=new Map(),inspectorOpening=new Map();","const frames=new Map(),slots=new Set(),inspectors=new Map(),inspectorOpening=new Map(),frontendHeld=new Map();");
  s=once(s,"  page=token;serial++;frames.clear();slots.clear();output.clear();","  releaseFrontend();page=token;serial++;frames.clear();slots.clear();output.clear();");
  s=once(s,"  const handled=router.input(event,token);","  if(frontendHeld.has(h.slot))return true;\n  const handled=router.input(event,token);");
  s=once(s," function preview(slot,instanceId,gesture){",` function releaseFrontend(){for(const [slot,m] of frontendHeld){frontendHeld.delete(slot);if(router.active.get(slot)===m)try{routeHost.input(m.plugin,m.context,'keyup');}catch(e){log('frontend-plugin-release-error',{message:String(e.message||e)});}}}
 function frontendKey(token,slot,instanceId,phase){
  if(closed||token!==page||router.token!==token||!Number.isInteger(slot)||slot<0||slot>=13||!['down','up','cancel'].includes(phase))return false;
  const m=router.active.get(slot);if(!m||m.context.actionid!==instanceId)return false;
  if(phase==='down'){if(frontendHeld.has(slot))return true;if(router.held.has(slot))return false;frontendHeld.set(slot,m);try{routeHost.input(m.plugin,m.context,'keydown');routeHost.input(m.plugin,m.context,'run');}catch(e){frontendHeld.delete(slot);throw e;}return true;}
  if(frontendHeld.get(slot)!==m)return false;frontendHeld.delete(slot);routeHost.input(m.plugin,m.context,'keyup');return true;
 }
 function preview(slot,instanceId,gesture){`);
  s=once(s,"reconcile,compose,input,inspector,preview,readSettings,","reconcile,compose,input,inspector,preview,readSettings,frontendKey,");
  s=once(s,"async close(){if(closed)return;closed=true;","async close(){if(closed)return;releaseFrontend();closed=true;");
  return s;
 });
 for(const n of ['server.cjs','editor.js'])new vm.Script(fs.readFileSync(path.join(dir,n),'utf8'),{filename:n});
};
