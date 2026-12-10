'use strict';
function popupBounds(point, area, preferred=360){
 if(![point.x,point.y,area.x,area.y,area.width,area.height,preferred].every(Number.isFinite)||area.width<1||area.height<1||preferred<1)throw Error('Invalid display geometry');
 const size=Math.max(1,Math.floor(Math.min(preferred,area.width,area.height)));
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
 return {x:clamp(Math.round(point.x-size/2),area.x,area.x+area.width-size),y:clamp(Math.round(point.y-size/2),area.y,area.y+area.height-size),width:size,height:size};
}
module.exports={popupBounds};
