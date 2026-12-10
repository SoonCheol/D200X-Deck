'use strict';
window.popLab.onInput(value=>{
 if(value?.kind==='rotate'&&(value.delta===1||value.delta===-1))rotate(value.delta);
 else if(value?.kind==='confirm')confirm();
});
