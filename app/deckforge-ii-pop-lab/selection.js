'use strict';
(function(root){
 function create(count){
  if(!Number.isSafeInteger(count)||count<1)throw new RangeError('Invalid slot count');
  let selected=0,finished=false;
  return Object.freeze({
   get selected(){return selected;},
   get finished(){return finished;},
   select(index){if(finished||!Number.isInteger(index)||index<0||index>=count)return false;selected=index;return true;},
   rotate(delta){if(finished||!Number.isSafeInteger(delta)||delta===0)return false;selected=(selected+delta%count+count)%count;return true;},
   confirm(){if(finished)return null;finished=true;return selected;},
   cancel(){if(finished)return false;finished=true;return true;},
   retry(){finished=false;}
  });
 }
 const api=Object.freeze({create});
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.PopSelection=api;
})(globalThis);
