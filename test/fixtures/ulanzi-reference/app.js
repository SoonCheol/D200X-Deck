import UlanziApi from './sdk/libs/ulanziApi.js';
import { readFileSync } from 'node:fs';
import { createServer,request } from 'node:http';
import { runSystem } from './system.js';
import { record,tick } from './dial-log.js';
const api=new UlanziApi(),instances=new Map();
const file=name=>new URL('./assets/'+name,import.meta.url);
const data=(name,mime)=>'data:'+mime+';base64,'+readFileSync(file(name)).toString('base64');
const png=['even.png','odd.png'].map(n=>data(n,'image/png'));
const gif=data('motion.gif','image/gif');
const now=()=>Date.now();
const pad=n=>String(n).padStart(2,'0');
const clockText=()=>{const t=new Date();return [t.getHours(),t.getMinutes(),t.getSeconds()].map(pad).join(':');};
const title=(context,i,value)=>{if(i.active&&i.lastTitle!==value){i.lastTitle=value;api.setTitle(context,value);}};
function updateTimer(i){if(i.phase==='running'&&now()>=i.deadline){i.phase='done';i.remaining=0;}}
function timerText(i){updateTimer(i);const n=i.phase==='running'?Math.max(0,Math.ceil((i.deadline-now())/1000)):i.remaining;return (i.phase==='paused'?'P ':i.phase==='done'?'END ':'')+pad(n);}
function applySettings(context,settings){const i=instances.get(context);if(!i||i.kind!=='settings'||typeof settings?.label!=='string')return;i.label=settings.label.slice(0,64);render(context,i);}
let globalCount=0,globalKnown=false,globalPending=false;
const httpServer=createServer((req,res)=>{if(req.method!=='GET'||req.url!=='/probe'){res.writeHead(404).end();return;}res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true}));});
httpServer.on('error',()=>{});httpServer.listen(0,'127.0.0.1');httpServer.unref();
function httpProbe(){return new Promise((resolve,reject)=>{const address=httpServer.address();if(!address){reject(Error('HTTP server not ready'));return;}const req=request({hostname:'127.0.0.1',port:address.port,path:'/probe',method:'GET'},res=>{let body='';res.setEncoding('utf8');res.on('data',chunk=>body+=chunk);res.on('error',reject);res.on('end',()=>{try{if(res.statusCode!==200||JSON.parse(body).ok!==true)throw Error('Invalid reply');resolve();}catch(e){reject(e);}});});req.on('error',reject);req.setTimeout(3000,()=>req.destroy(Error('Timeout')));req.end();});}
function asyncProbe(context,i,fn){if(i.busy)return;i.busy=true;i.result='WAIT';render(context,i);Promise.resolve().then(fn).then(()=>{i.result='OK';},()=>{i.result='ERR';}).finally(()=>{i.busy=false;if(instances.get(context)===i)render(context,i);});}
function refreshGlobal(){for(const [context,i] of instances)if(i.kind==='globalwrite'||i.kind==='globalread')render(context,i);}
const languages=['한글 시험','English','0123456789'];
function render(context,instance){
 if(!instance.active)return;
 const {kind,count}=instance,odd=count%2;
 switch(kind){
  case 'counter': api.setStateIcon(context,odd,String(count)); break;
  case 'titlecounter': api.setTitle(context,String(count)); break;
  case 'path': api.setPathIcon(context,'./assets/'+(odd?'odd':'even')+'.png'); break;
  case 'base64': api.setBaseDataIcon(context,png[odd]); break;
  case 'language': api.setTitle(context,languages[count%languages.length]); break;
  case 'gifpath': if(odd)api.setGifPathIcon(context,'./assets/motion.gif');else api.setStateIcon(context,0);break;
  case 'gifbase64': if(odd)api.setGifDataIcon(context,gif);else api.setStateIcon(context,0);break;
  case 'dial': {
   const at=tick(),layout={title:{text:instance.dialText},icon:{value:instance.dialOdd?'assets/odd.png':'assets/even.png'}};
   api.setFeedback(context,layout);
   record('feedback-request',{context,label:instance.dialText,icon:layout.icon.value,sdkCallMs:Math.round((tick()-at)*1000)/1000},at);break;
  }
  case 'volumeup': case 'volumedown': case 'mute': case 'launch': case 'http': case 'hotkey': case 'url': title(context,instance,instance.result); break;
  case 'globalwrite': case 'globalread': title(context,instance,globalPending?'WAIT':globalKnown?'G '+globalCount:'G ?'); break;
  case 'page': title(context,instance,'P '+count); break;
  case 'clock': title(context,instance,instance.paused?instance.frozen:clockText()); break;
  case 'timer': title(context,instance,timerText(instance)); break;
  case 'settings': title(context,instance,instance.label); break;
  case 'down': title(context,instance,'DOWN '+instance.down); break;
  case 'up': title(context,instance,'UP '+instance.up); break;
  case 'hold': title(context,instance,instance.holdText); break;
  case 'marquee': if(odd)api.setGifPathIcon(context,'./assets/marquee.gif');else api.setStateIcon(context,0);break;
 }
}
api.onAdd(message=>{
 let instance=instances.get(message.context);
 if(!instance){instance={kind:api.decodeContext(message.context).uuid.split('.').pop(),count:0,active:true,paused:false,phase:'idle',remaining:10,label:'설정 시험',down:0,up:0,pressedAt:null,holdText:'READY',lastTitle:null,dialText:'READY',dialCount:0,dialOdd:false,dialDownAt:null,result:'READY',busy:false};instances.set(message.context,instance);}
 if(instance.kind==='dial'){record('add',{context:message.context});api.setFeedbackLayout(message.context,'$UA1');}
 if(instance.kind==='globalwrite'||instance.kind==='globalread')api.getGlobalSettings(message.context);
 if(instance.kind==='settings'){applySettings(message.context,message.param);api.getSettings(message.context);}
 render(message.context,instance);
});
api.onSetActive(message=>{
 const instance=instances.get(message.context);
 if(!instance)return;
 instance.active=message.active===true;instance.pressedAt=null;instance.lastTitle=null;if(instance.kind==='dial'){instance.dialDownAt=null;record('active',{context:message.context,active:instance.active});if(instance.active)api.setFeedbackLayout(message.context,'$UA1');}render(message.context,instance);
});
api.onRun(message=>{
 const instance=instances.get(message.context);
 if(!instance?.active)return;
 switch(instance.kind){
  case 'dial': return;
  case 'volumeup': case 'volumedown': case 'mute': case 'launch': asyncProbe(message.context,instance,()=>runSystem(instance.kind));return;
  case 'http': asyncProbe(message.context,instance,httpProbe);return;
  case 'hotkey': api.hotkey('Ctrl+A');instance.result='SENT';break;
  case 'url': api.openUrl('https://example.com');instance.result='SENT';break;
  case 'globalwrite':
   if(!globalKnown||globalPending){api.getGlobalSettings(message.context);return;}
   globalPending=true;api.setGlobalSettings({probeCount:globalCount+1},message.context);refreshGlobal();api.getGlobalSettings(message.context);return;
  case 'globalread': api.getGlobalSettings(message.context);return;
  case 'clock': instance.paused=!instance.paused;if(instance.paused)instance.frozen=clockText();break;
  case 'timer':
   updateTimer(instance);
   if(instance.phase==='idle'){instance.phase='running';instance.deadline=now()+10000;}
   else if(instance.phase==='running'){instance.remaining=Math.max(1,Math.ceil((instance.deadline-now())/1000));instance.phase='paused';}
   else{instance.phase='idle';instance.remaining=10;}
   break;
  case 'settings': api.getSettings(message.context);break;
  case 'down': case 'up': case 'hold': return;
  default: instance.count++;
 }
 render(message.context,instance);
});
api.onClear(message=>{for(const item of message.param||[]){if(instances.get(item.context)?.kind==='dial')record('clear',{context:item.context});instances.delete(item.context);}});
api.onParamFromApp(m=>applySettings(m.context,m.param));
api.onParamFromPlugin(m=>applySettings(m.context,m.param));
api.onDidReceiveSettings(m=>applySettings(m.context,m.settings));
api.onDidReceiveGlobalSettings(m=>{const n=m.settings?.probeCount;globalCount=Number.isSafeInteger(n)&&n>=0?n:0;globalKnown=true;globalPending=false;refreshGlobal();});
function dialEvent(m,kind){const at=tick(),i=instances.get(m.context);if(!i||i.kind!=='dial')return;
 const fields={context:m.context,kind,active:i.active,cmd:m.cmd,rotateEvent:m.rotateEvent};
 if(!i.active){record('sdk-event-ignored',fields,at);return;}
 if(kind==='down'){fields.duplicateDown=i.dialDownAt!==null;if(i.dialDownAt===null)i.dialDownAt=at;}
 if(kind==='up'){fields.downUpMs=i.dialDownAt===null?null:Math.round((at-i.dialDownAt)*1000)/1000;i.dialDownAt=null;}
 if(kind==='hold-left'||kind==='hold-right')fields.sinceDownMs=i.dialDownAt===null?null:Math.round((at-i.dialDownAt)*1000)/1000;
 record('sdk-event',fields,at);
 if(kind==='left'||kind==='hold-left')i.dialCount--;if(kind==='right'||kind==='hold-right')i.dialCount++;
 const labels={left:'L',right:'R','hold-left':'HL','hold-right':'HR',down:'DOWN',up:'UP'};
 if(!Object.hasOwn(labels,kind))return;i.dialText=labels[kind]+' '+i.dialCount;i.dialOdd=!i.dialOdd;render(m.context,i);}
