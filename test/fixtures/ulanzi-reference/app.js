import UlanziApi from './sdk/libs/ulanziApi.js';
// Use the official SDK unchanged. No DeckForge-only API or device access.
const api=new UlanziApi(),instances=new Map();
const render=(context,instance)=>{if(instance.active)api.setStateIcon(context,instance.count%2,String(instance.count));};
api.onAdd(message=>{
 let instance=instances.get(message.context);
 if(!instance){instance={count:0,active:true};instances.set(message.context,instance);}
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
