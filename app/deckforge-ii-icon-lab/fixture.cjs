'use strict';
// Original deterministic 40-frame looping test GIF. Clear code between pixels
// keeps the simple LZW stream at three bits; no external image dependency.
function gif(){
 const w=48,h=48,frames=40,parts=[Buffer.from('GIF89a'),Buffer.from([w,0,h,0,0x81,0,0]),Buffer.from([12,20,35,255,202,70,25,170,230,255,255,255]),Buffer.from([0x21,0xff,11]),Buffer.from('NETSCAPE2.0'),Buffer.from([3,1,0,0,0])];
 for(let f=0;f<frames;f++){
  const x0=23.5+15*Math.cos(f*2*Math.PI/frames),y0=23.5+15*Math.sin(f*2*Math.PI/frames);
  const bytes=[];let bits=0,acc=0;const code=n=>{acc|=n<<bits;bits+=3;while(bits>=8){bytes.push(acc&255);acc>>=8;bits-=8;}};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const d=(x-x0)**2+(y-y0)**2;
    code(4);code(d<25?1:Math.abs(Math.hypot(x-23.5,y-23.5)-15)<1?2:0);
  }
  code(5);if(bits)bytes.push(acc&255);
  parts.push(Buffer.from([0x21,0xf9,4,4,8,0,0,0,0x2c,0,0,0,0,w,0,h,0,0,2]));
  for(let i=0;i<bytes.length;i+=255){const chunk=bytes.slice(i,i+255);parts.push(Buffer.from([chunk.length]),Buffer.from(chunk));}
  parts.push(Buffer.from([0]));
 }
 parts.push(Buffer.from([0x3b]));return Buffer.concat(parts);
}
module.exports={gif};