api.onDialDown(m=>dialEvent(m,'down'));api.onDialUp(m=>dialEvent(m,'up'));api.onDialRotate(m=>dialEvent(m,m.rotateEvent));
api.onKeyDown(m=>{const i=instances.get(m.context);if(!i?.active)return;
 if(i.kind==='down'){i.down++;render(m.context,i);}
 if(i.kind==='hold'&&i.pressedAt===null){i.pressedAt=now();i.holdText='HOLD';render(m.context,i);}
});
api.onKeyUp(m=>{const i=instances.get(m.context);if(!i?.active)return;
 if(i.kind==='up'){i.up++;render(m.context,i);}
 if(i.kind==='hold'&&i.pressedAt!==null){i.holdText=now()-i.pressedAt>=700?'LONG':'SHORT';i.pressedAt=null;render(m.context,i);}
});
const ticker=setInterval(()=>{for(const [context,i] of instances)if(i.active&&(i.kind==='clock'||i.kind==='timer'))render(context,i);},100);
api.onClose(()=>{record('session-close');clearInterval(ticker);httpServer.close();instances.clear();});
api.connect('com.deckforge.reference.probe');
// Observe only dial messages before the existing SDK message listener. Never modify the SDK or messages.
if(api.websocket?.prependListener)api.websocket.prependListener('message',raw=>{
 const at=tick();try{const m=JSON.parse(String(raw));if(m.uuid==='com.deckforge.reference.probe.dial'&&['dialdown','dialup','dialrotate'].includes(m.cmd))record('ws-receive',{context:api.encodeContext(m),cmd:m.cmd,rotateEvent:m.rotateEvent,code:m.code,cmdType:m.cmdType},at);}catch{}
});
