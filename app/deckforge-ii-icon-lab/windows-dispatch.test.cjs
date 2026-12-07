'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const http=require('node:http');
const {createDispatcher,createWebsiteAction}=require('./windows-dispatch.cjs');
const inputNames=['adjust-windows','scroll-windows','edit-history','switch-windows','send-hotkey','system-shortcut','media-control','type-text','paste-text'];
const appNames=['open-application','close-local-app','open-terminal'];
function fixture(overrides={}){
 const calls=[],logs=[];let tick=0;
 const route=(name,args)=>{calls.push([name,args]);return args;};
 const run=createDispatcher({platform:'win32',now:()=>++tick,diagnostic:(kind,row)=>logs.push([kind,row]),
  input:{run:route,warm:()=>route('warm',true),probe:()=>route('probe',true),close:()=>route('close',true)},
  apps:{run:route},openLocal:a=>route('open-local-path',a),openWebsite:a=>route('open-website',a),
  resources:{inspect:a=>route('inspect-app-file',a),audioUrl:a=>route('audio-file-url',a)},inspectDroppedTarget:a=>route('inspect-dropped-target',a),...overrides});
 return {run,calls,logs};
}
test('all 17 action routes preserve arguments, return values and timing logs',async()=>{
 const {run,calls,logs}=fixture();
 const names=[...inputNames,...appNames,'open-local-path','open-website','inspect-app-file','audio-file-url','inspect-dropped-target'];
 assert.equal(new Set(names).size,17);
 for(const name of names){const arg=name==='inspect-app-file'?'C:\\Test.exe':{name,inputId:'trace-1'};
  assert.equal(await run(name,arg),arg);assert.deepEqual(calls.at(-1),[name,arg]);
  assert.deepEqual(logs.slice(-2),[['action-request',{name}],['action-result',{name,ok:true,ms:1}]]);}
});
test('false, original errors, unsupported names, platform and lifecycle',async()=>{
 const error=Error('native failure'),{run,calls,logs}=fixture({openLocal:()=>false,openWebsite:()=>{throw error;}});
 assert.equal(await run('open-local-path',{}),false);assert.equal(logs.at(-1)[1].ok,false);
 await assert.rejects(run('open-website',{}),e=>e===error);assert.deepEqual(logs.at(-1),['action-error',{name:'open-website',message:'native failure',ms:1}]);
 await assert.rejects(run('unknown',{}),/미지원 기본 액션: unknown/);
 assert.equal(run.warm(),true);assert.equal(run.probe(),true);run.close();run.close();
 assert.deepEqual(calls.map(x=>x[0]),['warm','probe','close']);
 await assert.rejects(run('open-website',{}),/기본 액션 실행부 종료됨/);assert.throws(run.warm,/종료됨/);assert.throws(run.probe,/종료됨/);
 const other=fixture({platform:'linux'});await assert.rejects(other.run('send-hotkey',{}),/Windows에서만 지원합니다/);assert.equal(other.calls.length,0);
});
test('independent action dispatch is not globally serialized',async()=>{
 let release;const {run}=fixture({openWebsite:()=>new Promise(resolve=>{release=resolve;})});
 const pending=run('open-website',{});assert.deepEqual(await run('send-hotkey',{keys:'Ctrl+C'}),{keys:'Ctrl+C'});release(true);assert.equal(await pending,true);
});
test('default and choose browser retain original launch options and validation',async()=>{
 const calls=[],file='C:\\Program Files\\Browser\\browser.exe';
 const open=createWebsiteAction({shell:{openExternal:async url=>calls.push(['external',url])},validatePath:p=>p,stat:async p=>{calls.push(['stat',p]);return {isFile:()=>true};},spawn:(...args)=>{calls.push(['spawn',...args]);const child=new EventEmitter();child.unref=()=>calls.push(['unref']);queueMicrotask(()=>child.emit('spawn'));return child;}});
 assert.equal(await open({mode:'default',url:' https://example.com '}),true);
 assert.equal(await open({mode:'choose',url:'https://example.com',browserPath:file}),true);
 assert.deepEqual(calls,[['external','https://example.com/'],['stat',file],['spawn',file,['https://example.com/'],{detached:true,stdio:'ignore',windowsHide:false}],['unref']]);
 for(const browserPath of ['relative.exe','C:\\x.txt','C:\\bad\n.exe','C:\\'+'a'.repeat(4096)+'.exe'])await assert.rejects(open({mode:'choose',url:'https://example.com',browserPath}),/브라우저 실행 파일\(\.exe\)을 먼저 선택하세요/);
 const missing=createWebsiteAction({stat:async()=>({isFile:()=>false})});await assert.rejects(missing({mode:'choose',url:'https://example.com',browserPath:file}),/브라우저 실행 파일을 찾을 수 없습니다/);
 const error=Error('spawn failure'),fail=createWebsiteAction({stat:async()=>({isFile:()=>true}),spawn:()=>{const child=new EventEmitter();queueMicrotask(()=>child.emit('error',error));return child;}});await assert.rejects(fail({mode:'choose',url:'https://example.com',browserPath:file}),e=>e===error);
});
test('URL validation preserves old Korean messages and does not invoke providers',async()=>{
 const open=createWebsiteAction();
 for(const args of [null,{mode:'browser',url:'https://example.com'},{mode:'default',url:'https://example.com/\n'},{mode:'default',url:'https://example.com/'+'a'.repeat(2048)},{mode:'default',url:1}])await assert.rejects(open(args),/지원하지 않는 웹사이트 열기 방식입니다/);
 await assert.rejects(open({mode:'default',url:'not a URL'}),/올바른 URL을 입력하세요/);
 for(const url of ['file:///C:/test','ftp://example.com/','https://user:pass@example.com/','http://user@example.com/'])await assert.rejects(open({mode:'get',url}),/HTTP 또는 HTTPS 웹사이트 주소만 지원합니다/);
});
test('HTTP and HTTPS GET socket timeout, status and body drain',async()=>{
 const calls=[];let status=200,timeout=false,failure=null;
 const provider=protocol=>({get(url,opts,callback){calls.push([protocol,url.href,opts]);const req=new EventEmitter();req.destroy=e=>req.emit('error',e);queueMicrotask(()=>{if(failure)req.emit('error',failure);else if(timeout)req.emit('timeout');else callback({statusCode:status,resume:()=>calls.push('resume')});});return req;}});
 const open=createWebsiteAction({http:provider('http'),https:provider('https')});
 for(const protocol of ['http','https']){assert.equal(await open({mode:'get',url:protocol+'://example.com'}),true);assert.deepEqual(calls.slice(-2),[[protocol,protocol+'://example.com/',{timeout:6000}],'resume']);}
 for(status of [302,399])assert.equal(await open({mode:'get',url:'http://example.com'}),true);
 for(status of [400,500]){await assert.rejects(open({mode:'get',url:'http://example.com'}),new RegExp('HTTP 상태 '+status));assert.equal(calls.at(-1),'resume');}
 timeout=true;await assert.rejects(open({mode:'get',url:'http://example.com'}),/요청 시간 초과/);
 failure=Error('network failure');await assert.rejects(open({mode:'get',url:'http://example.com'}),e=>e===failure);
});
test('real loopback GET through dispatcher does not follow redirects',async()=>{
 const hits=[];const server=http.createServer((req,res)=>{hits.push([req.method,req.url]);if(req.url==='/redirect'){res.writeHead(302,{Location:'/target'});res.end('redirect');}else if(req.url==='/error'){res.writeHead(500);res.end('error');}else res.end('ok');});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{const {run}=fixture({openWebsite:createWebsiteAction()});const root='http://127.0.0.1:'+server.address().port;
  assert.equal(await run('open-website',{mode:'get',url:root+'/redirect'}),true);
  await assert.rejects(run('open-website',{mode:'get',url:root+'/error'}),/HTTP 상태 500/);
  assert.deepEqual(hits,[['GET','/redirect'],['GET','/error']]);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
