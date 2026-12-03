'use strict';
// Independently implemented from the D200X public wire contracts recorded in II plan.
// No old editor transport or SDK dependencies.
const PACKET_SIZE=1024,HEADER_SIZE=8,HEAD_PAYLOAD=1016;
const COMMAND=Object.freeze({PAGE:0x0001,INPUT_ENABLE:0x0002,INFO:0x0003,WIDE:0x0006,BRIGHTNESS:0x000a,LABEL_STYLE:0x000b,KEY:0x000d});
function packet(command,payload=Buffer.alloc(0),total=payload.length){
 if(!Number.isInteger(command)||command<0||command>65535||!Buffer.isBuffer(payload)||payload.length>HEAD_PAYLOAD||!Number.isSafeInteger(total)||total<payload.length||total>0xffffffff)throw Error('D200X packet argument');
 const b=Buffer.alloc(PACKET_SIZE);b.writeUInt16BE(0x7c7c,0);b.writeUInt16BE(command,2);b.writeUInt32LE(total,4);payload.copy(b,HEADER_SIZE);return b;
}
function cleanBoundaries(blob){
 if(!Buffer.isBuffer(blob)||!blob.length)return false;
 for(let offset=HEAD_PAYLOAD;offset<blob.length;offset+=PACKET_SIZE)if(blob[offset]===0||blob[offset]===0x7c)return false;
 return true;
}
function transfer(command,blob){
 if(![COMMAND.PAGE,COMMAND.KEY].includes(command)||!cleanBoundaries(blob)||blob.length>0xffffffff)throw Error('D200X invalid transfer boundary');
 if(command===COMMAND.KEY&&blob.length>65536)throw Error('D200X incremental bundle exceeds reference limit');
 const result=[packet(command,blob.subarray(0,HEAD_PAYLOAD),blob.length)];
 for(let offset=HEAD_PAYLOAD;offset<blob.length;offset+=PACKET_SIZE){
  const next=Buffer.alloc(PACKET_SIZE);blob.copy(next,0,offset,Math.min(blob.length,offset+PACKET_SIZE));result.push(next);
 }
 return result;
}
function report(packetBytes){
 if(!Buffer.isBuffer(packetBytes)||packetBytes.length!==PACKET_SIZE)throw Error('D200X report length');
 return Buffer.concat([Buffer.alloc(1),packetBytes]);
}
function input(reportBytes){
 if(!Buffer.isBuffer(reportBytes))return null;
 const raw=reportBytes.length===1025&&reportBytes[0]===0?reportBytes.subarray(1):reportBytes;
 if(raw.length<HEADER_SIZE||raw.length>PACKET_SIZE||raw.readUInt16BE(0)!==0x7c7c)return null;
 const cmd=raw.readUInt16BE(2),length=raw.readUInt32LE(4);
 if(length>raw.length-HEADER_SIZE)return null;
 if(cmd===0x0303)return {type:'info',text:raw.subarray(8,8+length).toString('utf8').split('\0')[0]};
 if(![0x0101,0x0102].includes(cmd)||length<4)return null;
 const wire=raw[9],marker=raw[10],value=raw[11];
 if(marker===1&&value<=1&&(wire<=13||wire===15||wire===16))return {type:'key',event:{kind:1,index:wire>=15?wire-1:wire,pressed:value===1,state:value}};
 if(marker===2&&wire>=17&&wire<=19&&value<=5)return {type:'key',event:{kind:2,index:wire-1,state:value,...(value<=1?{pressed:value===1}:{})}};
 return null;
}
function brightness(value){
 if(!Number.isInteger(value)||value<0||value>100)throw Error('D200X brightness range');
 return packet(COMMAND.BRIGHTNESS,Buffer.from(String(value),'ascii'));
}
function interfacePath(devices){
 const matches=devices.filter(d=>d.vendorId===0x2207&&d.productId===0x0019&&d.usagePage===12&&d.usage===1&&typeof d.path==='string'&&d.path);
 if(matches.length!==1)throw Error(matches.length?'Multiple D200X control interfaces':'D200X control interface not found');
 return matches[0].path;
}
module.exports={PACKET_SIZE,HEAD_PAYLOAD,COMMAND,packet,cleanBoundaries,transfer,report,input,brightness,interfacePath};
