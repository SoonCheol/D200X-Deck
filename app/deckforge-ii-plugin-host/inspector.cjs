'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{randomUUID}=require('node:crypto');
const types={'.html':'text/html; charset=utf-8','.htm':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.gif':'image/gif','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.wasm':'application/wasm'};
function localFile(root,rel){
 if(typeof rel!=='string'||!rel||path.isAbsolute(rel))throw Error('Invalid inspector path');
 const file=fs.realpathSync(path.resolve(root,rel)),check=path.relative(root,file);
 if(!check||path.isAbsolute(check)||check==='..'||check.startsWith('..'+path.sep)||!fs.statSync(file).isFile())throw Error('Inspector file outside plugin');
 return file;
}
async function createInspector({root,relative,context,port,language,controller,device,query}){
 root=fs.realpathSync(root);
 const entry=localFile(root,relative);
 if(!/\.html?$/i.test(entry))throw Error('Property inspector is not HTML');
 const prefix='/'+randomUUID()+'/'+encodeURIComponent(path.basename(root))+'/';
 const i={context,socket:null,origin:null,url:null,closed:false,close:null};
 const server=http.createServer((req,res)=>{
  try{
   if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
   if(req.headers.host!==new URL(i.origin).host){res.writeHead(403).end();return;}
   const url=new URL(req.url,i.origin);if(url.origin!==i.origin||!url.pathname.startsWith(prefix)){res.writeHead(404).end();return;}
   const parts=url.pathname.slice(prefix.length).split('/').map(decodeURIComponent);
   if(parts.some(s=>!s||s==='.'||s==='..'||/[\\/:]/.test(s)))throw Error('Unsafe path');
   const file=localFile(root,parts.join(path.sep)),mime=types[path.extname(file).toLowerCase()]||'application/octet-stream';
   res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
   if(req.method==='HEAD')res.end();else{const stream=fs.createReadStream(file);stream.on('error',()=>res.destroy());stream.pipe(res);}
  }catch{res.writeHead(404).end();}
 });
 i.close=()=>{if(i.closed)return;i.closed=true;i.socket?.terminate();server.close();server.closeAllConnections();};
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
 i.origin='http://127.0.0.1:'+server.address().port;
 const url=new URL(prefix+path.relative(root,entry).split(path.sep).map(encodeURIComponent).join('/'),i.origin);
 for(const [k,v] of Object.entries(query??{...context,address:'127.0.0.1',port:String(port),language,controller,device}))url.searchParams.set(k,v);
 i.url=url.toString();return i;
}
module.exports={createInspector};
