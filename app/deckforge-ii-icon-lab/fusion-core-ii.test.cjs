'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {safeId,readDiscovery,normaliseCatalog,projectCommands,search,mergeTooltips,installFusionAddin}=require('./fusion-core-ii.cjs');
const {createFusion}=require('./fusion-host.cjs');
async function fixture(fn){const d=await fs.mkdtemp(path.join(os.tmpdir(),'ii-fusion-'));try{await fn(d);}finally{await fs.rm(d,{recursive:true,force:true});}}
test('command IDs and paths validated',()=>{for(const id of ['Extrude','ShapeRectangleTwoPoint','test.command'])assert.ok(safeId(id));for(const id of ['../a','a/b','a\\b','CON','x.','__bad\n'])assert.equal(safeId(id),false);});
test('catalog project, exact IDs, pagination and Korean search',()=>{const names=normaliseCatalog({commands:{Extrude:{ko:'돌출',en:'Extrude'}}});const rows=projectCommands({ok:true,commands:[{id:'Extrude',name:'Extrude',tooltip:'description'},{id:'Extrude',name:'duplicate'},{id:'../bad'}]},names);assert.equal(rows.length,1);assert.equal(rows[0].ko,'돌출');assert.equal(search(rows,'돌출 extrude').total,1);assert.equal(search(rows,'돌출',1).items.length,0);});
test('tooltip merge keeps old nonempty data',()=>{const x=mergeTooltips({A:'old'},[{id:'A',tooltip:''},{id:'B',tooltip:'new'}]);assert.equal(x.data.A,'old');assert.equal(x.data.B,'new');assert.equal(x.missing,1);});
test('discovery rejects unauthenticated and noninteger endpoints',()=>fixture(async d=>{const f=path.join(d,'endpoint.json'),v={protocol:1,pid:process.pid,port:12345,token:'a'.repeat(64)};await fs.writeFile(f,JSON.stringify(v));assert.deepEqual(await readDiscovery(f),{pid:v.pid,port:v.port,token:v.token});for(const bad of [{token:''},{port:'12345'},{protocol:2},{port:65536}]){await fs.writeFile(f,JSON.stringify({...v,...bad}));assert.equal(await readDiscovery(f),null);}}));
test('install isolated addin, existing identical install, altered file never overwritten',()=>fixture(async d=>{const root=path.join(d,'Autodesk','Autodesk Fusion 360','API','AddIns'),source=path.join(d,'source'),name='DeckForgeIIBridge';await fs.mkdir(root,{recursive:true});await fs.mkdir(path.join(source,name),{recursive:true});for(const ext of ['py','manifest'])await fs.writeFile(path.join(source,name,name+'.'+ext),ext);const r=await installFusionAddin(source,{appData:d});assert.equal(r.alreadyInstalled,false);assert.equal((await installFusionAddin(source,{appData:d})).alreadyInstalled,true);const f=path.join(r.path,name+'.py');await fs.writeFile(f,'modified');await assert.rejects(installFusionAddin(source,{appData:d}),/덮어쓰지/);assert.equal(await fs.readFile(f,'utf8'),'modified');}));
test('actual authenticated loopback health, collection, execution and offline metadata',()=>fixture(async d=>{
 const token='b'.repeat(64),requests=[];
 const server=http.createServer(async(req,res)=>{
  if(req.headers.authorization!=='Bearer '+token){res.writeHead(401);return res.end('{}');}
  requests.push(req.url);let out;
  if(req.url==='/health')out={ok:true,fusionVersion:'mock',addinVersion:'test'};
  else if(req.url.startsWith('/commands'))out={ok:true,commands:[{id:'Extrude',name:'돌출',tooltip:'설명'}]};
  else if(req.url==='/command'){let body='';for await(const part of req)body+=part;out={ok:true,executed:JSON.parse(body).commandId};}
  else{res.writeHead(404);return res.end('{}');}res.setHeader('Content-Type','application/json');res.end(JSON.stringify(out));
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const discoveryFile=path.join(d,'endpoint.json');await fs.writeFile(discoveryFile,JSON.stringify({protocol:1,pid:process.pid,port:server.address().port,token}));
 const options={discoveryFile,catalogFile:path.join(d,'catalog.json'),englishFile:path.join(d,'english.json'),dataDir:d,bundled:d,appData:d};
 const f=createFusion(options);
 try{await f.init();assert.equal((await f.check()).online,true);assert.equal((await f.enable()).configured,true);assert.equal((await f.query('돌출')).items[0].registered,true);assert.equal(await f.run('Extrude'),true);assert.equal((await f.collectMetadata()).collected,1);assert.equal(await f.tooltip('Extrude'),'설명');await assert.rejects(f.run('../bad'));assert.ok(requests.includes('/command'));}
 finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
 await fs.rm(discoveryFile);const offline=createFusion(options);await offline.init();assert.equal((await offline.query('돌출')).items[0].registered,false);assert.equal(await offline.tooltip('Extrude'),'설명');
}));
