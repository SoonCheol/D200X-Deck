import UlanziApi from './sdk/libs/ulanziApi.js';
import { readFileSync } from 'node:fs';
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
 if(!instance){instance={kind:api.decodeContext(message.context).uuid.split('.').pop(),count:0,active:true,paused:false,phase:'idle',remaining:10,label:'설정 시험',down:0,up:0,pressedAt:null,holdText:'READY',lastTitle:null};instances.set(message.context,instance);}
 if(instance.kind==='settings'){applySettings(message.context,message.param);api.getSettings(message.context);}
 render(message.context,instance);
});
api.onSetActive(message=>{
 const instance=instances.get(message.context);
 if(!instance)return;
 instance.active=message.active===true;instance.pressedAt=null;instance.lastTitle=null;render(message.context,instance);
});
api.onRun(message=>{
 const instance=instances.get(message.context);
 if(!instance?.active)return;
 switch(instance.kind){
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
api.onClear(message=>{for(const item of message.param||[])instances.delete(item.context);});
api.onParamFromApp(m=>applySettings(m.context,m.param));
api.onParamFromPlugin(m=>applySettings(m.context,m.param));
api.onDidReceiveSettings(m=>applySettings(m.context,m.settings));
api.onKeyDown(m=>{const i=instances.get(m.context);if(!i?.active)return;
 if(i.kind==='down'){i.down++;render(m.context,i);}
 if(i.kind==='hold'&&i.pressedAt===null){i.pressedAt=now();i.holdText='HOLD';render(m.context,i);}
});
api.onKeyUp(m=>{const i=instances.get(m.context);if(!i?.active)return;
 if(i.kind==='up'){i.up++;render(m.context,i);}
 if(i.kind==='hold'&&i.pressedAt!==null){i.holdText=now()-i.pressedAt>=700?'LONG':'SHORT';i.pressedAt=null;render(m.context,i);}
});
const ticker=setInterval(()=>{for(const [context,i] of instances)if(i.active&&(i.kind==='clock'||i.kind==='timer'))render(context,i);},100);
api.onClose(()=>{clearInterval(ticker);instances.clear();});
api.connect('com.deckforge.reference.probe');
