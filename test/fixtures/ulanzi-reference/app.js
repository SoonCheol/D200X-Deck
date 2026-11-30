import UlanziApi from './sdk/libs/ulanziApi.js';
import { readFileSync } from 'node:fs';
const api=new UlanziApi(),instances=new Map();
const file=name=>new URL('./assets/'+name,import.meta.url);
const data=(name,mime)=>'data:'+mime+';base64,'+readFileSync(file(name)).toString('base64');
const png=['even.png','odd.png'].map(n=>data(n,'image/png'));
const gif=data('motion.gif','image/gif');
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
  case 'marquee': if(odd)api.setGifPathIcon(context,'./assets/marquee.gif');else api.setStateIcon(context,0);break;
 }
}
api.onAdd(message=>{
 let instance=instances.get(message.context);
 if(!instance){instance={kind:api.decodeContext(message.context).uuid.split('.').pop(),count:0,active:true};instances.set(message.context,instance);}
 render(message.context,instance);
});
api.onSetActive(message=>{
 const instance=instances.get(message.context);
 if(!instance)return;
 instance.active=message.active===true;render(message.context,instance);
});
api.onRun(message=>{
 const instance=instances.get(message.context);
 if(!instance?.active)return;
 instance.count++;render(message.context,instance);
});
api.onClear(message=>{for(const item of message.param||[])instances.delete(item.context);});
api.connect('com.deckforge.reference.probe');
