'use strict';
// Deterministic, dependency-free test assets. No device or host access.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const N=96;
function crc(buf){let c=0xffffffff;for(const b of buf){c^=b;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;}
function chunk(name,data){const t=Buffer.from(name),len=Buffer.alloc(4),sum=Buffer.alloc(4);len.writeUInt32BE(data.length);sum.writeUInt32BE(crc(Buffer.concat([t,data])));return Buffer.concat([len,t,data,sum]);}
function png(rgb){const header=Buffer.alloc(13);header.writeUInt32BE(N,0);header.writeUInt32BE(N,4);header[8]=8;header[9]=2;
 const rows=Buffer.alloc(N*(1+3*N));for(let y=0;y<N;y++)for(let x=0;x<N;x++){const d=Math.hypot(x-48,y-36),p=y*(1+3*N)+1+3*x;rows.set(d>15&&d<20?[255,255,255]:rgb,p);}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);}
const word=n=>Buffer.from([n&255,n>>8&255]);
function gif(frames,delay){const parts=[Buffer.from('GIF89a'),word(N),word(N),Buffer.from([0xf1,0,0, 22,34,55, 255,255,255, 42,168,103, 45,95,169]),Buffer.from([0x21,0xff,11]),Buffer.from('NETSCAPE2.0'),Buffer.from([3,1,0,0,0])];
 for(const pixels of frames){parts.push(Buffer.from([0x21,0xf9,4,4]),word(delay),Buffer.from([0,0,0x2c]),word(0),word(0),word(N),word(N),Buffer.from([0,2]));
 // Clear after every two literals, so the GIF LZW code width remains 3 bits.
 const packed=[];let bits=0,used=0;const code=c=>{bits|=c<<used;used+=3;while(used>=8){packed.push(bits&255);bits>>=8;used-=8;}};
 for(let i=0;i<pixels.length;i+=2){code(4);code(pixels[i]);if(i+1<pixels.length)code(pixels[i+1]);}code(5);if(used)packed.push(bits&255);
 const bytes=Buffer.from(packed);for(let i=0;i<bytes.length;i+=255){const b=bytes.subarray(i,i+255);parts.push(Buffer.from([b.length]),b);}parts.push(Buffer.from([0]));}
 parts.push(Buffer.from([0x3b]));return Buffer.concat(parts);}
const font={D:['11110','10001','10001','10001','10001','10001','11110'],'2':['01110','10001','00001','00010','00100','01000','11111'],'0':['01110','10001','10011','10101','11001','10001','01110'],X:['10001','10001','01010','00100','01010','10001','10001'],M:['10001','11011','10101','10101','10001','10001','10001'],A:['01110','10001','10001','11111','10001','10001','10001'],R:['11110','10001','10001','11110','10100','10010','10001'],Q:['01110','10001','10001','10001','10101','10010','01101'],U:['10001','10001','10001','10001','10001','10001','01110'],E:['11111','10000','10000','11110','10000','10000','11111'],' ':Array(7).fill('00000')};
function marquee(){const label='D200X MARQUEE   ',period=label.length*18,frames=[];for(let shift=0;shift<period;shift+=6){const p=new Uint8Array(N*N);for(let i=0;i<label.length;i++)for(let y=0;y<7;y++)for(let x=0;x<5;x++)if(font[label[i]][y][x]==='1')for(let dy=0;dy<3;dy++)for(let dx=0;dx<3;dx++){const px=(i*18+x*3+dx-shift+period)%period;if(px<N)p[(37+y*3+dy)*N+px]=1;}frames.push(p);}return frames;}
function motion(){return Array.from({length:12},(_,i)=>{const p=new Uint8Array(N*N);for(let y=30;y<66;y++)for(let x=0;x<N;x++)if(((x-i*8+N)%N)<18)p[y*N+x]=2;return p;});}
module.exports=dir=>{fs.writeFileSync(path.join(dir,'even.png'),png([35,77,128]));fs.writeFileSync(path.join(dir,'odd.png'),png([51,121,79]));fs.writeFileSync(path.join(dir,'motion.gif'),gif(motion(),10));fs.writeFileSync(path.join(dir,'marquee.gif'),gif(marquee(),10));};
