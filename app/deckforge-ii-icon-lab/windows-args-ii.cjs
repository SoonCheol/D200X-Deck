'use strict';
// II argument-vector parser. Retain the approved application's stricter
// unterminated-quote and length/control-character policy (not raw CRT defaults).
function parseWindowsArgs(value){
 const line=String(value||'');
 if(line.length>8192||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(line))throw Error('잘못된 명령줄 인수입니다.');
 const result=[];let token='',active=false,inQuotes=false,slashes=0;
 for(let pos=0;pos<line.length;pos++){
  const ch=line[pos];
  if(ch==='\\'){slashes++;active=true;continue;}
  if(ch==='"'){
   active=true;token+='\\'.repeat(slashes>>1);
   const escaped=slashes%2===1;slashes=0;
   if(escaped)token+='"';
   else if(inQuotes&&line[pos+1]==='"'){token+='"';pos++;}
   else inQuotes=!inQuotes;
   continue;
  }
  if(slashes){token+='\\'.repeat(slashes);slashes=0;}
  if(!inQuotes&&/\s/.test(ch)){if(active){result.push(token);token='';active=false;}continue;}
  token+=ch;active=true;
 }
 if(inQuotes)throw Error('인수의 큰따옴표가 닫히지 않았습니다.');
 if(slashes)token+='\\'.repeat(slashes);
 if(active)result.push(token);
 return result;
}
module.exports={parseWindowsArgs};
