'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {readDiscovery}=require('./editor/fusion-state-client.cjs');
const {safeId,projectCommands,normaliseCatalog,search,mergeTooltips}=require('./editor/ai/fusion-commands.cjs');
const Language=require('./fusion-manager/fusion-language-catalog.cjs');
const {installFusionAddin}=require('./editor/bundled-integration.cjs');
const FusionSetup=require('./editor/ai/fusion-setup.js');
const DesktopMcp=require('./editor/ai/fusion-desktop-mcp.cjs');
const {createRegisteredActions}=require('./windows-registered-app.cjs');
const {createFusionSetupLog}=require('./fusion-setup-log.cjs');
function createFusion({discoveryFile,catalogFile,englishFile,dataDir,bundled,appData,fetcher=fetch,discover=readDiscovery,notify=()=>{},setupDeps=null}){
 const marker=path.join(dataDir,'fusion-connection.json'),icons=path.join(dataDir,'Cache','Fusion','original');
 const setupLog=createFusionSetupLog(dataDir),version=require('./package.json').version;
 let trace=null,lateTrace=null;
 const traceWrite=(t,phase,fields={})=>{if(t)setupLog.write({attempt:t.id,version,phase,elapsedMs:Date.now()-t.started,...fields});};
 const errorKind=e=>['AbortError','TimeoutError','TypeError','Error'].includes(e?.name)?e.name:'Other';
 const statusOf=(v,allowed)=>allowed.includes(v)?v:'other';
 function healthTrace(ok,stage,error){
  if(trace)traceWrite(trace,'health',{ok,stage,...(error?{error:errorKind(error)}:{})});
  else if(lateTrace&&ok){traceWrite(lateTrace,'late-health-ready',{configured});lateTrace=null;}
 }
 function traceDeps(deps){
  const fields={
   apps:v=>({count:Array.isArray(v)?v.length:0}),
   addin:v=>({status:statusOf(v?.status,['existing','installed','existing-incomplete','not-bundled','fusion-not-ready','ambiguous','failed']),startup:statusOf(v?.startup,['enabled','already-enabled','unverified','unchanged'])}),
   ensure:v=>({requested:v?.requested===true,registered:v?.registered===true,runningBefore:v?.runningBefore===true,startup:v?.startup===true}),
   probe:v=>({status:statusOf(v,['missing','present','focused','matched-not-focused','running-gui','running-protected','unavailable'])}),
   launch:()=>({requested:true})
  };
  for(const [key,project] of Object.entries(fields)){const fn=deps[key];if(typeof fn!=='function')continue;deps[key]=async(...args)=>{const started=Date.now();try{const result=await fn(...args);traceWrite(trace,key,{ok:true,durationMs:Date.now()-started,...project(result)});return result;}catch(e){traceWrite(trace,key,{ok:false,durationMs:Date.now()-started,error:errorKind(e)});throw e;}};}
  return deps;
 }
 const cacheDir=path.join(dataDir,'Cache','Fusion'),snapshotFile=path.join(cacheDir,'commands-v1.json'),tooltipFile=path.join(cacheDir,'descriptions','catalog-v1.json');
 let configured=false,online=false,names=null,offline=null,rows=[],updated=0,pending=null,identity=null,liveIds=new Set(),stored=new Map(),tips=Object.create(null),collection=null,initializing=null,connectionError='',fusionVersion='',addinVersion='';
 async function readJSON(file,max=48*1024*1024){const st=await fs.stat(file);if(!st.isFile()||st.size>max)throw Error('Fusion 데이터 파일 크기 오류');return JSON.parse(await fs.readFile(file,'utf8'));}
 async function writeJSON(file,value){await fs.mkdir(path.dirname(file),{recursive:true});const tmp=file+'.'+require('node:crypto').randomUUID()+'.tmp';try{await fs.writeFile(tmp,JSON.stringify(value),{flag:'wx'});await fs.rename(tmp,file);}finally{await fs.rm(tmp,{force:true}).catch(()=>{});}}
 async function init(){try{configured=(await readJSON(marker,8192)).enabled===true;}catch{}try{const saved=await readJSON(snapshotFile);for(const row of projectCommands({ok:true,commands:saved.commands},new Map(),1000))stored.set(row.id,row);}catch{}try{tips=mergeTooltips((await readJSON(tooltipFile)).tooltips,[]).data;}catch{} }
 async function endpoint(){const d=await discover(discoveryFile);if(!d)throw Error('Fusion 애드인을 실행하세요.');return d;}
 async function call(d,route,options={},timeout=7000){return fetcher('http://127.0.0.1:'+d.port+route,{...options,redirect:'error',signal:AbortSignal.timeout(timeout)});}
 async function json(d,route,options={},timeout){const res=await call(d,route,options,timeout);if(!res.ok)throw Error('Fusion HTTP '+res.status);const raw=await res.json();if(raw?.ok!==true)throw Error('Fusion 응답 오류');return raw;}
 async function check(){let stage='discovery';try{const d=await endpoint();stage='health';const raw=await json(d,'/health',{},2500);stage='identity';const after=await endpoint();if(d.pid!==after.pid||d.port!==after.port)throw Error('Fusion 연결 변경');identity=d;online=true;connectionError='';fusionVersion=String(raw.fusionVersion||'');healthTrace(true,stage);return info();}catch(e){online=false;identity=null;liveIds.clear();connectionError=e.message==='Fusion 애드인을 실행하세요.'?e.message:'Fusion 애드인 응답 없음';healthTrace(false,stage,e);return info();}}
 function info(){return {configured,online,version:fusionVersion,addinVersion,connectionError};}
 async function enable(){const s=await check();if(!s.online)throw Error('Fusion 애드인 연결을 확인하세요.');await fs.writeFile(marker,JSON.stringify({enabled:true}));configured=true;traceWrite(trace,'connection-saved');return info();}
 async function install(){return installFusionAddin(bundled,{appData,configureStartup:true});}
 async function initialConnection(){
  if(initializing)return initializing;
  trace={id:require('node:crypto').randomUUID(),started:Date.now()};lateTrace=null;traceWrite(trace,'start',{configured});
  initializing=(async()=>{
   if((await check()).online){traceWrite(trace,'already-online');await traceDeps({addin:install}).addin().catch(()=>{});return enable();}
   const signal=AbortSignal.timeout(150000);
   const mcp=DesktopMcp.createClient(fetcher,()=>DesktopMcp.DEFAULT_ENDPOINT);
   const readApps=async()=>{const {stdout}=await require('node:util').promisify(require('node:child_process').execFile)('powershell.exe',['-NoProfile','-NonInteractive','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress'],{windowsHide:true,encoding:'utf8',timeout:15000,maxBuffer:2097152,signal});const rows=JSON.parse(stdout||'[]');return (Array.isArray(rows)?rows:[rows]).map(r=>({name:r.Name,appId:r.AppID}));};
   const registered=createRegisteredActions();
   const deps={apps:readApps,addin:install,health:async()=>(await check()).online,ensure:(target,s)=>mcp.ensureAddin(target,s),probe:id=>registered.probe('shell:AppsFolder\\'+id),launch:id=>registered.run('open-application',{filePath:'shell:AppsFolder\\'+id,target:'appid',foreground:false,preventDuplicate:true}),sleep:(ms,s)=>require('node:timers/promises').setTimeout(ms,undefined,{signal:s}),...setupDeps};
   let result;
   try{result=await FusionSetup.run(traceDeps(deps),signal);traceWrite(trace,'setup-result',{ready:result.ready===true});}catch(e){traceWrite(trace,'setup-error',{error:errorKind(e),timedOut:signal.aborted});return {...info(),setupMessage:'초기 연결 실패: '+String(e.message||e)};}
   if(result.ready&&(await check()).online)return {...await enable(),setupMessage:'애드인 연결 완료'};
   return {...info(),setupMessage:result.rows.filter(r=>r.status==='확인 필요').map(r=>r.detail).join(' · ')||'Fusion 애드인 연결을 확인하세요.'};
  })().catch(e=>{traceWrite(trace,'connection-error',{error:errorKind(e)});throw e;}).finally(()=>{traceWrite(trace,'end',{configured,online});if(!configured&&!online)lateTrace=trace;trace=null;initializing=null;});return initializing;
 }
 async function loadCatalog(){if(offline)return offline;let raw={},english={};try{raw=await readJSON(catalogFile);}catch{}try{english=(await Language.loadEnglish(path.dirname(englishFile),dataDir)).commands||{};}catch{try{english=(await readJSON(englishFile)).commands||{};}catch{}}names=normaliseCatalog(raw);for(const [id,en] of Object.entries(english))if(safeId(id)&&typeof en==='string')names.set(id,{...names.get(id),en});offline=[...names].map(([id,v])=>({id,name:v.ko||v.en||id,ko:v.ko||'',en:v.en||'',category:v.category||'',tooltip:''}));return offline;}
 function merged(){const all=new Map(offline.map(row=>[row.id,row]));for(const row of stored.values()){const prior=all.get(row.id)||{};all.set(row.id,{...prior,...row,ko:prior.ko||row.ko||'',en:prior.en||row.en||'',tooltip:tips[row.id]||row.tooltip||''});}for(const row of rows){const prior=all.get(row.id)||{};all.set(row.id,{...prior,...row,tooltip:row.tooltip||tips[row.id]||prior.tooltip||''});}const first=new Set(rows.map(row=>row.id));return [...rows.map(row=>all.get(row.id)),...Array.from(all.values()).filter(row=>!first.has(row.id))];}
 async function liveList(force=false){await loadCatalog();if(!configured)throw Error('Fusion 연결을 설정하세요.');if(!force&&Date.now()-updated<10000&&rows.length&&online)return rows;if(pending)return pending;const task=(async()=>{try{const d=await endpoint();const data=await json(d,'/commands?refresh=1',{},11000),after=await endpoint();if(d.pid!==after.pid||d.port!==after.port)throw Error('Fusion 연결 변경');rows=projectCommands(data,names,1000);liveIds=new Set(rows.map(x=>x.id));updated=Date.now();online=true;return rows;}catch(e){online=false;liveIds.clear();throw e;}})();pending=task;try{return await task;}finally{if(pending===task)pending=null;}}
 async function list(force=false){await loadCatalog();if(configured)try{await liveList(force);}catch{}return merged();}
 async function query(q='',offset=0,force=false){const result=search(await list(force),String(q).slice(0,160),Math.max(0,Number(offset)||0),100);return {...result,items:result.items.map(x=>({...x,registered:online&&liveIds.has(x.id)}))};}
 async function tooltip(id){if(!safeId(id))return '';let row=rows.find(x=>x.id===id);if(row?.tooltip)return row.tooltip;if(tips[id])return tips[id];const cached=stored.get(id)?.tooltip;if(cached)return cached;if(configured&&online){try{await liveList();row=rows.find(x=>x.id===id);if(row?.tooltip)return row.tooltip;}catch{}}try{const old=await readJSON(path.join(appData,'DeckForge','Cache','Fusion','descriptions','catalog-v1.json'));return typeof old.tooltips?.[id]==='string'?old.tooltips[id].slice(0,1000):'';}catch{return '';}}
 async function collectMetadata(){const fresh=await liveList(true);for(const row of fresh){const old=stored.get(row.id);stored.set(row.id,{...old,...row,tooltip:row.tooltip||old?.tooltip||''});}const report=mergeTooltips(tips,fresh);tips=report.data;await writeJSON(snapshotFile,{commands:[...stored.values()]});await writeJSON(tooltipFile,{tooltips:tips});return {source:'Fusion',scanned:report.scanned,collected:report.collected,missing:report.missing,errors:0,total:report.total};}
 async function reloadLanguage(){names=offline=null;await loadCatalog();return true;}
 async function icon(id,detail=false){if(!safeId(id))throw Error('Fusion 명령 ID 확인');for(const dir of (detail?[icons]:[icons,path.join(appData,'DeckForge','Cache','Fusion','generated'),path.join(appData,'DeckForge','Cache','Fusion','original')]))for(const [ext,mime] of [['png','image/png'],['svg','image/svg+xml']]){try{const file=path.join(dir,id+'.'+ext),st=await fs.stat(file);if(st.size>768*1024)continue;const data=await fs.readFile(file);if(ext==='png'&&!data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))continue;if(ext==='svg'&&!/<svg\b/i.test(data.toString('utf8')))continue;return detail?{status:'cached'}:'data:'+mime+';base64,'+data.toString('base64');}catch{}}
 if(!configured||!online)return detail?{status:'failed'}:null;try{const d=await endpoint(),res=await call(d,'/icon?commandId='+encodeURIComponent(id)+'&size=32',{},6500);if(!res.ok)return detail?{status:res.status===404?'missing':'failed'}:null;const mime=(res.headers.get('content-type')||'').split(';')[0];if(!['image/png','image/svg+xml'].includes(mime))return null;const data=Buffer.from(await res.arrayBuffer());if(!data.length||data.length>768*1024)return null;const ext=mime==='image/png'?'png':'svg';if(ext==='png'&&!data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return null;if(ext==='svg'&&!/<svg\b/i.test(data.toString('utf8')))return null;await fs.mkdir(icons,{recursive:true});await fs.writeFile(path.join(icons,id+'.'+ext),data);return detail?{status:'saved'}:'data:'+mime+';base64,'+data.toString('base64');}catch{return detail?{status:'failed'}:null;}}
 async function collect(includeIcons=false){if(collection)throw Error('Fusion 데이터 수집 진행 중');const job={cancelled:false};collection=job;try{const descriptions=await collectMetadata();const ids=[...liveIds];const artwork={total:includeIcons?ids.length:0,saved:0,cached:0,missing:0,failed:0,done:0};notify({phase:'metadata',descriptions,artwork});if(includeIcons){let cursor=0;await Promise.all(Array.from({length:3},async()=>{while(!job.cancelled&&cursor<ids.length){const id=ids[cursor++];const result=await icon(id,true);const status=result?.status||'failed';artwork[status]++;artwork.done++;notify({phase:'icons',descriptions,artwork:{...artwork}});}}));}return {descriptions,artwork,cancelled:job.cancelled};}finally{collection=null;}}
 function cancel(){if(collection)collection.cancelled=true;return !!collection;}
 async function run(id){if(!configured||!safeId(id))throw Error('Fusion 연결 및 명령을 설정하세요.');if(!(await check()).online)throw Error('Fusion 연결 안 됨');const d=identity,raw=await json(d,'/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({commandId:id})},11000);if(raw.executed!==id)throw Error('Fusion 실행 응답 불일치');return true;}
 async function artworkMetadata(){await loadCatalog();const catalog=new Map(merged().map(row=>[row.id,row])),menu=new Map();try{const data=await readJSON(path.join(path.dirname(catalogFile),'fusion-menu-catalog.json'));for(const row of data.entries||[]){if(!safeId(row.id))continue;const tags=menu.get(row.id)||new Set();for(const tag of [row.tab,row.panel,row.tabId,row.panelId,...(Array.isArray(row.dropdowns)?row.dropdowns:[])])if(typeof tag==='string'&&tag.trim())tags.add(tag);menu.set(row.id,tags);}}catch{}return id=>{const row=catalog.get(id)||{};return {name:row.ko||row.name||row.en||id,tags:[...new Set([id,row.ko,row.en,row.name,row.category,'Fusion',...(menu.get(id)||[])].filter(x=>typeof x==='string'&&x.trim()))].slice(0,30)};};}
 async function cachedArtwork(){const metadata=await artworkMetadata();let files=[];try{files=await fs.readdir(icons,{withFileTypes:true});}catch(e){if(e.code!=='ENOENT')throw e;}const entries=[];for(const file of files){if(!file.isFile()||!/\.(png|svg)$/i.test(file.name))continue;const id=file.name.replace(/\.(png|svg)$/i,'');if(!safeId(id))continue;const full=path.join(icons,file.name),stat=await fs.stat(full);if(stat.size>768*1024)continue;const data=await fs.readFile(full);entries.push({id,ext:path.extname(file.name).slice(1).toLowerCase(),data,...metadata(id)});}return entries;}
 return {init,info,check,enable,initialConnection,install,query,tooltip,icon,run,list,collect,collectMetadata,cancel,reloadLanguage,cachedArtwork,artworkMetadata};
}
module.exports={createFusion};
