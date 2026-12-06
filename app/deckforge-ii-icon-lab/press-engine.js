'use strict';
// Shared recognition only; SDK and Windows action execution stay separate.
(function(root){
 function create({schedule=setTimeout,cancel=clearTimeout,now=()=>performance.now(),current,fire}){
  const records=new Map();
  const clear=r=>{if(r.holdTimer!=null)cancel(r.holdTimer);if(r.singleTimer!=null)cancel(r.singleTimer);records.delete(r.key);};
  const valid=r=>records.get(r.key)===r&&current(r.snapshot);
  const emit=(r,slot)=>{if(valid(r))fire(r.snapshot,slot);};
  function input(key,pressed,snapshot,times){
   let r=records.get(key);
   if(r&&!valid(r)){clear(r);r=null;}
   if(pressed){
    if(r?.down)return;
    if(r?.waiting){
     if(now()-r.releasedAt<=r.doubleMs){cancel(r.singleTimer);r.singleTimer=null;r.waiting=false;r.down=true;r.fired=true;emit(r,'double');return;}
     emit(r,'single');clear(r);r=null;
    }
    if(!snapshot||!current(snapshot))return;
    r={key,snapshot,down:true,waiting:false,fired:false,holdTimer:null,singleTimer:null,doubleMs:times.doubleMs,holdMs:times.holdMs};
    records.set(key,r);
    if(!snapshot.hasDouble&&!snapshot.hasHold){r.fired=true;emit(r,'single');return;}
    if(snapshot.hasHold)r.holdTimer=schedule(()=>{if(!valid(r)||!r.down)return;r.holdTimer=null;r.fired=true;emit(r,'hold');},r.holdMs);
    return;
   }
   if(!r||!r.down)return;
   r.down=false;if(r.holdTimer!=null){cancel(r.holdTimer);r.holdTimer=null;}
   if(r.fired){clear(r);return;}
   if(r.snapshot.hasDouble){
    r.waiting=true;r.releasedAt=now();
    r.singleTimer=schedule(()=>{emit(r,'single');clear(r);},r.doubleMs);
   }else{emit(r,'single');clear(r);}
  }
  return {input,cancel(key){const r=records.get(key);if(r)clear(r);},cancelAll(){for(const r of [...records.values()])clear(r);}};
 }
 if(typeof module==='object'&&module.exports)module.exports={create};else root.IIKeyPress={create};
})(typeof globalThis==='object'?globalThis:this);
