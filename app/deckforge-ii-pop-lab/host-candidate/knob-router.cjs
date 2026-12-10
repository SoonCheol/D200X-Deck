'use strict';
function createKnobRouter(){
 let active=null;
 const held=new Set(),drain=new Set();
 function cancel(reason='cancel'){
  if(!active)return false;
  const session=active;active=null;
  if(held.has(session.index))drain.add(session.index);
  session.cancel(reason);return true;
 }
 function begin(index,callbacks){
  if(![17,18,19].includes(index)||!callbacks||!['rotate','confirm','cancel'].every(k=>typeof callbacks[k]==='function'))return false;
  if(active||held.has(index)||drain.has(index))return false;
  active={index,...callbacks};return true;
 }
 function input(event){
  const index=Number(event?.index),state=Number(event?.state);
  if(![17,18,19].includes(index)||![0,1,2,3,4,5].includes(state))return false;
  if(state===1||state===4||state===5)held.add(index);
  if(state===0)held.delete(index);
  if(drain.has(index)){
   if(state===0)drain.delete(index);
   if(state===2||state===3){drain.delete(index);held.delete(index);return false;}
   return true;
  }
  const session=active;
  if(!session||session.index!==index)return false;
  if(state===2||state===3){session.rotate(state===3?1:-1);return true;}
  if(state===1){active=null;drain.add(index);session.confirm();return true;}
  if(state===4||state===5){cancel('unexpected-held-rotation');return true;}
  return true;
 }
 function reset(reason='disconnect'){
  try{cancel(reason);}finally{held.clear();drain.clear();}
 }
 return Object.freeze({begin,input,cancel,reset,get index(){return active?.index??null;}});
}
module.exports={createKnobRouter};
