'use strict';
// II-only wire bridge. The existing Deck session owns synchronous writes,
// event dispatch, disconnect on write failure, and its clock/sleep lifecycle.
const W=require('./d200x-wire-ii.cjs');
function reports(cmd,proto,payload=Buffer.alloc(0)){
 const command=((cmd&255)<<8)|(proto&255);
 const frames=(command===W.COMMAND.PAGE||command===W.COMMAND.KEY)&&payload.length
  ?W.transfer(command,payload)
  :payload.length<=W.HEAD_PAYLOAD?[W.packet(command,payload)]:W.framePackets(command,payload);
 return frames.map(W.report);
}
function selectDevice(devices){
 if(!devices.length)return null;
 const path=W.interfacePath(devices);
 return devices.find(d=>d.path===path);
}
// Keep legacy event dispatch and INFO merge intact, including generic frames.
// Only framing is decoded here; the independent input() helper remains strict
// about known physical indices, while the live session preserves old events.
module.exports={reports,selectDevice,decodeFrame:W.decodeFrame};
