'use strict';
// Independent Buffer codec. No HID access or device I/O.
const PACKET_SIZE=1024,HEADER_SIZE=8,HEAD_PAYLOAD=1016,MAGIC=0x7c7c;
const COMMAND=Object.freeze({PAGE:0x0001,INPUT_ENABLE:0x0002,INFO:0x0003,WIDE:0x0006,BRIGHTNESS:0x000a,LABEL_STYLE:0x000b,KEY:0x000d,SLEEP:0x001a});
const RESPONSE=Object.freeze({KEY:0x0101,DIAL:0x0102,INFO:0x0303,BRIGHTNESS:0x030a});
const GESTURES=['up','down','left','right','hold-left','hold-right'];
function packet(command,payload=Buffer.alloc(0),total=payload?.length){
 if(!Number.isInteger(command)||command<0||command>0xffff||!Buffer.isBuffer(payload)||payload.length>HEAD_PAYLOAD||!Number.isSafeInteger(total)||total<payload.length||total>0xffffffff)throw Error('Invalid D200X packet arguments');
 const result=Buffer.alloc(PACKET_SIZE);
 result.writeUInt16BE(MAGIC,0);result.writeUInt16BE(command,2);result.writeUInt32LE(total,4);
 payload.copy(result,HEADER_SIZE);return result;
}
function report(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length!==PACKET_SIZE)throw Error('Invalid D200X report length');
 const result=Buffer.alloc(PACKET_SIZE+1);bytes.copy(result,1);return result;
}
function cleanBoundaries(blob){
 if(!Buffer.isBuffer(blob)||blob.length===0)return false;
 for(let at=HEAD_PAYLOAD;at<blob.length;at+=PACKET_SIZE)if(blob[at]===0||blob[at]===0x7c)return false;
 return true;
}
function transfer(command,blob){
 if(![COMMAND.PAGE,COMMAND.KEY].includes(command)||!Buffer.isBuffer(blob)||!blob.length||blob.length>0xffffffff)throw Error('Invalid D200X transfer arguments');
 return framePackets(command,blob);
}
function framePackets(command,blob){
 if(!Buffer.isBuffer(blob)||blob.length>0xffffffff)throw Error('Invalid D200X frame payload');
 // Diagnostics are not a transmission policy. Preserve every source byte.
 const frames=[packet(command,blob.subarray(0,HEAD_PAYLOAD),blob.length)];
 for(let at=HEAD_PAYLOAD;at<blob.length;at+=PACKET_SIZE){const next=Buffer.alloc(PACKET_SIZE);blob.copy(next,0,at,Math.min(at+PACKET_SIZE,blob.length));frames.push(next);}
 return frames;
}
function brightness(value){
 if(!Number.isInteger(value)||value<0||value>100)throw Error('Invalid D200X brightness');
 return packet(COMMAND.BRIGHTNESS,Buffer.from(String(value),'ascii'));
}
function sleep(seconds){
 if(!Number.isSafeInteger(seconds)||seconds<0)throw Error('Invalid D200X sleep seconds');
 return packet(COMMAND.SLEEP,Buffer.from(String(seconds),'ascii'));
}
// Preserve the existing receive framing contract, including valid short reports.
function decodeFrame(bytes){
 if(!Buffer.isBuffer(bytes))return null;
 const raw=bytes[0]===0?bytes.subarray(1):bytes;
 if(raw.length<HEADER_SIZE||raw.readUInt16BE(0)!==MAGIC)return null;
 const length=raw.readUInt32LE(4);
 if(length>raw.length-HEADER_SIZE)return null;
 return {cmd:raw[2],proto:raw[3],payload:raw.subarray(HEADER_SIZE,HEADER_SIZE+length)};
}
function input(bytes){
 const frame=decodeFrame(bytes);
 if(!frame)return null;
 const command=(frame.cmd<<8)|frame.proto,body=frame.payload;
 if(command===RESPONSE.INFO){
  const text=body.toString('utf8').replace(/\0+$/,'');
  try{const info=JSON.parse(text);return info&&typeof info==='object'&&!Array.isArray(info)?{type:'info',text,info}:null;}catch{return null;}
 }
 if(command===RESPONSE.BRIGHTNESS)return body.length?{type:'brightness',value:body[0]}:null;
 if(![RESPONSE.KEY,RESPONSE.DIAL].includes(command)||body.length<4)return null;
 const [kind,index,flags,state]=body;
 const knob=index>=17&&index<=19;
 if(!(knob||index<=13||index===15||index===16)||state>(knob?5:1))return null;
 const event={kind,index,flags,state,pressed:state===1};
 if(knob){event.knob=true;event.gesture=GESTURES[state];}
 return {type:'key',event};
}
function interfacePath(devices){
 if(!Array.isArray(devices))throw Error('Invalid HID device list');
 // Never select a keyboard/mouse or silently pick among distinct candidates.
 const paths=new Set(devices.filter(d=>d&&d.vendorId===0x2207&&d.productId===0x0019&&typeof d.path==='string'&&d.path.trim()&&d.usagePage!==1&&((d.usagePage===12&&d.usage===1)||d.interface===0)).map(d=>d.path));
 if(paths.size!==1)throw Error(paths.size?'Multiple D200X control interfaces':'D200X control interface not found');
 return paths.values().next().value;
}
module.exports={PACKET_SIZE,HEADER_SIZE,HEAD_PAYLOAD,MAGIC,COMMAND,RESPONSE,packet,report,transfer,framePackets,cleanBoundaries,brightness,sleep,decodeFrame,input,interfacePath};
