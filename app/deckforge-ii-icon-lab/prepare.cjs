'use strict';
const fs=require('node:fs'),path=require('node:path');
const iiEditor=path.join(__dirname,'editor'),out=path.join(__dirname,'../deckforge-ii-lab-build');
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
for(const n of ['package.json','main.cjs','preload.cjs','view.js','lab.css','fixture.cjs','vendor','action-lab.js','press-engine.js','device-host.cjs','device-policy-ii.cjs','device-worker-ii.cjs','device-host-proxy-ii.cjs','page-ii.cjs','constants-ii.cjs','sysstats-ii.cjs','gif-budget-ii.js','marquee-gif.cjs','ha-host.cjs','github-host.cjs','credentials.cjs','settings-ui.js','github-ui.js','marquee-test.js','fusion-host.cjs','fusion-setup-log.cjs','fusion-ui.js','fusion-artwork.cjs','fusion-basic-art.cjs','prepare-actions.cjs','windows-file-open.cjs','windows-resources.cjs','windows-program.cjs','windows-registered-app.cjs','windows-folder.cjs','hotkeys-ii.cjs','windows-dispatch.cjs','d200x-wire-ii.cjs','d200x-wire-adapter-ii.cjs','sleep-trace-ii.cjs','update-check.cjs','sdk-state.cjs','color-dialog.cjs','color-ui.js','plugin-package.cjs','library-window.js','window-chrome.js','text-edit-menu.cjs','icon-pack-ii.cjs'])fs.cpSync(path.join(__dirname,n),path.join(out,n),{recursive:true});
// Stage the independent POP Lab display and the approved host test adapter.
const popSrc=path.join(__dirname,'../deckforge-ii-pop-lab'),popOut=path.join(out,'pop-test');fs.mkdirSync(popOut);
// The original popup's window geometry and 2% wheel inset define its editor diameter.
const popWindowSize=require(path.join(popSrc,'geometry.cjs')).popupBounds({x:500,y:500},{x:0,y:0,width:1000,height:1000}).width;
fs.appendFileSync(path.join(out,'lab.css'),'\n:root{--ii-pop-wheel-size:'+popWindowSize*.96+'px}\n');
for(const n of ['geometry.cjs','selection.js','style.css','renderer.js','index.html'])fs.copyFileSync(path.join(popSrc,n),path.join(popOut,n));
for(const n of ['knob-router.cjs','host.cjs','host-preload.cjs','host-input.js'])fs.copyFileSync(path.join(popSrc,'host-candidate',n),path.join(popOut,n));
const popHtml=path.join(popOut,'index.html');const originalPopHtml=fs.readFileSync(popHtml,'utf8');
const originalPopHub="<button id=\"close\" class=\"hub\" aria-label=\"팝업 닫기\"><span>POP</span><small id=\"version\"></small><small>닫기 ×</small></button>";if(!originalPopHtml.includes(originalPopHub))throw Error('POP hub staging anchor missing');
fs.writeFileSync(popHtml,originalPopHtml.replace(originalPopHub,"<div class=\"hub paged-hub\"><button id=\"page-prev\" type=\"button\" aria-label=\"이전 페이지\">‹</button><button id=\"page-next\" type=\"button\" aria-label=\"다음 페이지\">›</button><button id=\"close\" type=\"button\" aria-label=\"팝업 닫기\"><strong id=\"page-number\">1/1</strong><small>닫기</small><small id=\"version\" hidden></small></button></div>").replace("style-src 'self';","style-src 'self'; img-src data:;").replace('<script src="renderer.js" defer></script>','<script src="renderer.js" defer></script><script src="host-input.js" defer></script>'));
fs.appendFileSync(path.join(popOut,'style.css'),'\n.slot .art img{display:block;width:9vmin;height:9vmin;object-fit:contain}.slot>span:last-child{max-width:90%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.slot.pop-empty .art{opacity:.45}.slot.pop-frame{padding:3px;gap:0}.slot.pop-frame>.art{display:block;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;border-radius:12%}.slot.pop-frame>.art>img{width:100%;height:100%;object-fit:contain}.slot.pop-frame>span:last-child{display:none}\n');
require('node:child_process').execFileSync(process.execPath,['--test',path.join(popSrc,'host-candidate','knob-router.test.cjs')],{stdio:'inherit'});
// Copy only runtime files; test fixtures and development tests are not distributed.
const externalSrc=path.join(__dirname,'../deckforge-ii-plugin-host'),externalOut=path.join(out,'external');
fs.mkdirSync(externalOut);
for(const n of ['host.cjs','registry.cjs','settings.cjs','inspector.cjs','inspector-window.cjs','inspector-preload.cjs','visuals.cjs','device-output.cjs','device-raster.cjs','device-raster.html','page-router.cjs','system-bridge.cjs','window-services.cjs','external-runtime.cjs'])fs.copyFileSync(path.join(externalSrc,n),path.join(externalOut,n));
// Stage only the production Elgato modules alongside the existing common runtime.
const elgatoSrc=path.join(__dirname,'../deckforge-ii-elgato-host'),elgatoOut=path.join(out,'elgato');fs.mkdirSync(elgatoOut);
for(const n of ['host.cjs','registry.cjs','fleet.cjs','frames.cjs','inspector-window.cjs','archive.cjs','mixed-routing.cjs','node-runtime.cjs','node-runtime.json']){
 const source=fs.readFileSync(path.join(elgatoSrc,n),'utf8');
 const staged=source.replaceAll('../deckforge-ii-plugin-host/','../external/');
 if(n.endsWith('.cjs'))new (require('node:vm').Script)(staged,{filename:n});
 fs.writeFileSync(path.join(elgatoOut,n),staged);
}
const basicMenuAsset='fusion-basic-menu.streamDeckIconPack',basicMenuPath=path.join(__dirname,basicMenuAsset);
if(require('node:crypto').createHash('sha256').update(fs.readFileSync(basicMenuPath)).digest('hex')!=='773cbf6ba757edc4feed4b95bf34464b6359a30bf7f173075e8ddbc0ac6580df')throw Error('Fusion bundled menu pack checksum mismatch');
fs.copyFileSync(basicMenuPath,path.join(out,basicMenuAsset));
const ed=path.join(out,'editor');fs.mkdirSync(ed);
const lib=path.join(out,'lib');fs.mkdirSync(lib);
for(const n of ['deck.js','page.js','protocol.js'])fs.cpSync(path.join(__dirname,'lib',n),path.join(lib,n));
// Legacy deck/page consumers retain their path; all values come from the II module.
fs.writeFileSync(path.join(lib,'constants.js'),"'use strict';\nmodule.exports=require('../constants-ii.cjs');\n");
fs.writeFileSync(path.join(lib,'sysstats.js'),"'use strict';\nmodule.exports=require('../sysstats-ii.cjs');\n");
// Bind the independent wire codec only in the II staging tree; never edit I originals.
const iiDeckPath=path.join(lib,'deck.js');
let iiDeckSource=fs.readFileSync(iiDeckPath,'utf8');
function wireAnchor(from,to,count=1){
 if(iiDeckSource.split(from).length!==count+1)throw Error('II wire integration anchor mismatch: '+from);
 iiDeckSource=iiDeckSource.split(from).join(to);
}
wireAnchor("const P = require('./protocol');","const P = require('./protocol');\nconst IIWire = require('../d200x-wire-adapter-ii.cjs');");
wireAnchor("const reports = P.splitReports(P.encodeFrame(cmd, proto, payload));","const reports = IIWire.reports(cmd, proto, payload);\n    this._iiTraceTx?.(cmd, proto, payload, reports);");
wireAnchor("const frame = P.decodeReport(data[0] === 0 ? data.subarray(1) : data) || P.decodeReport(data);","const frame = IIWire.decodeFrame(data);\n    this._iiTraceRx?.(data, frame);");
wireAnchor("return devices.find((d) => d.interface === CONTROL_INTERFACE) || devices[0] || null;","return IIWire.selectDevice(devices);",2);
new (require('node:vm').Script)(iiDeckSource,{filename:'II staged deck.js'});
fs.writeFileSync(iiDeckPath,iiDeckSource);

fs.cpSync(path.join(__dirname,'editor','transport.cjs'),path.join(ed,'transport.cjs'));
fs.cpSync(path.join(__dirname,'device-sync-ii.js'),path.join(ed,'device-sync.js'));
// II-owned OLE helper host; compile the independent native source in Windows CI.
fs.copyFileSync(path.join(__dirname,'native-drop-host-ii.cjs'),path.join(ed,'native-drop-host-ii.cjs'));
for(const n of ['fusion-batch.js','fusion-drag.cjs','fusion-press.js','ai']){
 const p=path.join(iiEditor,n);if(fs.existsSync(p))fs.cpSync(p,path.join(ed,n),{recursive:true});
}
// Relocate existing approved UI files without changing bytes or packaged paths.
for(const n of ['style.css','deckforge-dialog.js','action-panel-icons.js','index.html','deck-core.js','editor.js'])fs.copyFileSync(path.join(iiEditor,n),path.join(ed,n));
for(const n of ['fonts','bundled'])fs.cpSync(path.join(iiEditor,n),path.join(ed,n),{recursive:true});
fs.mkdirSync(path.join(ed,'assets'),{recursive:true});
for(const n of ['deckforge-app.png','deckforge-tray.png'])fs.copyFileSync(path.join(iiEditor,'assets',n),path.join(ed,'assets',n));
// Preserve the existing Fusion preview asset without content changes.
fs.copyFileSync(path.join(iiEditor,'assets','fusion-manager-approved-preview.jpg.base64'),path.join(ed,'assets','fusion-manager-approved-preview.jpg.base64'));
// Browser script and CommonJS runtime are byte-identical copies of the II catalog.
fs.copyFileSync(path.join(out,'hotkeys-ii.cjs'),path.join(ed,'hotkeys-ii.js'));
const root=path.join(__dirname,'../..'),manager=path.join(out,'fusion-manager');fs.mkdirSync(manager);
for(const n of ['main.cjs','preload.cjs','index.html','renderer.js','menu-tree.cjs','command-curation.cjs','fusion-language-catalog.cjs','HELP.md','fusion-command-english-names-v1.json'])fs.copyFileSync(path.join(root,'tools/fusion-manager',n),path.join(manager,n));
for(const n of ['fusion-command-catalog-final.json','fusion-menu-catalog.json','fusion-ui-inventory.py'])fs.copyFileSync(path.join(root,'tools/fusion-mcp',n),path.join(manager,n));
fs.copyFileSync(path.join(iiEditor,'fusion-drag.cjs'),path.join(manager,'fusion-drag.cjs'));
for(const n of ['fusion-state-client.cjs','bundled-integration.cjs'])fs.copyFileSync(path.join(iiEditor,n),path.join(ed,n));
// Reuse the original initial-connection orchestration; II executes commands directly, without the legacy SDK plugin.
const setupFile=path.join(ed,'ai','fusion-setup.js');let setupSource=fs.readFileSync(setupFile,'utf8');
setupSource=replace(setupSource,"const plugin=await attempt(deps.plugin,'failed');","const plugin=deps.plugin?await attempt(deps.plugin,'failed'):'not-required';");
setupSource=replace(setupSource," add('SDK 플러그인',"," if(deps.plugin)add('SDK 플러그인',");
setupSource=setupSource.replaceAll("['existing','installed'].includes(plugin)","['existing','installed','not-required'].includes(plugin)").replaceAll("['installed','existing'].includes(plugin)","['installed','existing','not-required'].includes(plugin)");
fs.writeFileSync(setupFile,setupSource);
// Keep original manager and all its writes inside II; old generated cache remains read-only.
const mm=path.join(manager,'main.cjs');fs.writeFileSync(mm,fs.readFileSync(mm,'utf8').replace("const ownIconDir=()=>path.join(app.getPath('appData'),'DeckForge','Cache','Fusion','original');","const ownIconDir=()=>path.join(app.getPath('userData'),'Cache','Fusion','original');"));
// II manager uses the same artwork resolver as buttons; explicit updates only.
let mmSource=fs.readFileSync(mm,'utf8');
mmSource=replace(mmSource,"return (await readSaved(id))?.data||null;","if(integratedBridge)return integratedBridge('read-icon',id);return (await readSaved(id))?.data||null;");
mmSource=replace(mmSource,"if(!safeId(id))return {status:'invalid',id};","if(!safeId(id))return {status:'invalid',id};if(integratedBridge)return integratedBridge('collect-icon',id);");
mmSource=replace(mmSource," managerHandle('fusion-tooltip-read',"," managerHandle('fusion-command-insert',async(event,cmd)=>{if(!embeddedPanel||event.sender!==embeddedPanel.webContents||!integratedBridge||!safeId(cmd?.id)||typeof cmd.name!=='string'||!cmd.name.trim()||cmd.name.length>200)return false;return integratedBridge('insert-command',{id:cmd.id,name:cmd.name});});\n managerHandle('fusion-tooltip-read',");
fs.writeFileSync(mm,mmSource);
const mp=path.join(manager,'preload.cjs'),mr=path.join(manager,'renderer.js');
fs.writeFileSync(mp,replace(fs.readFileSync(mp,'utf8')," icon:id=>"," onArtworkChanged:fn=>ipcRenderer.on('ii:fusion-artwork-changed',()=>fn()),\n insertCommand:cmd=>ipcRenderer.invoke('fusion-command-insert',cmd),\n icon:id=>"));
let mrSource=fs.readFileSync(mr,'utf8').replace(/\r\n/g,'\n');
mrSource=replace(mrSource,'void collectVisibleFusionIconsAutomatically();','/* II: only explicit manual collection. */');
mrSource=replace(mrSource,'const iconCache=new Map(),iconPending=new Set();','const iconCache=new Map(),iconPending=new Set();let artGeneration=0;window.fusionManager.onArtworkChanged(()=>{artGeneration++;iconCache.clear();iconPending.clear();render();});');
mrSource=replace(mrSource,'iconPending.add(id);\n window.fusionManager.icon(id).then(data=>{','const generation=artGeneration;iconPending.add(id);\n window.fusionManager.icon(id).then(data=>{if(generation!==artGeneration)return;');
mrSource=replace(mrSource,"}).catch(()=>{if(!iconCache.has(id))iconCache.set(id,null)}).finally(()=>iconPending.delete(id));","}).catch(()=>{if(generation===artGeneration&&!iconCache.has(id))iconCache.set(id,null)}).finally(()=>{if(generation===artGeneration)iconPending.delete(id);});");
mrSource=replace(mrSource,"   card.onclick=()=>{showDetail(v)};\n   card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showDetail(v)}};\n   card.ondragstart=e=>{","   card.dataset.commandId=v.id;\n   let didDrag=false,inserting=false;\n   card.addEventListener('pointerdown',()=>{didDrag=false;hideTooltip();});\n   const insert=async()=>{if(inserting)return;inserting=true;hideTooltip();try{const ok=await window.fusionManager.insertCommand({id:v.id,name:v.ko||v.name||v.id});$('exploreStatus').textContent=ok?'명령 삽입 · 속성창에서 저장하세요.':'먼저 Fusion 명령을 등록할 버튼을 선택하세요.';}catch(e){$('exploreStatus').textContent=String(e.message||e);}finally{inserting=false;}};\n   card.onclick=()=>{if(!didDrag)void insert();};\n   card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)void insert();}};\n   card.ondragstart=e=>{didDrag=true;");
mrSource=replace(mrSource,'클릭하여 상세 정보, 드래그하여 등록','클릭 또는 드래그하여 삽입');
mrSource=replace(mrSource,"const description=await window.fusionManager.readTooltip(v.id).catch(()=>'');","const description=String(await window.fusionManager.readTooltip(v.id).catch(()=>'')).replace(/<br\\s*\\/?\\s*>/gi,'\\n').replace(/<\\/p\\s*>/gi,'\\n').replace(/<[^>]*>/g,'');");
fs.writeFileSync(mr,mrSource);
const managerHtml=path.join(manager,'index.html');let managerHtmlSource=fs.readFileSync(managerHtml,'utf8');
managerHtmlSource=replace(managerHtmlSource,'.command-card .cmd-art{width:24px;height:24px;object-fit:contain;pointer-events:none}','.command-card .cmd-art{width:28px;height:28px;object-fit:contain;flex-shrink:0;pointer-events:none}');
managerHtmlSource=replace(managerHtmlSource,'.command-card .cmd-art-missing{width:24px;height:24px;','.command-card .cmd-art-missing{width:28px;height:28px;flex-shrink:0;');
managerHtmlSource=replace(managerHtmlSource,"font-family:'Fusion Pretendard','Segoe UI','Malgun Gothic',sans-serif","font-family:'Fusion Pretendard','Fusion Noto Symbols','Fusion Noto Symbols 2','Segoe UI','Malgun Gothic',sans-serif");
managerHtmlSource=replace(managerHtmlSource,'</style>',"@font-face{font-family:'Fusion Noto Symbols';src:url('./fonts/NotoSansSymbols.ttf') format('truetype');font-weight:100 900}\\n@font-face{font-family:'Fusion Noto Symbols 2';src:url('./fonts/NotoSansSymbols2-Regular.ttf') format('truetype');font-weight:400}\\n:root{font-weight:400}button{font-weight:500}h1,h2,h3{font-weight:600}\\n</style>".replaceAll('\\n','\n'));
fs.writeFileSync(managerHtml,managerHtmlSource);
function change(file,fn){const p=path.join(ed,file);fs.writeFileSync(p,fn(fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n')));}
function replace(s,a,b){if(!s.includes(a))throw Error('UI integration anchor missing: '+a.slice(0,120));return s.replace(a,b);}
function span(s,a,b,next){const i=s.indexOf(a),j=s.indexOf(b,i);if(i<0||j<0)throw Error('UI integration span missing: '+a);return s.slice(0,i)+next+'\n'+s.slice(j);}
change('index.html',s=>{
 s=replace(s,'<script src="./hotkey-keys.js" defer></script>','<script src="./hotkeys-ii.js" defer></script>');
 s=replace(s,'<title>DeckForge — D200X 편집기</title>','<title>DeckForge II '+require('./package.json').version+' Beta</title>');
 s=replace(s,'<script src="./editor.js" defer></script>','<link rel="stylesheet" href="../lab.css"><script src="../color-ui.js" defer></script><script src="../view.js" defer></script><script src="../press-engine.js" defer></script><script src="../settings-ui.js" defer></script><script src="../github-ui.js" defer></script><script src="../marquee-test.js" defer></script><script src="../fusion-ui.js" defer></script><script src="../action-lab.js" defer></script><script src="../library-window.js" defer></script><script src="../window-chrome.js" defer></script><script src="./editor.js" defer></script>');
 s=replace(s,'<script src="./device-sync.js" defer></script>','<script src="../gif-budget-ii.js" defer></script><script src="./device-sync.js" defer></script>');
 s=replace(s,'<script src="./ai-launch.js" defer></script>','');
 s=replace(s,'<body>',"<body>\n  <header id=\"ii-window-titlebar\"><div class=\"ii-window-identity\"><img src=\"./assets/deckforge-app.png\" alt=\"\" draggable=\"false\"><strong>DeckForge II</strong><span id=\"ii-window-version\"></span></div><div class=\"ii-window-controls\" role=\"group\" aria-label=\"창 제어\"><button type=\"button\" id=\"ii-window-pin\" aria-label=\"항상 위\" aria-pressed=\"false\" title=\"항상 위 설정\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M16 3H8l1 7-4 4v2h14v-2l-4-4zM12 16v5\"/></svg></button><button type=\"button\" id=\"ii-window-min\" title=\"최소화\" aria-label=\"최소화\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M6 12h12\"/></svg></button><button type=\"button\" id=\"ii-window-max\" title=\"최대화\" aria-label=\"최대화\" aria-pressed=\"false\"><svg class=\"ii-max-symbol\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"6\" y=\"6\" width=\"12\" height=\"12\" rx=\"1\"/></svg><svg class=\"ii-restore-symbol\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"5\" y=\"9\" width=\"10\" height=\"10\" rx=\"1\"/><path d=\"M9 9V5h10v10h-4\"/></svg></button><button type=\"button\" id=\"ii-window-close\" title=\"닫기\" aria-label=\"닫기\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"m6 6 12 12M18 6 6 18\"/></svg></button></div></header>");
 s=replace(s,'class="icon-library-dialog" role="dialog" aria-modal="true"','class="icon-library-dialog" role="dialog" aria-modal="false"');
 s=replace(s,"<footer class=\"icon-library-footer\"><span id=\"icon-library-count\">아이콘 선택</span><button type=\"button\" id=\"icon-pack-check-updates\" title=\"NAS 스토어 업데이트 확인\">업데이트 확인</button><span class=\"icon-zoom\">⌕　⊕</span></footer>","<footer class=\"icon-library-footer\"><span id=\"icon-library-count\">아이콘 선택</span><button type=\"button\" id=\"ii-close-icon-library-footer\">닫기</button></footer>");
 s=replace(s,'<button class="active" type="button" aria-pressed="true">기본 액션</button><button type="button" aria-pressed="false" disabled title="이번 구현 범위에서 제외">플러그인</button>','<button class="active" type="button" aria-pressed="true">버튼</button><button type="button" aria-pressed="false">노브</button>');
 s=replace(s,'<p class="prototype-note">D200X 장치 확인 중 · 액션 실행은 아직 연결되지 않았습니다.</p>','');
 return s;
});
change('action-panel-icons.js',s=>replace(s,'["플러그인 · Home Assistant",["ha-toggle","ha-temp-humidity","ha-other"]]','["Home Assistant",["ha-toggle","ha-temp-humidity","ha-sensor","ha-other"]],["GitHub",["github-build","github-multi"]],["Fusion",["fusion-command"]]'));
change('deck-core.js',s=>{s=replace(s,s.includes("const PLUGIN_ACTION_IDS=['ha-toggle','ha-temp-humidity','sd-plugin'];")?"const PLUGIN_ACTION_IDS=['ha-toggle','ha-temp-humidity','sd-plugin'];":"const PLUGIN_ACTION_IDS=['ha-toggle','sd-plugin'];","const PLUGIN_ACTION_IDS=['ha-toggle','ha-temp-humidity','ha-sensor','ha-other','github-build','github-multi','fusion-command','sd-plugin'];");s=replace(s,s.includes("'ha-toggle':{entityId:''},'ha-temp-humidity':{deviceId:'',temperatureEntityId:'',humidityEntityId:'',showTemperature:true,showHumidity:true},")?"'ha-toggle':{entityId:''},'ha-temp-humidity':{deviceId:'',temperatureEntityId:'',humidityEntityId:'',showTemperature:true,showHumidity:true},":"'ha-toggle':{entityId:''},","'ha-toggle':{entityId:'',linked:[],only:'both'},'ha-temp-humidity':{deviceId:'',temperatureEntityId:'',humidityEntityId:'',showTemperature:true,showHumidity:true},'ha-sensor':{entityId:'',sensorIds:[]},'ha-other':{entityId:'',service:''},'github-build':{repository:'',workflow:'',branch:'',label:''},'github-multi':{targets:[]},'fusion-command':{commandId:'',commandName:'',tooltip:''},");s=replace(s,s.includes("'previous','next','goto','profile','sleep','ha-toggle','ha-temp-humidity'];")?"'previous','next','goto','profile','sleep','ha-toggle','ha-temp-humidity'];":"'previous','next','goto','profile','sleep','ha-toggle'];","'previous','next','goto','profile','sleep','ha-toggle','ha-temp-humidity','ha-sensor','ha-other','github-build','github-multi','fusion-command'];");return s;});
change('deck-core.js',s=>s.replaceAll('image\\/png;base64','image\\/(?:png|gif);base64'));
change('deck-core.js',s=>{
 s=replace(s,"    if(row.slice(0,13).some(x=>x?.type==='indicator'))return 'existing';","    if(row.slice(0,13).some((x,i)=>(x||pins?.[i])?.type==='indicator'))return 'existing';");
 s=replace(s,"  function migrateIndicators(state,value){","  // Remove only exact copies of a visible pinned indicator. Distinct local\n  // artwork/assignments and all non-indicator actions are retained.\n  function reconcilePinnedIndicatorCopies(state){\n    for(const row of state.pages||[]){\n      for(let i=0;i<13;i++){\n        const pin=state.pinned?.[i];\n        if(pin?.type!=='indicator')continue;\n        const equal=item=>item?.type==='indicator'&&JSON.stringify(cleanAction(item))===JSON.stringify(cleanAction(pin));\n        if(row[i]&&!equal(row[i]))continue;\n        for(let j=0;j<13;j++)if(equal(row[j]))row[j]=null;\n      }\n    }\n  }\n  function migrateIndicators(state,value){");
 s=replace(s,"    // Legacy pins are materialized in the exact slots where they used to show.\n    // Never overwrite a page-local item; don't manufacture additional indicators.\n    for(let i=0;i<13;i++){\n      const pin=state.pinned?.[i];\n      if(pin?.type!=='indicator')continue;\n      for(const row of state.pages)if(!row[i])row[i]=copy(pin);\n      state.pinned[i]=null;\n    }","    // II explicitly supports shared indicator pins; keep them through reload.\n    reconcilePinnedIndicatorCopies(state);");
 s=replace(s,"    reconcilePinnedIndicatorCopies(state);\n  }\n  function indicatorPinState","    reconcilePinnedIndicatorCopies(state);\n    // Legacy ordinary pinning left an identical local source behind.\n    // Preserve different local actions and distinct SDK instances.\n    for(const row of state.pages||[])for(let i=0;i<13;i++){\n      const pin=state.pinned?.[i],local=row[i];\n      if(pin&&local&&pin.type!=='indicator'&&JSON.stringify(local)===JSON.stringify(pin))row[i]=null;\n    }\n    if(!findIndicator(state)&&state.indicatorCommon?.autoAdd)updateIndicatorCommon(state,null,{autoAdd:false});\n  }\n  function indicatorPinState");
 s=span(s,'  function indicatorPinState(state,index){','  function currentActions(state){',"  // Shared root-slot policy. A page-local override always wins.\n  function pinnedSlotState(state,index){\n    if(state.folderPath?.length||!Number.isInteger(index)||index<0||index>=13)return {checked:false,blocked:true,hasPin:false};\n    const local=state.pages?.[state.page]?.[index],pin=state.pinned?.[index];\n    return {checked:!!pin&&!local,blocked:!!pin&&!!local,hasPin:!!pin};\n  }\n  function disableIndicatorAutoAdd(state,item){\n    if(item?.type==='indicator')updateIndicatorCommon(state,item,{autoAdd:false});\n  }\n  function changePinnedSlot(state,index,operation){\n    const info=pinnedSlotState(state,index),row=state.pages?.[state.page];\n    if(!row||state.folderPath?.length||!Number.isInteger(index)||index<0||index>=13)return false;\n    const pin=state.pinned?.[index],local=row[index];\n    if(operation==='pin'){\n      if(info.hasPin||!local)return false;\n      if(!Array.isArray(state.pinned))state.pinned=Array(14).fill(null);\n      state.pinned[index]=local;row[index]=null;\n      if(local.type==='indicator')reconcilePinnedIndicatorCopies(state);\n    }else if(operation==='unpin'){\n      if(!info.checked)return false;\n      row[index]=pin;state.pinned[index]=null;disableIndicatorAutoAdd(state,pin);\n    }else if(operation==='delete'){\n      if(!pin)return false;\n      state.pinned[index]=null;disableIndicatorAutoAdd(state,pin);\n    }else return false;\n    return true;\n  }\n  function indicatorPinState(state,index){\n    const info=pinnedSlotState(state,index);\n    return {checked:info.checked&&state.pinned?.[index]?.type==='indicator',blocked:info.blocked||info.hasPin&&state.pinned?.[index]?.type!=='indicator'};\n  }\n  function setIndicatorPinned(state,index,enabled){\n    if(visibleActions(state)[index]?.type!=='indicator')return false;\n    return changePinnedSlot(state,index,enabled?'pin':'unpin');\n  }\n  function togglePinned(state,index){\n    return changePinnedSlot(state,index,pinnedSlotState(state,index).checked?'unpin':'pin');\n  }\n");
 s=replace(s,'indicatorPinState,setIndicatorPinned,','indicatorPinState,setIndicatorPinned,pinnedSlotState,changePinnedSlot,disableIndicatorAutoAdd,');
 s=replace(s,"      updateIndicatorCommon(state,item,{autoAdd:false});\n      for(const row of rows)", "      updateIndicatorCommon(state,item,{autoAdd:false});\n      if(!folder)for(let i=0;i<13;i++)if(pins?.[i]?.type==='indicator'&&changePinnedSlot(state,i,'delete'))result.removed++;\n      for(const row of rows)");
 s=replace(s,"      const design=copy(item);\n      for(const row of rows)", "      const design=copy(item);\n      if(!folder)for(const pin of pins||[])if(pin?.type==='indicator'){if(pin!==item)copyIndicatorDesign(pin,design);result.updated++;}\n      for(const row of rows)");
 s=replace(s,"const indicatorTemplate=findIndicator(state),common=(state.indicatorCommon||indicatorTemplate)?indicatorCommon(state):null;","const indicatorTemplate=findIndicator(state),common=(state.indicatorCommon||indicatorTemplate)?indicatorCommon(state):null;if(common&&!indicatorTemplate)common.autoAdd=false;");
 return s;
});
change('editor.js',s=>{
 s=replace(s,"function wideUnsavedWarningActive(){return document.querySelector('#inspector-unsaved-dialog')?.open===true;}","function wideUnsavedWarningActive(){return inspectorSession?.dirty===true||document.querySelector('#inspector-unsaved-dialog')?.open===true;}");
 s=replace(s,"function refreshWideUnsavedWarning(){\n  renderGrid();","function refreshWideUnsavedWarning(){\n  renderGrid([13]);");
 s=replace(s,"function revealWideUnsavedWarning(){\n  window.deckBridge","window.IIHandleUnsavedWarningInput=event=>handleWideWarningInput(event,false);\nfunction revealWideUnsavedWarning(){\n  if(inspectorSession?.dirty&&!document.querySelector('#inspector-unsaved-dialog'))showInspectorLeaveDialog(()=>{},true);\n  window.deckBridge");
 s=replace(s,"function updateInspectorSaveButtons(){\n  const dirty=inspectorSession?.dirty===true;","function syncIIUnsavedState(){\n  const dirty=inspectorSession?.dirty===true;\n  if(syncIIUnsavedState.last===dirty)return;\n  syncIIUnsavedState.last=dirty;\n  if(dirty){window.deckBridge?.popTestInvalidate?.();window.iconLabCancelPhysical?.();window.clearD200XOpenAppHolds?.('unsaved');window.clearD200XSidePresses?.();window.clearD200XFusionPresses?.();}\n  if(window.scheduleD200XWarningSync)refreshWideUnsavedWarning();\n}\nfunction updateInspectorSaveButtons(){\n  const dirty=inspectorSession?.dirty===true;\n  syncIIUnsavedState();");
 s=replace(s,"  render();beginInspectorSession();\n}\nfunction showInspectorLeaveDialog","  render();beginInspectorSession();syncIIUnsavedState();\n}\nfunction showInspectorLeaveDialog");
 s=replace(s,"function showInspectorLeaveDialog(onProceed){","function iiUnsavedDetails(){\n  const previous=JSON.parse(inspectorSession.snapshot),current=JSON.parse(JSON.stringify(state));\n  const index=previous.selected,profile=previous.profileNames?.find(p=>p.id===previous.profileId)?.name;\n  const folder=DeckCore.activeFolder(previous);\n  const location=[profile||'프로필','페이지 '+(previous.page+1),...(folder?['덱 폴더 '+(folder.title||'(이름 없음)'),'폴더 페이지 '+((folder.pageIndex||0)+1)]:[]),\n    Number.isInteger(index)?index<14?(index===13?'와이드 버튼':(index+1)+'번 버튼'):index<16?'물리 단추 '+(index-13):'노브 '+(index-15):'대상 미확인'].join(' · ');\n  const sameTarget=previous.profileId===current.profileId&&previous.page===current.page&&JSON.stringify(previous.folderPath||[])===JSON.stringify(current.folderPath||[])&&index===current.selected;\n  const at=s=>Number.isInteger(index)?index<14?DeckCore.visibleActions(s)[index]:DeckCore.controlBinding(s,index):null;\n  const before=at(previous),after=sameTarget?at(current):null;\n  const describe=a=>a?.title||ACTIONS.get(a?.type)?.label||a?.type||'미설정';\n  const action=index>=14?'물리 조작 속성':describe(after||before);\n  const names={title:'제목',titleStyle:'제목 스타일',icon:'아이콘',background:'배경',keyBackground:'배경',settings:'액션 설정',type:'액션 종류',pressActions:'누름별 액션',pressMeta:'누름 설정',double:'두 번 누르기',hold:'길게 누르기',down:'누르기',left:'왼쪽 회전',right:'오른쪽 회전',holdLeft:'누른 채 왼쪽',holdRight:'누른 채 오른쪽',keyPressIcons:'Key Up/Down 아이콘',sdkStateIcons:'상태 아이콘',app:'프로그램',path:'경로',commandId:'명령',commandName:'명령 이름',marquee:'마퀴',color:'색상',size:'크기',fontSize:'글자 크기',pages:'페이지',pinned:'고정 버튼',controls:'물리 조작 설정',selected:'선택 위치',folderPath:'폴더 경로',profileId:'프로필',wideDisplay:'와이드 설정'};\n  const label=k=>Object.hasOwn(names,k)?names[k]:k;\n  const changed=new Set();\n  function walk(a,b,parts){\n    if(JSON.stringify(a)===JSON.stringify(b))return;\n    if(changed.size>=24){changed.add('추가 변경 항목 있음');return;}\n    if(parts.length>=4||a===null||b===null||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)||Array.isArray(b)){\n      changed.add(parts.length?parts.map(label).join(' › '):'액션 구성');return;\n    }\n    for(const k of new Set([...Object.keys(a),...Object.keys(b)]))walk(a[k],b[k],[...parts,k]);\n  }\n  if(sameTarget)walk(before,after,[]);\n  // Report only names of changed fields, never arbitrary values such as tokens or image data.\n  const groups=[...new Set([...Object.keys(previous),...Object.keys(current)])].filter(k=>JSON.stringify(previous[k])!==JSON.stringify(current[k])).map(label);\n  return {location,action,fields:[...changed],groups,sameTarget};\n}\nfunction iiAppendUnsavedDetails(message){\n  const section=document.createElement('div');section.className='ii-unsaved-details';\n  try{\n    const detail=iiUnsavedDetails();\n    const line=(label,value)=>{const p=document.createElement('p');const strong=document.createElement('strong');strong.textContent=label+' ';p.append(strong,document.createTextNode(value));section.append(p);};\n    line('대상:',detail.location);line('액션:',detail.action);\n    line('변경 항목:',detail.fields.length?detail.fields.join(' / '):'선택한 속성에서 직접 확인된 변경 없음');\n    if(detail.groups.length)line('변경된 저장 영역:',detail.groups.join(' / '));\n    if(!detail.sameTarget)line('주의:','현재 선택과 저장 전 대상이 다릅니다. 확인 후 저장하세요.');\n  }catch{section.textContent='변경된 항목을 자동으로 확인하지 못했습니다. 속성창을 확인하세요.';}\n  message.after(section);\n}\nfunction showInspectorLeaveDialog(onProceed,reviewOnly=false){");
 s=replace(s,"message.textContent='변경한 내용이 저장되지 않았습니다. 저장하지 않고 이동하시겠습니까?';","message.textContent=reviewOnly?'변경된 항목을 확인한 후 저장하거나 편집을 계속하세요.':'변경한 내용이 저장되지 않았습니다. 저장하지 않고 이동하시겠습니까?';");
 s=replace(s,"  add('취소',()=>{});\n  add('저장 안 함',()=>{discardInspector();onProceed();});\n  add('저장 후 이동',()=>{saveInspector();if(!inspectorSession?.dirty)onProceed();},true);\n  dialog.append(title,message,actions);","  add(reviewOnly?'변경된 속성창 열기':'취소',()=>{updateInspectorSaveButtons();document.querySelector('#inspector .inspector-save:not(:disabled)')?.focus();});\n  add(reviewOnly?'변경 취소':'저장 안 함',()=>{discardInspector();onProceed();});\n  add(reviewOnly?'저장':'저장 후 이동',()=>{saveInspector();if(!inspectorSession?.dirty)onProceed();},true);\n  dialog.append(title,message,actions);iiAppendUnsavedDetails(message);");

 s=replace(s,"    root.className=\"inspector empty\";root.textContent=state.selected===null?\"버튼을 선택하세요\":\"액션을 끌어 이 키에 놓으세요\";","    root.className=\"inspector empty\";const brand=document.createElement(\"div\");brand.className=\"ii-empty-brand\";brand.innerHTML='<img src=\"./assets/deckforge-app.png\" alt=\"\" draggable=\"false\"><span>DeckForge <strong>II</strong></span>';root.append(brand);");
 s=replace(s,"document.title='DeckForge '+version+' — D200X 편집기';","document.title='DeckForge II '+version+' Beta';");
 // Hover during drag is visual only; do not select or persist a physical target.
 s=replace(s,"    button.addEventListener(\"dragenter\",()=>{\n      // Reveal the gesture targets below while an action is dragged over\n      // the physical button/knob, without replacing the drop target.\n      if(state.selected!==index){\n        if(inspectorSession?.dirty)return;\n        state.selected=index;controlGesture='down';\n        persist();renderControlInspector();\n      }\n    });","    button.addEventListener(\"dragenter\",event=>{if(Array.from(event.dataTransfer?.types||[]).includes('application/x-d200x-action')&&window.IIExternalAssignments.dragAllowed(event,index))button.classList.add('drag-over');});");
 s=replace(s,'    button.addEventListener("dragover",event=>{event.preventDefault();button.classList.add("drag-over");});','    button.addEventListener("dragover",event=>{if(!Array.from(event.dataTransfer?.types||[]).includes("application/x-d200x-action")||!window.IIExternalAssignments.dragAllowed(event,index))return;event.preventDefault();event.dataTransfer.dropEffect="copy";button.classList.add("drag-over");});');
 s=replace(s,'      if(isAssignableAction(id))controlDrop(index,id);','      if(/^(?:ulanzi|elgato)::/.test(String(id)))window.IIExternalAssignments.assign(id,index);else if(isAssignableAction(id))controlDrop(index,id);');
 s=replace(s,'    button.addEventListener("click",()=>choose(index));','    button.addEventListener("click",()=>choose(index));\n    button.addEventListener("dblclick",event=>{event.preventDefault();window.IIEditorDoubleClick.activate(index);});');
 s=span(s,'function removeSlotAction(index){','function removeControlAction(index,gesture=',"function commitPinnedSlot(index,operation){\n  if(inspectorSession?.dirty){showInspectorLeaveDialog(()=>commitPinnedSlot(index,operation));return false;}\n  if(inspectorEditing)return false;\n  const before=clone(state),session=inspectorSession,oldContext=sdkContext(index);\n  if(!DeckCore.changePinnedSlot(state,index,operation))return false;\n  inspectorSession=null;\n  if(!persist(false)){state=before;inspectorSession=session;render();return false;}\n  clearSdkVisualContext(oldContext);window.scheduleDeckSync?.(0);render();return true;\n}\nfunction removeSlotAction(index){\n  if(reservedWideSlot(index))return false;\n  if(inspectorSession?.dirty){showInspectorLeaveDialog(()=>removeSlotAction(index));return false;}\n  const pin=DeckCore.pinnedSlotState(state,index);\n  if(pin.checked){\n    if(!confirm('모든 페이지의 고정 버튼을 삭제하시겠습니까?'))return false;\n    return commitPinnedSlot(index,'delete');\n  }\n  if(!currentPage()?.[index])return false;\n  if(!confirm('이 동작을 삭제하시겠습니까?'))return false;\n  return setItem(index,null)===true;\n}\n");
 s=replace(s,"    if(!state.folderPath?.length&&item.type!=='indicator')add(state.pinned?.[index]?\"고정 해제\":\"고정\",()=>{\n      if(state.pinned?.[index])clearOldSdkVisual(index);\n      if(DeckCore.togglePinned(state,index)){persist();render();}\n    });","    const pin=DeckCore.pinnedSlotState(state,index);\n    if(!state.folderPath?.length)add(pin.checked?'고정 해제':'고정',pin.blocked?null:()=>commitPinnedSlot(index,pin.checked?'unpin':'pin'));\n    if(pin.hasPin)add('모든 페이지의 고정 버튼 삭제',()=>{\n      if(confirm('모든 페이지의 고정 버튼을 삭제하시겠습니까? 별도로 등록한 페이지별 버튼은 유지됩니다.'))commitPinnedSlot(index,'delete');\n    });");
 s=replace(s,"    if(!state.folderPath?.length&&state.pinned?.[index])add(\"고정 버튼 초기화\",()=>{\n      const reset=()=>{\n        if(!confirm('이 위치의 모든 페이지 고정 설정만 초기화할까요? 페이지별 설정은 유지됩니다.'))return;\n        const before=clone(state);clearOldSdkVisual(index);state.pinned[index]=null;inspectorSession=null;\n        if(!persist())state=before;render();\n      };\n      if(inspectorSession?.dirty)showInspectorLeaveDialog(reset);else reset();\n    });\n",'');
 s=replace(s,"    page[index]=item;state.selected=index;\n    if(!persist(false)){","    if(previous?.type==='indicator'&&item?.type!=='indicator')DeckCore.disableIndicatorAutoAdd(state,previous);\n    page[index]=item;state.selected=index;\n    if(!persist(false)){");
 s=replace(s,"  clipboard=clone(item);clipboardMode='cut';\n  page[index]=null;state.selected=index;","  const oldCommon=state.indicatorCommon;\n  clipboard=clone(item);clipboardMode='cut';\n  DeckCore.disableIndicatorAutoAdd(state,item);page[index]=null;state.selected=index;");
 s=replace(s,"    page[index]=item;state.selected=previousSelected;clipboard=previousClipboard;clipboardMode=previousClipboardMode;","    page[index]=item;state.selected=previousSelected;clipboard=previousClipboard;clipboardMode=previousClipboardMode;\n    if(oldCommon)state.indicatorCommon=oldCommon;else delete state.indicatorCommon;");
 s=replace(s,"  const page=currentPage(),previous=page[index],selected=state.selected,previousTab=activePressTab,previousSession=inspectorSession;","  const shared=!immediate&&DeckCore.pinnedSlotState(state,index).checked;\n  const page=shared?state.pinned:currentPage(),previous=page[index],selected=state.selected,previousTab=activePressTab,previousSession=inspectorSession;");
 s=replace(s,"  else if(!currentPage()[index]&&state.pinned?.[index]===root){","  else if(!shared&&!currentPage()[index]&&state.pinned?.[index]===root){");
 s=replace(s,"      currentPage()[index]=replacement;\n      root=replacement;","      page[index]=replacement;\n      root=replacement;");
 s=replace(s,"        const id=DeckCore.createProfile(state,name,true,profile.id);\n        if(id){DeckCore.switchProfile(state,id);persist();render();}","        await window.IIExternalAssignments.duplicateProfile(name,profile.id);");
 // Reuse the original embedded Fusion panel geometry and integrate the II inspector transaction.
 s=replace(s,"  if($('inspector')?.contains(target))return true;","  if($('inspector')?.contains(target)||target?.closest?.('#fusion-inline-panel'))return true;");
 s=replace(s,"  document.querySelectorAll('.inspector-save,.inspector-cancel').forEach(button=>{button.disabled=!dirty;});","  document.querySelectorAll('.inspector-save,.inspector-cancel').forEach(button=>{button.disabled=!dirty&&!window.IIFusion.panelOpen();});");
 s=replace(s,"  const cancel=createInspectorCommand('취소',discardInspector,'inspector-cancel',!inspectorSession?.dirty);","  const cancel=createInspectorCommand('취소',()=>{discardInspector();if(window.IIFusion.panelOpen())void window.IIFusion.close().catch(e=>window.d200xActionStatus(String(e.message||e)));},'inspector-cancel',!inspectorSession?.dirty);");
 s=replace(s,'  // Device image sync is independent from the committed SDK configuration.\n  scheduleSdkSync();','  // Device image sync is independent from the committed SDK configuration.\n  scheduleSdkSync();window.scheduleDeckSync?.(0);');
 s=replace(s,"  const save=createInspectorCommand('저장',saveInspector,'inspector-save',!inspectorSession?.dirty);","  const save=createInspectorCommand('저장',()=>{saveInspector();if(!inspectorSession?.dirty&&window.IIFusion.panelOpen())void window.IIFusion.close().catch(e=>window.d200xActionStatus(String(e.message||e)));},'inspector-save',!inspectorSession?.dirty);");
 s=replace(s,"   last='';\n   if(open){observer.observe","   last='';updateInspectorSaveButtons();\n   if(open){observer.observe");
 // POP can coexist with the manager only while its exact nonmodal editor owns the panel.
 s=replace(s,"const blocked=[...document.querySelectorAll(overlaySelector)].some(node=>{","const blocked=[...document.querySelectorAll(overlaySelector)].some(node=>{\n     if(window.IIPopFusionPanelOwnsDialog?.(node))return false;");
 s=replace(s,"open=value===true;panel.hidden=!open;app.classList.toggle('fusion-inline-open',open);","open=value===true;panel.hidden=!open;app.classList.toggle('fusion-inline-open',open);if(!open)window.IIPopFusionPanelClosed?.();");
 s=replace(s,"$('fusion-inline-close').addEventListener('click',()=>window.deckBridge?.closeFusionManager?.()","$('fusion-inline-close').addEventListener('click',()=>window.IIFusion.close()");
 s=replace(s,"function renderInspector(){\n  beginInspectorSession();","function renderInspector(){\n  beginInspectorSession();window.IIFusion.syncTarget();");
 s=replace(s,"    setPressSlot(state.selected,activePressTab,newAction(id),true);","    if(setPressSlot(state.selected,activePressTab,newAction(id),true)&&id==='fusion-command')window.iconLabConfigureIntegration(id,state.selected);");
 // II non-modal icon library; keep I source untouched.
 s=replace(s,"let librarySession=null;","let librarySession=null,iiLibraryPickEpoch=0;");
 s=replace(s,"  libraryTarget=item;\n  librarySession=inspectorSession;\n  libraryStateKey=stateKey;\n  $(\"icon-library-search\").value=\"\";","  const reuse=!$('icon-library').hidden&&librarySession===inspectorSession&&libraryTarget===item;\n  ++iiLibraryPickEpoch;libraryTarget=item;\n  librarySession=inspectorSession;\n  libraryStateKey=stateKey;\n  if(reuse){window.IILibraryWindow.fit();$('icon-library-search').focus();return;}\n  $(\"icon-library-search\").value=\"\";");
 s=replace(s,"  openAnchoredIconDialog($(\"icon-library\"),trigger,360);","  window.IILibraryWindow.open();");
 s=replace(s,"  closeAnchoredIconDialog($(\"icon-library\"));libraryTarget=null;libraryStateKey=null;librarySession=null;","  ++iiLibraryPickEpoch;window.IILibraryWindow.close();libraryTarget=null;libraryStateKey=null;librarySession=null;");
 s=replace(s,"  beginInspectorSession();window.IIFusion.syncTarget();\n  inspectorListener.abort();","  beginInspectorSession();window.IIFusion.syncTarget();\n  if(!$('icon-library').hidden){if(!inspectorPickerCurrent(librarySession,libraryTarget))closeIconLibrary();else window.IILibraryWindow.schedule();}\n  inspectorListener.abort();");
 s=replace(s,"        const target=libraryTarget,session=librarySession;\n        if(!target||!inspectorPickerCurrent(session,target))return;","        const target=libraryTarget,session=librarySession,pickKey=libraryStateKey,epoch=++iiLibraryPickEpoch;\n        const current=()=>epoch===iiLibraryPickEpoch&&!$('icon-library').hidden&&inspectorPickerCurrent(session,target);\n        if(!target||!current())return;");
 s=replace(s,"          const png=await rasterizeIcon(icon.image);\n          if(!inspectorPickerCurrent(session,target))return;","          const png=await rasterizeIcon(icon.image);\n          if(!current())return;");
 s=replace(s,"            target.settings.sdkStateIcons??={};\n            target.settings.sdkStateIcons[libraryStateKey]={kind:'file',value:png,packId:pack.id};\n            if(companion&&pair&&target.settings?.actionUUID!=='com.deckforge.native.home-assistant.other'){\n              const oppositePng=await rasterizeIcon(companion.image);\n              if(!inspectorPickerCurrent(session,target))return;\n              applyMatchedStateIcons(target.settings,pair,png,oppositePng,pack.id);\n            }","            const oppositePng=companion&&pair&&target.settings?.actionUUID!=='com.deckforge.native.home-assistant.other'?await rasterizeIcon(companion.image):null;\n            if(!current())return;\n            target.settings.sdkStateIcons??={};\n            target.settings.sdkStateIcons[libraryStateKey]={kind:'file',value:png,packId:pack.id};\n            if(oppositePng)applyMatchedStateIcons(target.settings,pair,png,oppositePng,pack.id);");
 s=replace(s,"          persistInspectorChange();render();closeIconLibrary();","          persistInspectorChange();render();window.IILibraryWindow.schedule();");
 s=replace(s,"  for(const id of ['icon-library','icon-maker']){","  window.IILibraryWindow.schedule();\n  for(const id of ['icon-maker']){");
 s=replace(s,"if(event.key===\"Escape\"&&!$(\"icon-library\").hidden)closeIconLibrary();","if(event.key===\"Escape\"&&!$(\"icon-library\").hidden){event.preventDefault();closeIconLibrary();}");
 // HA purpose packs also support numbered suffixes.
 s=replace(s,"function iconPairType(icon){","function iconPairType(icon,pack=null){");
 s=replace(s,"  const parsedFile=/^(.+?)[_\\-\\s]+(off|on)$/i.exec(withoutExt);","  const numeric=pack?.purpose==='home-assistant'?/^(.+?)[_\\-\\s]+(1|2)$/.exec(withoutExt):null;if(numeric)return {base:numeric[1].toLowerCase(),state:numeric[2]==='1'?'on':'off',directory,source:'number'};\n  const parsedFile=/^(.+?)[_\\-\\s]+(off|on)$/i.exec(withoutExt);");
 s=s.replaceAll('iconPairType(icon);','iconPairType(icon,pack);').replaceAll('iconPairType(other);','iconPairType(other,pack);').replaceAll('iconPairType(candidate)?','iconPairType(candidate,pack)?').replaceAll('pair:iconPairType(icon)','pair:iconPairType(icon,pack)');
 s=replace(s,"    const originLabel=document.createElement('span');originLabel.className='icon-group-count';originLabel.textContent=provenance;originLabel.title=provenance;","    title.title=pack.name+' · '+pack.version+' · '+provenance;");
 s=replace(s,"title.append(arrow,name,amount,originLabel);","title.append(arrow,name,amount);");
 s=replace(s,"const expandedIconPacks=new Set();","const expandedIconPacks=new Set();\nconst iiIconPackExpansionKey='deckforge-ii-icon-pack-expanded-v1';\nfunction restoreIIIconPackExpansion(){expandedIconPacks.clear();try{const saved=JSON.parse(localStorage.getItem(iiIconPackExpansionKey)||'[]');if(Array.isArray(saved))for(const id of saved)if(typeof id==='string')expandedIconPacks.add(id);}catch(error){console.warn('Icon pack expansion restore failed',error);}}\nfunction saveIIIconPackExpansion(){try{localStorage.setItem(iiIconPackExpansionKey,JSON.stringify([...expandedIconPacks]));}catch(error){console.warn('Icon pack expansion save failed',error);}}");
 s=replace(s,"  expandedIconPacks.clear();\n  renderIconLibrary();","  restoreIIIconPackExpansion();\n  renderIconLibrary();");
 s=replace(s,"else expandedIconPacks.add(pack.id);","else expandedIconPacks.add(pack.id);\n      saveIIIconPackExpansion();");
 s=span(s,"      for(const [mode,label] of [['zip','ZIP'],['folder','폴더']]){","      if(pack.source!=='bundled'){","");
 s=replace(s,"const name=document.createElement('span');name.textContent=pack.name+' · '+pack.version;","const name=document.createElement('span');name.className='ii-icon-group-name';name.textContent=pack.name;");
 s=replace(s,"target.settings.sdkStateIcons[libraryStateKey]={kind:'file',value:png,packId:pack.id};","target.settings.sdkStateIcons[libraryStateKey||'off']={kind:'file',value:png,packId:pack.id};if(target.type==='ha-toggle'&&pack.purpose==='home-assistant'&&!companion){target.settings.sdkStateIcons.off={kind:'file',value:png,packId:pack.id};target.settings.sdkStateIcons.on={kind:'file',value:png,packId:pack.id};}");
 s=replace(s,"  for(const pack of importedIconPacks){\n    const matching=pack.icons.filter(icon=>{","  for(const pack of window.IILibraryWindow.orderPacks(importedIconPacks)){\n    const matching=pack.icons.filter(icon=>{");
 s=replace(s,"title.append(arrow,name,amount);","title.append(arrow,name);");
 s=replace(s,"      if(pack.source!=='bundled'){","      if(pack.source!=='bundled'&&pack.source!=='user'){");
 s=replace(s,"      heading=wrapper;","      window.IILibraryWindow.bindPackHeader(wrapper,title,amount,pack,importedIconPacks,renderIconLibrary);\n      heading=wrapper;");
 s=replace(s,"      grid.append(tile);\n    }\n    if(matching.length>limit){","      if(pack.source==='user'){tile.title+=' · 우클릭: 보관 이미지 삭제';tile.addEventListener('contextmenu',async event=>{event.preventDefault();event.stopPropagation();if(!window.confirm('이 보관 이미지를 삭제하시겠습니까? 기존 버튼 이미지는 유지됩니다.'))return;try{await window.deckBridge.removeUserImage(icon.filename);await refreshImportedIconPacks();}catch(error){window.d200xActionStatus?.('이미지 삭제 실패: '+String(error?.message||error));}});}\n      grid.append(tile);\n    }\n    if(matching.length>limit){");
 s=replace(s,"  if(!dialog)return false;\n  const anchored=!!(trigger?.isConnected&&appearanceIconAnchor(trigger,$('inspector')));","  if(!dialog)return false;\n  if(overlay.id==='icon-maker'&&!overlay.hidden)return window.IILibraryWindow.positionMaker();\n  const anchored=!!(trigger?.isConnected&&appearanceIconAnchor(trigger,$('inspector')));");
 s=replace(s,"  return window.deckBridge.chooseImportFile(kind);","  const chosen=await window.deckBridge.chooseImportFile(kind);if(chosen?.dataUrl)void refreshImportedIconPacks();return chosen;");
 s=replace(s,"      if(!image){alert(\"클립보드에 이미지가 없습니다.\");return;}\n      applyStateIconData","      if(!image){alert(\"클립보드에 이미지가 없습니다.\");return;}\n      void refreshImportedIconPacks();\n      applyStateIconData");
 // HA state cards must use the same independent OFF/ON storage as other stateful actions.
 s=replace(s,"['off','on'].includes(libraryStateKey)&&['sd-plugin','timer','hotkey-switch'].includes(target.type)","(['off','on'].includes(libraryStateKey)&&['sd-plugin','timer','hotkey-switch','ha-toggle'].includes(target.type)||target.type==='ha-toggle'&&pack.purpose==='home-assistant')");
 s=replace(s,'["플러그인 · Home Assistant", [["ha-toggle","HA 장치 켜기/끄기","⌂"],["ha-temp-humidity","HA 온습도 표시","℃"]]]','["Home Assistant", [["ha-toggle","스위치 기기","⌂"],["ha-temp-humidity","온습도 표시","℃"],["ha-sensor","센서 기기","◉"],["ha-other","기타 기기","▣"]]],["GitHub",[["github-build","빌드 상태","⌘"],["github-multi","다중 저장소 빌드 상태","⌘"]]],["Fusion",[["fusion-command","Fusion 명령 실행","◇"]]]');
 s=replace(s,"  if(item?.type==='text'&&!item.settings?.stateTitles","  if(window.IIFusion&&item?.type==='fusion-command')return window.IIFusion.visual(item);\n  if(window.IIGitHub&&['github-build','github-multi'].includes(item?.type))return window.IIGitHub.visual(item,index);\n  if(window.iconLabHAVisual&&['ha-toggle','ha-sensor','ha-other'].includes(item?.type))return window.iconLabHAVisual(item);\n  if(item?.type==='text'&&!item.settings?.stateTitles");
 s=replace(s,'case "ha-toggle":return input("entityId","엔티티 ID","switch.living_room")+','case "fusion-command":case "github-build":case "github-multi":case "ha-toggle":case "ha-sensor":case "ha-other":return "";\n    case "__unused-ha":return input("entityId","엔티티 ID","switch.living_room")+');
 s=replace(s,"'ha-toggle','indicator','multi-switch'","'ha-toggle','ha-sensor','ha-other','github-build','github-multi','indicator','multi-switch'");
 s=replace(s,"return (item?.type==='sd-plugin'&&!DeckCore.isNativeForeground","return item?.type==='ha-toggle'||(item?.type==='sd-plugin'&&!DeckCore.isNativeForeground");
 s=replace(s,"['sleep','logic','virtual'].includes(item?.type)","['sleep','logic','virtual','ha-sensor','ha-other','github-build','github-multi'].includes(item?.type)");
 s=replace(s,"if(item.type!=='timer'&&item.type!=='hotkey-switch'&&item.type!=='multi-switch'","if(item.type!=='ha-toggle'&&item.type!=='timer'&&item.type!=='hotkey-switch'&&item.type!=='multi-switch'");
 s=replace(s,"const titleVisual=item.type==='indicator'?","const titleVisual=item.type==='ha-toggle'?window.iconLabHAVisual(item,second):item.type==='indicator'?");
 s=replace(s,"const action=pressDisplayAction(item),id=fusionCommandId(action);","const action=pressDisplayAction(item),id=action?.type==='fusion-command'?action.settings?.commandId:fusionCommandId(action);");
 s=replace(s,"const description=id?await window.deckBridge?.fusionTooltipRead?.(id).catch(()=>''):'';","const description=id?(action?.type==='fusion-command'?await window.deckBridge.fusionTooltip(id).catch(()=>action.settings?.tooltip||''):await window.deckBridge?.fusionTooltipRead?.(id).catch(()=>'')):'';");
 // Replace only the appearance color controls with the standard Qt dialog.
 s=require('./prepare-colors.cjs')(s);

  s=replace(s,"if(!String(id).startsWith('sd::')){\n    const item=DeckCore.createAction(id);\n    if(id==='ha-temp-humidity'){\n      item.title='';item.titleStyle.visible=false;\n      const style={...DeckCore.TITLE,visible:true};\n      item.settings.stateTitles={first:{enabled:true,title:'',style:{...style}},second:{enabled:true,title:'',style:{...style}}};\n    }\n    return item;\n  }",`if(!String(id).startsWith('sd::')){const item=DeckCore.createAction(id);if(id!=='ha-temp-humidity'&&!item.title)item.title=ACTIONS.get(id)?.label||'';if(['open','open-app','file-open','folder-shortcut'].includes(id))item.settings.autoAppTitle=item.title;if(id==='ha-temp-humidity'){item.title='';item.titleStyle.visible=false;const style={...DeckCore.TITLE,visible:true};item.settings.stateTitles={first:{enabled:true,title:'',style:{...style}},second:{enabled:true,title:'',style:{...style}}};}return item;}`);
 s=replace(s,'const STORAGE_KEY="d200x-streamdeck-editor-prototype-v1";','const STORAGE_KEY="deckforge-ii-icon-lab-v1";');
 s=replace(s,'const pageVisitTracker=DeckCore.createPageVisitTracker();',`if(window.deckBridge.labSelfTest){
    for(let i=0;i<4;i++){
      const item=DeckCore.createAction('hotkey');
      item.title=['정적 이미지','GIF 애니메이션','긴 제목이 부드럽게 흐르는 마퀴 시험','GIF와 긴 제목을 함께 표시하는 시험'][i];
      item.titleStyle={...item.titleStyle,marquee:i>=2,outlineWidth:'none'};
      if(i===1||i===3)item.icon={kind:'file',value:window.deckBridge.fixtureGif};
      DeckCore.currentActions(state)[i]=item;
    }
  }
  if(window.deckBridge.labSelfTest)state.selected=0;
  const pageVisitTracker=DeckCore.createPageVisitTracker();`);
 s=span(s,'function paintDeckKey(button,item,visual,index,scope,owner){','function renderGrid(onlySlots=null){',`function paintDeckKey(button,item,visual,index,scope,owner){
    const prior=deckKeyPaints.get(button);
    if(!prior||prior.scope!==scope||prior.owner!==owner)window.iconLabClear(button);
    deckKeyPaints.set(button,{scope,owner});
    if(['wide-display','folder-back'].includes(item?.type)&&index===13&&window.iiPaintWidePreview){
      window.iconLabClear(button);window.iiPaintWidePreview(button,visual,index);return;
    }
    window.iiClearWidePreview?.(button);
    if(!item||index===13){
      window.iconLabClear(button);
      const glyph=iconNode(visual,ACTIONS.get(item?.type)?.icon||'+');glyph.classList.add('glyph');
      const label=document.createElement('span');label.className='caption';label.textContent=String(visual?.title||'');updateTitleAppearance(label,visual);
      button.replaceChildren(glyph,label);
    }else window.iconLabPaint(button,visual,index,true);
    if(index!==13)appendKeyPressNumber(button,item);
  }
  const GRID_SLOT_DRAG_TYPE='application/x-deckforge-grid-slot';
  window.__iiGridSlotDragState=null;
  function clearGridSlotDrag(){
    window.__iiGridSlotDragState=null;
    document.querySelectorAll('#key-grid .drag-over').forEach(node=>node.classList.remove('drag-over'));
  }
  function moveGridSlot(session,targetIndex){
    const sourceIndex=session?.from,page=currentPage(),grid=$('key-grid');
    if(!session||session.state!==state||session.page!==page||session.scope!==grid?.dataset.renderScope||
      !Number.isInteger(sourceIndex)||!Number.isInteger(targetIndex)||sourceIndex<0||targetIndex<0||
      sourceIndex>=13||targetIndex>=13||sourceIndex===targetIndex)return false;
    if(inspectorSession?.dirty||inspectorEditing){
      window.d200xActionStatus?.('속성 편집을 저장하거나 취소한 후 버튼 순서를 변경하세요.');
      return false;
    }
    const visible=DeckCore.visibleActions(state);
    const pinned=!(state.folderPath||[]).length&&Array.isArray(state.pinned)?state.pinned:null;
    if(!session.visible[sourceIndex]||visible[sourceIndex]!==session.visible[sourceIndex]||
      visible[targetIndex]!==session.visible[targetIndex]||
      page[sourceIndex]!==session.pageSlots[sourceIndex]||page[targetIndex]!==session.pageSlots[targetIndex]||
      (pinned&&(!session.pinnedSlots||pinned[sourceIndex]!==session.pinnedSlots[sourceIndex]||
        pinned[targetIndex]!==session.pinnedSlots[targetIndex]))||(!pinned&&session.pinnedSlots!==null))return false;
    const previous={pageSource:page[sourceIndex],pageTarget:page[targetIndex],
      pinSource:pinned?.[sourceIndex],pinTarget:pinned?.[targetIndex],
      selected:state.selected,tab:activePressTab,gesture:controlGesture,knob:knobTab};
    [page[sourceIndex],page[targetIndex]]=[page[targetIndex],page[sourceIndex]];
    if(pinned)[pinned[sourceIndex],pinned[targetIndex]]=[pinned[targetIndex],pinned[sourceIndex]];
    if(state.selected!==targetIndex){controlGesture='down';knobTab='normal';}
    state.selected=targetIndex;
    activePressTab='single';
    if(!persist(false)){
      page[sourceIndex]=previous.pageSource;page[targetIndex]=previous.pageTarget;
      if(pinned){pinned[sourceIndex]=previous.pinSource;pinned[targetIndex]=previous.pinTarget;}
      state.selected=previous.selected;activePressTab=previous.tab;
      controlGesture=previous.gesture;knobTab=previous.knob;
      render();return false;
    }
    window.scheduleDeckSync?.();
    render();
    return true;
  }
  function createDeckGridButton(i){
    const b=document.createElement('button');b.type='button';b.className='deck-key';b.dataset.index=i;
    b.addEventListener('dragstart',event=>{
      const page=currentPage(),visible=DeckCore.visibleActions(state),grid=$('key-grid');
      if(i>=13||!page||!visible[i]||inspectorSession?.dirty||inspectorEditing||!event.dataTransfer){event.preventDefault();return;}
      const pinned=!(state.folderPath||[]).length&&Array.isArray(state.pinned)?state.pinned:null;
      window.__iiGridSlotDragState={state,page,scope:grid?.dataset.renderScope,from:i,
        visible:visible.slice(0,13),pageSlots:page.slice(0,13),
        pinnedSlots:pinned?pinned.slice(0,13):null};
      event.dataTransfer.setData(GRID_SLOT_DRAG_TYPE,String(i));
      event.dataTransfer.effectAllowed='move';
    });
    b.addEventListener('dragend',clearGridSlotDrag);
    b.addEventListener('click',()=>{
      if(i===13&&wideUnsavedWarningActive()){revealWideUnsavedWarning();return;}
      if(i===13&&state.folderPath?.length&&!DeckCore.visibleActions(state)[i]){
        const back=()=>{DeckCore.exitFolder(state);persist();render();};
        if(inspectorSession?.dirty)showInspectorLeaveDialog(back);else back();
      }else choose(i);
    });
    b.addEventListener('dblclick',event=>{event.preventDefault();if(i===13&&wideUnsavedWarningActive())return;window.IIEditorDoubleClick.activate(i);});
    b.addEventListener('contextmenu',event=>{if(i>=13)return;event.preventDefault();const open=()=>{choose(i);showMenu(i,event.clientX,event.clientY);};if(inspectorSession?.dirty&&state.selected!==i)showInspectorLeaveDialog(open);else open();});
    const allowDrop=event=>{
      if(i>=13)return;
      const types=Array.from(event.dataTransfer?.types||[]);
      if(types.includes(GRID_SLOT_DRAG_TYPE)){
        const session=window.__iiGridSlotDragState;
        if(!session||session.from===i)return;
        event.preventDefault();event.dataTransfer.dropEffect='move';b.classList.add('drag-over');return;
      }
      if(!window.IIExternalAssignments.dragAllowed(event,i))return;
      if(externalGridDrop(event)){
        event.preventDefault();b.classList.add('drag-over');
        if(['link','linkMove'].includes(event.dataTransfer.effectAllowed))event.dataTransfer.dropEffect='link';
        armNativeGrid(event);return;
      }
      if(types.includes('application/x-d200x-action')||types.includes('application/x-deckforge-fusion-command')||types.includes('text/plain')){event.preventDefault();b.classList.add('drag-over');}
    };
    b.addEventListener('dragenter',event=>{
      const types=Array.from(event.dataTransfer?.types||[]);
      if(types.includes(GRID_SLOT_DRAG_TYPE)||externalGridDrop(event))allowDrop(event);
    });
    b.addEventListener('dragover',allowDrop);
    b.addEventListener('dragleave',()=>b.classList.remove('drag-over'));
    b.addEventListener('drop',event=>{
      event.preventDefault();b.classList.remove('drag-over');
      const types=Array.from(event.dataTransfer?.types||[]);
      if(i<13&&types.includes(GRID_SLOT_DRAG_TYPE)){
        const session=window.__iiGridSlotDragState,from=Number(event.dataTransfer.getData(GRID_SLOT_DRAG_TYPE));
        event.stopPropagation();clearGridSlotDrag();
        if(session&&from===session.from)moveGridSlot(session,i);
        return;
      }
      if(i<13){
        const command=window.DeckForgeFusionDrag?.decode(event.dataTransfer.getData('text/plain'));
        if(command){if(nativeGridDrag)clearNativeGridDrag(nativeGridDrag,true);window.IIFusion.drop(command,i);return;}
        if(externalGridDrop(event)||event.dataTransfer?.files?.length){finishExternalGridDrop(i,event);return;}
        window.iconLabAssignAction(event.dataTransfer.getData('application/x-d200x-action'),i,true);
      }
    });
    return b;
  }`);
 s=replace(s,"function externalGridDrop(ev){\n  const types=Array.from(ev.dataTransfer?.types||[]);\n  return types.includes('Files')&&!types.includes('application/x-d200x-action');\n}\n","let iiLocalGridDrag=false;\ndocument.addEventListener('dragstart',event=>{iiLocalGridDrag=!event.defaultPrevented;});\ndocument.addEventListener('dragend',()=>{iiLocalGridDrag=false;},true);\ndocument.addEventListener('drop',()=>{iiLocalGridDrag=false;});\nfunction externalGridDrop(ev){\n  const d=ev.dataTransfer;if(!d||iiLocalGridDrag)return false;\n  const types=Array.from(d.types||[],t=>String(t).toLowerCase());\n  return !types.some(t=>t.startsWith('application/x-d200x-')||t.startsWith('application/x-deckforge-'));\n}\n");
 s=replace(s,'void window.deckBridge.nativeDropStart(session.id,rects).then(armed=>{','void window.deckBridge.nativeDropStart(session.id,rects,{types:Array.from(ev.dataTransfer?.types||[]),effectAllowed:ev.dataTransfer?.effectAllowed||"",virtualSource:!Array.from(ev.dataTransfer?.types||[]).includes("Files")}).then(armed=>{');
 s=replace(s,'function finishExternalGridDrop(index){','function finishExternalGridDrop(index,event){');
 s=replace(s,'  void registerDroppedApplication(index,null,false,snapshot);',[
  '  const files=Array.from(event?.dataTransfer?.files||[]);',
  '  let filePath=null;',
  '  if(files.length===1){try{filePath=window.deckBridge.droppedFilePath(files[0])||null;}catch{}}',
  '  let allowAppId=false;',
  '  if(!filePath&&files.length===0){const text=String(event?.dataTransfer?.getData("text/plain")||"").trim();const prefix="shell:AppsFolder\\\\";if(text.toLowerCase().startsWith(prefix.toLowerCase())){filePath=text.slice(prefix.length);allowAppId=true;}else if(/^[A-Za-z0-9._-]+![A-Za-z0-9._-]+$/.test(text)){filePath=text;allowAppId=true;}}',
  '  void registerDroppedApplication(index,filePath,allowAppId,snapshot);'
 ].join('\n'));
 s=replace(s,"    const action=newAction(info.kind==='folder'?'folder-shortcut':'open-app');","    const action=newAction(info.kind==='folder'?'folder-shortcut':info.kind==='document'?'file-open':'open-app');");
 s=replace(s,"    if(info.kind==='folder')action.settings.path=info.path;","    if(info.kind==='folder'||info.kind==='document')action.settings.path=info.path;");
 s=span(s,'async function refreshSelectedVisual(){','window.refreshSelectedVisual=refreshSelectedVisual;',`async function refreshSelectedVisual(){
   const raw=DeckCore.visibleActions(state)[state.selected];
   const item=pressIsOrdinary(raw)?pressSlotAction(raw,activePressTab):raw;
   const host=$('icon-preview-content');if(!item||!host)return;
   const visible=displayKeyPressItem(inspectorDisplayItem(item,state.selected),state.selected,true,item);
   window.iconLabPaint(host,visible,state.selected,false);
   const fallback=$('icon-preview')?.querySelector('.preview-title');if(fallback)fallback.hidden=true;
 }`);
 s=replace(s,"||!window.renderDeckKeyImage)return;","||!window.iconLabPaint)return;");
 s=span(s,"      const png=await window.renderDeckKeyImage(item.type==='indicator'?", "    }catch(error){console.warn('상태별 제목 이미지 미리보기 실패',error);}",`      window.iconLabPaint(img,titleVisual,slot,false);`);
 s=replace(s,'function rasterizeIcon(uri,size=196,contentSize=size){','function rasterizeIcon(uri,size=196,contentSize=size){\n  if(/^data:image\\/gif;base64,/i.test(uri))return Promise.resolve(uri);');
 s=replace(s,"function editorPreviewMode(item){","function editorPreviewMode(item){\n  if(item?.type==='ha-toggle')return 'toggle';");
 s=replace(s,"const live=item.type==='hotkey-switch'?","const live=item.type==='ha-toggle'?window.iconLabHAVisual(item).haState==='on':item.type==='hotkey-switch'?");
 s=replace(s,"if(item?.type==='indicator'&&Number.isInteger(index)&&index>=0&&index<13)return {...indicatorPressVisual(item,pressed),previewPressed:editorPreview&&pressed};","if(raw?.type==='ha-toggle'&&editorPreview&&preview)return window.iconLabHAVisual(raw,preview.second);\n  if(item?.type==='indicator'&&Number.isInteger(index)&&index>=0&&index<13)return {...indicatorPressVisual(item,pressed),previewPressed:editorPreview&&pressed};");
 s=replace(s,"previewButton.textContent='▶ 실행 테스트'","previewButton.textContent='▶ 실행'");
 s=replace(s,"function runActionPreview(gesture='down'){","function runActionPreview(gesture='down',fromSdk=false){\n  if(!fromSdk&&Number.isInteger(state.selected)&&state.selected>=0&&state.selected<13&&window.iconLabRunAction())return;");
 s=replace(s,"function orderedMultiDialog(step,apply){","function iiCommonPropertyFields(fields){\n  // Keep the original field nodes and bindings, including inverted folder flags.\n  const foreground=fields.querySelector('input[type=checkbox][data-field=\"foreground\"]');\n  const duplicate=fields.querySelector('input[type=checkbox][data-field=\"preventDuplicate\"],input[type=checkbox][data-field=\"alwaysNewWindow\"]');\n  if(foreground&&duplicate){\n    const hold=fields.querySelector('select[data-field=\"hold\"]');\n    const entries=[hold,foreground,duplicate].filter(Boolean).map(control=>control.closest('.field'));\n    if(entries.every(entry=>entry&&entry.parentElement===fields)){\n      const row=document.createElement('div');row.className='ii-program-options';\n      entries[0].before(row);row.append(...entries);\n      for(const control of [foreground,duplicate]){\n        const entry=control.closest('.field'),label=entry.querySelector('label');\n        if(label){entry.prepend(control);if(control===foreground)label.textContent='창 맨 앞으로';}\n      }\n    }\n  }\n  for(const input of fields.querySelectorAll('input[data-field]')){\n    if(!['text','url','search','tel','email'].includes(input.type)||input.readOnly||input.closest('.ii-clear-field'))continue;\n    const wrapper=document.createElement('div');wrapper.className='ii-clear-field';\n    const button=document.createElement('button');button.type='button';button.className='ii-clear-input';\n    button.textContent='×';button.title='입력값 지우기';button.setAttribute('aria-label',(fields.querySelector('label[for=\"'+input.id+'\"]')?.textContent||input.dataset.field)+' 지우기');\n    if(!input.placeholder)input.placeholder=' ';\n    input.before(wrapper);wrapper.append(input,button);\n    button.addEventListener('mousedown',event=>event.preventDefault());\n    button.addEventListener('click',()=>{\n      if(input.disabled||input.readOnly||!input.value)return;\n      input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));input.focus();\n    });\n  }\n}\nfunction orderedMultiDialog(step,apply,basic=false,opts=null){");
 // Restore existing UI contract only; no new legacy source dependencies.
 s=replace(s,"function openAppLegacyHold(item){","function openAppLegacyHold(item,primaryProgram=false){");
 s=replace(s,"  if(!root||item!==root)return '';","  if(!root||(!primaryProgram&&item!==root))return '';");
 s=replace(s,"function actionFields(item){","function actionFields(item,primaryProgram=false){");
 s=s.replaceAll("openAppLegacyHold(item)+check","openAppLegacyHold(item,primaryProgram)+check");
 s=replace(s,"    const prior=active;fields.innerHTML=actionFields(draft);active=prior;","    const primaryProgram=basic&&step.type==='open-app'&&Number.isInteger(state.selected)&&state.selected<13&&DeckCore.visibleActions(state)[state.selected]===step;\n    const prior=active;fields.innerHTML=actionFields(draft,primaryProgram);active=prior;");
 s=replace(s,"    if(draft.type==='open-app')fields.querySelector('[data-field=\"hold\"]')?.closest('.field')?.remove();","    if(draft.type==='open-app'&&!primaryProgram)fields.querySelector('[data-field=\"hold\"]')?.closest('.field')?.remove();");
 s=replace(s,"  const footer=document.createElement('div');footer.className='inspector-save-bar';\n  footer.append(createInspectorCommand('취소',()=>dialog.close()));","  if(basic){window.iconLabCompositeFields(fields,draft);window.iconLabSpecialFields(fields,draft);}\n  opts?.fields?.(fields);\n  iiCommonPropertyFields(fields);\n  const footer=document.createElement('div');footer.className='inspector-save-bar';\n  footer.append(createInspectorCommand('취소',()=>dialog.close()));");
 s=replace(s,"  dialog.append(title,fields,footer);document.body.append(dialog);",`  if(basic){
    dialog.classList.add('ii-action-dialog');
    const head=document.createElement('header');head.className='ii-action-title';
    const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','닫기');close.onclick=()=>dialog.close();
    const icon=document.createElement('span');icon.className='ii-modal-action-icon';icon.setAttribute('aria-hidden','true');icon.append(window.D200XPanelIcons.create(step.type));
    footer.lastElementChild?.classList.add('ii-button-primary');head.append(icon,title,close);const haTools=fields.querySelector('.ii-ha-sensor-footer-tools'),githubRefresh=fields.querySelector('.ii-github-refresh');if(haTools){footer.prepend(haTools);footer.classList.add('ii-ha-sensor-footer','ii-aligned-footer');}if(githubRefresh){const tools=document.createElement('div');tools.className='ii-github-footer-tools';tools.append(githubRefresh);footer.prepend(tools);footer.classList.add('ii-github-footer','ii-aligned-footer');}dialog.append(head,fields,footer);
    if(!fields.childElementCount){const msg=document.createElement('p');msg.className='hint';msg.textContent='별도 설정 항목이 없습니다.';fields.append(msg);}
  }else dialog.append(title,fields,footer);
  document.body.append(dialog);`);
 s=replace(s,"  if(['multi','multi-switch','random'].includes(item.type))renderMultiEditor(item,root);","  // Composite settings are edited only inside the II action modal.");
 s=replace(s,"  if(item.type==='logic')renderLogicEditor(item,root);","  // Key Logic settings are edited only inside the II action modal.");
 s=replace(s,"  if(item.type==='gesture-test')renderGestureTestEditor(item,root);","  // Gesture validation settings are edited in the action modal.");
 s=replace(s,"  if(item.type==='timer')renderTimerSettings(item,root);","  // Timer settings are edited in the action modal.");
 s=replace(s,"  if(ordinaryPress)renderPressTabs(rootItem,root);","  renderPressTabs(rootItem,root);\n  window.iconLabBindAction(root,item,previewButton);\n  window.iconLabArrangeInspector(root);");
 s=replace(s,"root.prepend(toolbar);renderPressTabs(rootItem,root);return;","root.prepend(toolbar);renderPressTabs(rootItem,root);window.iconLabEmptyPressInspector(root);return;");
 s=replace(s,'const root=$("inspector");root.replaceChildren();','const root=$("inspector");root.replaceChildren();');
 s=replace(s,"  if(event.target.closest('.action-customize, .action-override-controls'))return;","  if(event.target.closest('.action-customize, .action-override-controls, .ii-library-action'))return;");
 s=replace(s,"if(isAssignableAction(id))setPressSlot(state.selected,slot,newAction(id),true);","if(window.iconLabSupports(id)&&setPressSlot(state.selected,slot,newAction(id),true)&&id==='fusion-command')window.iconLabConfigureIntegration(id,state.selected);");
 s=replace(s,'  previewPressKeys.clear();renderGrid();renderInspector();refreshProfilesMenu();scheduleSdkSync();','  previewPressKeys.clear();renderGrid();renderInspector();refreshProfilesMenu();scheduleSdkSync();window.scheduleDeckSync?.();');
 s=replace(s,"function isAssignableAction(id){return (ACTIONS.has(id)&&id!=='virtual')||String(id).startsWith('sd::');}","function isAssignableAction(id){return window.iconLabSupports(id);}");
 s=replace(s,'bindSettingsMenu();\nbindSidebarHeader();','bindSidebarHeader();');
 s=replace(s,'function renderLibrary(){','function renderLibrary(){\n  window.iconLabRenderLibrary();return;');
 s=span(s,'const tabs=document.querySelectorAll(\'.library-tabs button\');','// Poll only when explicitly enabled.',`const tabs=document.querySelectorAll('.library-tabs button');
 tabs.forEach((button,index)=>button.addEventListener('click',()=>window.IIActionPanel.set(index?'Encoder':'Keypad')));
 `);
 s=replace(s,'function actionSearchChoices(){','function actionSearchChoices(){\n  return CATALOG.flatMap(([group,entries])=>group===\'플러그인 · Home Assistant\'?[]:entries.filter(([id])=>window.IIActionPanel.includes(id)).map(([id,label])=>({id,label,group}))).concat(window.IIExternalCatalog.choices()).sort((a,b)=>a.label.localeCompare(b.label,\'ko\')||a.group.localeCompare(b.group,\'ko\')||a.id.localeCompare(b.id));');
 s=replace(s,'function renderInspector(){','function renderInspector(){\n  window.IIActionPanel.selected(state.selected);');
 s=replace(s,"function controlDrop(index,id,gesture='down',direct=true){","function controlDrop(index,id,gesture='down',direct=true){\n  if(/^(?:ulanzi|elgato)::/.test(String(id)))return window.IIExternalAssignments.assign(id,index);\n  if(index>=16&&window.IIExternalAssignments.is(DeckCore.controlBinding(state,index)?.down)){window.d200xActionStatus?.('외부 노브 액션을 먼저 삭제하세요.');return;}");
 s=replace(s,"return sdkMounts.reconcile(scope,DeckCore.sdkMountDescriptors(source));","return sdkMounts.reconcile(scope,DeckCore.sdkMountDescriptors(source).filter(e=>!window.IIExternalAssignments.is(sdkItemAtLocation(source,e.slot,e.gesture))&&!(e.slot>=16&&window.IIExternalAssignments.is(window.IIExternalAssignments.at(source,e.slot)))));");
 s=replace(s,"...DeckCore.originalKnobFeedback(index,mounts,sdkVisuals,sdkPlugins)","...DeckCore.originalKnobFeedback(index,mounts,sdkVisuals,sdkPlugins),\n    ...window.IIExternalAssignments.knobFeedback(index)");
 s=replace(s,"  const result={...item,keyBackground:background||{enabled:false,color:'#08090c'}};","  const result={...item,keyBackground:background||{enabled:false,color:'#08090c'}};\n  if(isMomentaryIconAction(item)&&item.type!=='multi'){result.titleRenderState=source||undefined;if(!pair)result.titleStyle={...DEFAULT_TITLE_STYLE,...item.titleStyle};}");
 s=replace(s,"function displayKeyPressItem(item,index,editorPreview=false,rawItem=null){","function displayKeyPressItem(item,index,editorPreview=false,rawItem=null){\n  if(window.IIExternalAssignments.is(item))return item;");
 s=replace(s,"function displayItem(item,index,preserveGesture=false){","function displayItem(item,index,preserveGesture=false){\n  if(window.IIExternalAssignments.is(item))return window.IIExternalAssignments.visual(item,index);");
 s=replace(s,"function sdkAvailabilityLabel(item){","function sdkAvailabilityLabel(item){\n  if(window.IIExternalAssignments.is(item))return window.IIExternalAssignments.availability(item);");
 s=replace(s,"const heldDisabled=held&&binding.heldEnabled!==true;","const externalKnob=knob&&window.IIExternalAssignments.is(binding.down);\n  const heldDisabled=held&&!externalKnob&&binding.heldEnabled!==true;");
 s=replace(s,"  if(!fromSdk&&Number.isInteger(state.selected)&&state.selected>=0&&state.selected<13&&window.iconLabRunAction())return;","  const original=window.IIExternalAssignments.at(state,state.selected);if(window.IIExternalAssignments.is(original)){void window.IIExternalAssignments.preview(state.selected,original,gesture).catch(e=>window.d200xActionStatus?.(String(e.message||e)));return;}\n  if(!fromSdk&&Number.isInteger(state.selected)&&state.selected>=0&&state.selected<13&&DeckCore.visibleActions(state)[state.selected]?.type!=='indicator'&&window.iconLabRunAction())return;");
 s=replace(s,"  const outcome=planned.outcome;report('planned',{outcome:outcome.kind});","  const outcome=planned.outcome;report('planned',{outcome:outcome.kind});\n  if(index>=16&&bindingAction?.type==='fusion-command'&&outcome.kind==='unsupported'){if(inspectorSession?.dirty)return '먼저 변경 사항을 저장하세요.';void window.iconLabRunFusion(bindingAction,index).catch(e=>window.d200xActionStatus?.('Fusion 실행 실패: '+String(e.message||e)));return 'Fusion 명령 실행 요청';}");
 s=replace(s,'function renderControlInspector(){','function renderControlInspector(){\n  window.IIActionPanel.selected(state.selected);');
 s=replace(s,"  if(!pressIsOrdinary(root)||state.selected>=13)return;\n  const host=document.createElement('section');","  if(!root||state.selected>=13)return;\n  const ordinary=pressIsOrdinary(root),fixed=root.type==='indicator',locked=!ordinary&&!fixed;\n  if(locked)activePressTab='single';\n  inspector.classList.add('press-gesture-inspector');\n  const host=document.createElement('section');");
 s=replace(s,"    const action=pressSlotAction(root,slot);\n    const enabled=!!action&&pressEnabled(root,slot);","    const action=ordinary?pressSlotAction(root,slot):slot==='single'?root:null;\n    const enabled=fixed||!!action&&(ordinary?pressEnabled(root,slot):true);");
 s=replace(s,"    check.checked=enabled;check.disabled=!action;check.title=label+' 동작 사용';","    check.checked=enabled;check.disabled=!ordinary||!action;check.title=label+' 동작 사용';");
 s=replace(s,"    choose.className='press-tab-select';choose.textContent=label;\n    bindPressTabSelection(tile,check,()=>{","    choose.className='press-tab-select';choose.textContent=label;choose.disabled=locked;\n    if(!locked)bindPressTabSelection(tile,check,()=>{");
 s=replace(s,"    actionName.textContent=action?(ACTIONS.get(action.type)?.label||action.type):'미등록';","    actionName.textContent=fixed?DeckCore.INDICATOR_NAV_LABELS[DeckCore.fixedIndicatorNavigation(slot).navigation]:action?(action.type==='sd-plugin'?action.settings?.actionName||ACTIONS.get(action.type)?.label||action.type:ACTIONS.get(action.type)?.label||action.type):'미등록';");
 s=replace(s,"    tile.append(heading,actionName);\n    tile.addEventListener('dragover',ev=>{","    tile.append(heading,actionName);\n    if(!ordinary){grid.append(tile);continue;}\n    tile.addEventListener('dragover',ev=>{");
 s=replace(s,"  host.append(grid);\n  attachPressPreviewBadges(root,inspector);","  host.append(grid);\n  if(!ordinary){inspector.querySelector(':scope > .action-layout-toolbar')?.prepend(host);return;}\n  attachPressPreviewBadges(root,inspector);");
 s=replace(s,"  renderFixedIndicatorBindings(fields);","  // Fixed indicator gestures use the common press tile renderer.");
 s=replace(s,"  previewButton.addEventListener('click',()=>runActionPreview('down'));","  previewButton.addEventListener('click',()=>runActionPreview(item.type==='indicator'?activePressTab:'down'));");
 s=replace(s,"  dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();\n  if(draft.type==='audio-play')","  dialog.addEventListener('close',()=>{dialog.remove();opts?.onClose?.();},{once:true});if(basic&&step.type==='pop-menu')window.IIPopInlineOpen(dialog,step,!!opts?.sharedPop);else dialog.showModal();\n  if(draft.type==='audio-play')");
 s=replace(s,"    if(!held){useRow.classList.add('knob-reserved-row');use.disabled=true;}\n    useRow.setAttribute('aria-hidden',String(!held));","    if(!held||externalKnob){useRow.classList.add('knob-reserved-row');use.disabled=true;}\n    useRow.setAttribute('aria-disabled',String(use.disabled));");
 s=replace(s,"  scope.addEventListener('change',()=>{DeckCore.changeControlScope(state,index,scope.value);persist();render();});","  scope.addEventListener('change',()=>{if(externalKnob&&inspectorSession?.dirty){scope.value=state.controls.scopes[offset];return;}const old=clone(state.controls);DeckCore.changeControlScope(state,index,scope.value);if(!persist())state.controls=old;render();});");
 s=replace(s,"    mode.disabled=heldDisabled;","    mode.disabled=heldDisabled||externalKnob;");
 s=replace(s,"    target.disabled=heldDisabled||currentMode==='stack';","    target.disabled=heldDisabled||externalKnob||currentMode==='stack';");
 s=replace(s,"stepSelect.disabled=heldDisabled;","stepSelect.disabled=heldDisabled||externalKnob;");
 s=replace(s,"    reverse.disabled=heldDisabled;","    reverse.disabled=heldDisabled||externalKnob;");
 s=replace(s,"      area.disabled=heldDisabled||currentMode!=='stack';\n      if(currentMode!=='stack')area.classList.add('knob-reserved-row');\n      area.setAttribute('aria-hidden',String(currentMode!=='stack'));","      area.disabled=heldDisabled||externalKnob||currentMode!=='stack';\n      if(area.disabled)area.classList.add('knob-reserved-row');\n      area.setAttribute('aria-disabled',String(area.disabled));");
 s=replace(s,"held?[['holdLeft','●◀','누른 채 왼쪽 회전'],['holdRight','●▶','누른 채 오른쪽 회전']]:","held?[['holdLeft','●◀','누른 채 왼쪽 회전'],['holdRight','●▶','누른 채 오른쪽 회전'],['down','●','누르기']]:");
 s=replace(s,"    const assigned=DeckCore.controlAction(binding,gesture);\n    const allowed=!heldDisabled&&currentMode!=='stack'&&!(knob&&gesture==='down'&&binding.heldEnabled===true);","    const assigned=externalKnob?binding.down:DeckCore.controlAction(binding,gesture);\n    const unused=held&&gesture==='down';\n    const allowed=!externalKnob&&!unused&&!heldDisabled&&currentMode!=='stack'&&!(knob&&gesture==='down'&&binding.heldEnabled===true);");
 s=replace(s,"    tile.disabled=!allowed;\n    tile.addEventListener('click',()=>{controlGesture=gesture;renderControlInspector();});","    tile.disabled=externalKnob?unused:!allowed;\n    tile.addEventListener('click',()=>{controlGesture=gesture;renderControlInspector();});");
 s=replace(s,"    remove.disabled=!assigned||!allowed;\n    remove.addEventListener('click',e=>{e.stopPropagation();removeControlAction(index,gesture,true);});","    remove.disabled=externalKnob?gesture!=='down'||held:!assigned||!allowed;\n    remove.addEventListener('click',e=>{e.stopPropagation();if(externalKnob){window.IIExternalAssignments.removeKnob(index,binding);return;}removeControlAction(index,gesture,true);});");
 s=replace(s,"      test.dataset.blocked=String(heldDisabled||(gesture==='down'&&binding.heldEnabled===true));","      test.dataset.blocked=String(unused||heldDisabled||(!externalKnob&&gesture==='down'&&binding.heldEnabled===true));\n      test.dataset.gesture=gesture;");
 s=replace(s,"    const description=gesture==='down'?","    const description=externalKnob?(unused?'누르기 비활성':binding.down.settings?.actionName||keyName(binding.down)):gesture==='down'?");
 s=replace(s,"  const chosen=gestures.some(x=>x[0]===controlGesture)?controlGesture:gestures[0][0];\n  const current=DeckCore.controlAction(binding,chosen);\n  if(current&&!heldDisabled&&currentMode!=='stack'&&!(knob&&chosen==='down'&&binding.heldEnabled)){\n    const editor=document.createElement('div');editor.className='control-action-editor';\n    const fields=document.createElement('div');fields.className='fields';\n    fields.innerHTML=actionFields(current);bindExtendedActionFields(fields,current);bindNestedAudioFields(fields,current);\n    bindActionSettingFields(fields,current,()=>persist());\n    editor.append(fields);root.append(editor);\n    if(['multi','multi-switch','random'].includes(current.type))renderMultiEditor(current,editor);\n    if(current.type==='logic')renderLogicEditor(current,editor);\n    fields.querySelectorAll('[data-path-picker]').forEach(button=>button.addEventListener('click',async()=>{\n      if(!window.deckBridge?.choosePath)return;\n      const session=inspectorSession;\n      const selected=await window.deckBridge.choosePath(button.dataset.pathKind);\n      if(!selected||!inspectorTargetCurrent(session,current))return;\n      const field=button.dataset.pathPicker;\n      current.settings[field]=selected;persistInspectorChange();renderControlInspector();\n      if(['open','open-app','file-open'].includes(current.type)&&['path','app'].includes(field))\n        void updateApplicationArtwork(current,selected,session).catch(error=>window.d200xActionStatus?.('프로그램 아이콘 추출 실패: '+String(error?.message||error)));\n    }));\n  }\n","  const chosen=gestures.some(x=>x[0]===controlGesture&&!(held&&x[0]==='down'))?controlGesture:gestures[0][0];\n  controlGesture=chosen;\n  const current=externalKnob?binding.down:DeckCore.controlAction(binding,chosen);\n  const usable=externalKnob||(!heldDisabled&&currentMode!=='stack'&&!(chosen==='down'&&binding.heldEnabled));\n  window.iconLabKnobProperties(root,usable?current:null,strip.querySelector('[data-gesture=\"'+chosen+'\"]'),chosen);\n");
 s=replace(s,"$(\"icon-pack-check-updates\").addEventListener(\"click\",()=>void checkIconPackUpdates(true));","$(\"ii-close-icon-library-footer\").addEventListener(\"click\",closeIconLibrary);");
 s=replace(s,"  void refreshImportedIconPacks().then(()=>checkIconPackUpdates());","  void refreshImportedIconPacks();");
 s=replace(s,'const HIDDEN_BASIC_ACTION_IDS=new Set(["explorer-open","screenshot","clipboard-edit","window-switch","window-state","window-monitor","desktop-switch","brush-size","timeline-step","timeline-zoom"]);','const HIDDEN_BASIC_ACTION_IDS=new Set();');
 s=replace(s,"bindInspectorActionDrop();bindActionAppearance();renderLibrary();render();refreshSdkPlugins();","bindInspectorActionDrop();renderLibrary();render();window.iconLabReady();window.iconLabPressReady();");
 s=replace(s,"const allPlayingAudio=new Set();","const allPlayingAudio=new Set();\nconst timerAlertPlayers=new Map();");
 s=replace(s,"  allPlayingAudio.delete(audio);\n  for(const [key,value] of activeAudioPlayers)if(value===audio)activeAudioPlayers.delete(key);","  allPlayingAudio.delete(audio);\n  for(const [key,value] of activeAudioPlayers)if(value===audio)activeAudioPlayers.delete(key);\n  for(const [key,record] of timerAlertPlayers)if(record.audio===audio)timerAlertPlayers.delete(key);");
 s=replace(s,"function stopAllAudio(){for(const audio of [...allPlayingAudio])stopAudio(audio);}","function stopTimerAlert(key){\n  const record=timerAlertPlayers.get(key);if(!record)return false;\n  timerAlertPlayers.delete(key);\n  if(record.audio)stopAudio(record.audio);\n  return true;\n}\nfunction stopAllAudio(){for(const key of [...timerAlertPlayers.keys()])stopTimerAlert(key);for(const audio of [...allPlayingAudio])stopAudio(audio);}");
 s=replace(s,"async function playTimerAlert(settings){\n  const volume=timerVolume(settings);if(!volume||settings.sound==='none')return;\n  try{if(settings.sound==='custom'){\n    if(!settings.soundFile)throw Error('사용자 알림음 파일을 선택하세요.');\n    const url=await window.deckBridge.audioFileUrl(settings.soundFile);const audio=new Audio(url);audio.volume=volume/100;await audio.play();\n  }else playTimerChime(settings.sound||'connect',volume);}catch(e){window.d200xActionStatus?.('타이머 알림음 실패: '+String(e?.message||e));}\n}","async function playTimerAlert(settings,key=Symbol('timer-alert')){\n  const volume=timerVolume(settings);if(!volume||settings.sound==='none')return;\n  if(settings.sound!=='custom'){playTimerChime(settings.sound||'connect',volume);return;}\n  stopTimerAlert(key);\n  const record={audio:null};timerAlertPlayers.set(key,record);\n  const current=()=>timerAlertPlayers.get(key)===record;\n  const cleanup=()=>{if(current())stopTimerAlert(key);};\n  try{\n    if(!settings.soundFile)throw Error('사용자 알림음 파일을 선택하세요.');\n    const url=await window.deckBridge.audioFileUrl(settings.soundFile);\n    if(!current())return;\n    const audio=new Audio(url);record.audio=audio;audio.volume=volume/100;\n    allPlayingAudio.add(audio);\n    audio.addEventListener('ended',cleanup,{once:true});\n    audio.addEventListener('error',cleanup,{once:true});\n    await audio.play();\n  }catch(e){\n    if(current()){cleanup();window.d200xActionStatus?.('타이머 알림음 실패: '+String(e?.message||e));}\n  }\n}");
 s=replace(s,"    const active=activeActionTimers.get(key);\n    if(active){","    if(stopTimerAlert(key))return '타이머 알림음 정지';\n    const active=activeActionTimers.get(key);\n    if(active){");
 s=replace(s,"      void refreshSelectedVisual();void playTimerAlert(soundSettings);","      void refreshSelectedVisual();void playTimerAlert(soundSettings,key);");
 return s;
});

 // Temporary diagnostic catalogue only.
 change('action-panel-icons.js',s=>replace(s,"[\"Fusion\",[\"fusion-command\"]]","[\"Fusion\",[\"fusion-command\"]],[\"GitHub 마퀴 검증\",[\"marquee-test-01\",\"marquee-test-02\",\"marquee-test-03\",\"marquee-test-04\",\"marquee-test-05\",\"marquee-test-06\",\"marquee-test-07\",\"marquee-test-08\",\"marquee-test-09\"]]"));
 change('deck-core.js',s=>{
   s=replace(s,"'github-build','github-multi','fusion-command','sd-plugin'];","'github-build','github-multi','fusion-command','sd-plugin','marquee-test-01','marquee-test-02','marquee-test-03','marquee-test-04','marquee-test-05','marquee-test-06','marquee-test-07','marquee-test-08','marquee-test-09'];");
   s=replace(s,"'github-multi':{targets:[]}","'github-multi':{targets:[]},'marquee-test-01':{},'marquee-test-02':{},'marquee-test-03':{},'marquee-test-04':{},'marquee-test-05':{},'marquee-test-06':{},'marquee-test-07':{},'marquee-test-08':{},'marquee-test-09':{}");
   return s;
 });
 change('editor.js',s=>{
   s=replace(s,"[\"Fusion\",[[\"fusion-command\",\"Fusion 명령 실행\",\"◇\"]]]","[\"Fusion\",[[\"fusion-command\",\"Fusion 명령 실행\",\"◇\"]]],[\"GitHub 마퀴 검증\",[[\"marquee-test-01\",\"01 PNG 기준\",\"◎\"],[\"marquee-test-02\",\"02 기존 GIF · 진행 고정\",\"◎\"],[\"marquee-test-03\",\"03 마퀴만\",\"◎\"],[\"marquee-test-04\",\"04 경량 GIF · 64색\",\"◎\"],[\"marquee-test-05\",\"05 부분 프레임 GIF\",\"◎\"],[\"marquee-test-06\",\"06 동일 GIF 재전송\",\"◎\"],[\"marquee-test-07\",\"07 기존 GIF · 성공 고정\",\"◎\"],[\"marquee-test-08\",\"08 기존 GIF · 진행 갱신\",\"◎\"],[\"marquee-test-09\",\"09 부분 GIF · 진행 갱신\",\"◎\"]]]");
   s=replace(s,"  if(window.IIFusion&&item?.type==='fusion-command')","  if(window.IIMarqueeTest.isTest(item))return window.IIMarqueeTest.visual(item,index);\n  if(window.IIFusion&&item?.type==='fusion-command')");
   s=replace(s,"const PRESS_MAIN_EXCLUDED=new Set([","const PRESS_MAIN_EXCLUDED=new Set(['marquee-test-01','marquee-test-02','marquee-test-03','marquee-test-04','marquee-test-05','marquee-test-06','marquee-test-07','marquee-test-08','marquee-test-09',");
   s=replace(s,"'ha-toggle','ha-sensor','ha-other','github-build','github-multi','indicator','multi-switch'","'ha-toggle','ha-sensor','ha-other','github-build','github-multi','indicator','multi-switch','marquee-test-01','marquee-test-02','marquee-test-03','marquee-test-04','marquee-test-05','marquee-test-06','marquee-test-07','marquee-test-08','marquee-test-09'");
   s=replace(s,"function actionFields(item,primaryProgram=false){","function actionFields(item,primaryProgram=false){\n  if(window.IIMarqueeTest.isTest(item))return '';");
   return s;
 });


// Multi-repository fixed gestures only; keep the common tile structure.
change('editor.js',s=>{
 s=replace(s,"function pressSlotAction(root,slot){\n  if(!root)return null;","function iiHaSingleGesture(root){return ['ha-toggle','ha-temp-humidity','ha-sensor','ha-other'].includes(root?.type);}\nfunction pressSlotAction(root,slot){\n  if(!root||(root.type==='github-multi'||iiHaSingleGesture(root))&&slot!=='single')return null;");
 s=replace(s,"function pressDisplayAction(root){\n  if(!root||!root.pressMeta)return root;","function pressDisplayAction(root){\n  if(!root||root.type==='github-multi'||!root.pressMeta)return root;");
 s=replace(s,"  const current=DeckCore.visibleActions(state)[index]||null;\n  // A registration","  const current=DeckCore.visibleActions(state)[index]||null;\n  if((current?.type==='github-multi'||iiHaSingleGesture(current))&&slot!=='single')return false;\n  // A registration");
 s=replace(s,"  const rootItem=state.selected===null?null:state.selected>=14?null:DeckCore.visibleActions(state)[state.selected];\n  const item=pressIsOrdinary(rootItem)&&state.selected<13?\n","  const rootItem=state.selected===null?null:state.selected>=14?null:DeckCore.visibleActions(state)[state.selected];\n  if(rootItem?.type==='github-multi'||iiHaSingleGesture(rootItem))activePressTab='single';\n  const item=pressIsOrdinary(rootItem)&&state.selected<13?\n");
 s=replace(s,"    const action=ordinary?pressSlotAction(root,slot):slot==='single'?root:null;","    const multiLocked=root.type==='github-multi'&&slot!=='single',haLocked=iiHaSingleGesture(root)&&slot!=='single';\n    const action=ordinary?pressSlotAction(root,slot):slot==='single'?root:null;");
 s=replace(s,"choose.disabled=locked;\n    if(!locked)bindPressTabSelection","choose.disabled=locked||multiLocked||haLocked;\n    if(!locked&&!multiLocked&&!haLocked)bindPressTabSelection");
 s=replace(s,"check.disabled=!ordinary||!action;","check.disabled=!ordinary||!action||multiLocked||haLocked;");
 s=replace(s,"    check.addEventListener('change',()=>{\n      pressEnsureMeta(root);","    check.addEventListener('change',()=>{\n      if(haLocked)return;\n      pressEnsureMeta(root);");
 s=replace(s,"    actionName.textContent=fixed?DeckCore.INDICATOR_NAV_LABELS","    actionName.textContent=multiLocked?(slot==='double'?'다음 저장소':'빌드 페이지 열기'):fixed?DeckCore.INDICATOR_NAV_LABELS");
 s=replace(s,"    if(!ordinary){grid.append(tile);continue;}","    if(haLocked){tile.classList.add('ii-ha-gesture-locked');tile.classList.remove('selected');check.removeAttribute('title');actionName.removeAttribute('title');}if(multiLocked||haLocked){tile.setAttribute('aria-disabled','true');tile.addEventListener('dragover',ev=>{ev.stopPropagation();if(ev.dataTransfer)ev.dataTransfer.dropEffect='none';});tile.addEventListener('drop',ev=>{ev.preventDefault();ev.stopPropagation();});grid.append(tile);continue;}\n    if(!ordinary){grid.append(tile);continue;}");
 s=replace(s,"   const host=$('icon-preview-content');if(!item||!host)return;\n   const visible=displayKeyPressItem(inspectorDisplayItem(item,state.selected),state.selected,true,item);","   const host=$('icon-preview-content');if(!item)return;\n   const visible=displayKeyPressItem(inspectorDisplayItem(item,state.selected),state.selected,true,item);\n   if(item.type==='github-multi')window.IIGitHub.syncInspector(visible,state.selected);\n   if(!host)return;");
 return s;
});
// LCD POP: preserve common gesture tiles; disable only the two unsupported POP slots.
change('editor.js',s=>{
 s=replace(s,"if(!root||(root.type==='github-multi'||iiHaSingleGesture(root))&&slot!=='single')return null;","if(!root||(root.type==='pop-menu'||root.type==='pop-menu-call'||root.type==='github-multi'||iiHaSingleGesture(root))&&slot!=='single')return null;");
 s=replace(s,"if(rootItem?.type==='github-multi'||iiHaSingleGesture(rootItem))activePressTab='single';","if(rootItem?.type==='pop-menu'||rootItem?.type==='pop-menu-call'||rootItem?.type==='github-multi'||iiHaSingleGesture(rootItem))activePressTab='single';");
 s=replace(s,"haLocked=iiHaSingleGesture(root)&&slot!=='single';","haLocked=iiHaSingleGesture(root)&&slot!=='single',popLocked=['pop-menu','pop-menu-call'].includes(root.type)&&slot!=='single';");
 s=replace(s,"choose.disabled=locked||multiLocked||haLocked;","choose.disabled=locked||multiLocked||haLocked||popLocked;");
 s=replace(s,"if(!locked&&!multiLocked&&!haLocked)bindPressTabSelection","if(!locked&&!multiLocked&&!haLocked&&!popLocked)bindPressTabSelection");
 s=replace(s,"check.disabled=!ordinary||!action||multiLocked||haLocked;","check.disabled=!ordinary||!action||multiLocked||haLocked||popLocked;");
 s=replace(s,"if(haLocked)return;","if(haLocked||popLocked)return;");
 s=replace(s,"if(multiLocked||haLocked){tile.setAttribute","if(multiLocked||haLocked||popLocked){tile.setAttribute");
 return s;
});
// Retire the single-repository and temporary marquee test catalogue entries.
 // Keep their stable IDs and metadata for old profiles until the user removes
 // those button assignments. The existing multi-repository runtime is unchanged.
 change('editor.js',s=>{
  s=replace(s,'const CATALOG = window.D200XPanelIcons.groups.map','const II_RETIRED_ACTIONS=new Set(["github-build",...Array.from({length:9},(_,i)=>"marquee-test-"+String(i+1).padStart(2,"0"))]);\nconst II_ALL_CATALOG = window.D200XPanelIcons.groups.map');
  s=replace(s,'const HOTKEY_PRESETS={','const CATALOG=II_ALL_CATALOG.map(([category,entries])=>[category,entries.filter(([id])=>!II_RETIRED_ACTIONS.has(id))]).filter(([,entries])=>entries.length);\nconst HOTKEY_PRESETS={');
  s=replace(s,'const ACTIONS = new Map(CATALOG.flatMap','const ACTIONS = new Map(II_ALL_CATALOG.flatMap');
  return s;
 });
// Validate only the open POP editor on any normal render; no navigation behavior changes.
change('editor.js',s=>replace(s,'function render(){\n  if(!activeNativeWide())','function render(){\n  window.IIPopInlineValidate?.();\n  if(!activeNativeWide())'));
// II folder navigation: preserve shared source and keep edit snapshots separate from navigation.
change('editor.js',s=>{
 s=replace(s,"const persist=(scheduleSync=true)=>{","// Compare edits only; retain the complete snapshot for saving and discarding.\nfunction iiInspectorComparable(source){\n  const root=typeof source==='string'?JSON.parse(source):source;\n  const folders=new Set();\n  const visit=page=>{for(const item of page||[]){\n    if(item?.type!=='folder'||folders.has(item))continue;\n    folders.add(item);visit(item.children);\n    for(const child of item.pages||[])visit(child);\n  }};\n  for(const page of root.pages||[])visit(page);\n  visit(root.pinned);\n  return JSON.stringify(root,function(key,value){\n    if(this===root&&['page','folderPath','selected'].includes(key))return undefined;\n    if(key==='pageIndex'&&folders.has(this))return undefined;\n    return value;\n  });\n}\nfunction iiInspectorChanged(previous){\n  return iiInspectorComparable(state)!==iiInspectorComparable(previous);\n}\nfunction iiPreserveInspectorNavigation(saved,live){\n  if(saved.profileId!==live.profileId)return saved;\n  saved.page=live.page;\n  saved.folderPath=[...(live.folderPath||[])];\n  saved.selected=live.selected;\n  const positions=(before,after)=>{\n    for(let i=0;i<(before||[]).length;i++){\n      const a=before[i],b=after?.[i];\n      if(a?.type!=='folder'||b?.type!=='folder'||a.instanceId!==b.instanceId)continue;\n      a.pageIndex=Math.max(0,Math.min((a.pages||[]).length,Number.isInteger(b.pageIndex)?b.pageIndex:0));\n      positions(a.children,b.children);\n      for(let j=0;j<(a.pages||[]).length;j++)positions(a.pages[j],b.pages?.[j]);\n    }\n  };\n  for(let i=0;i<(saved.pages||[]).length;i++)positions(saved.pages[i],live.pages?.[i]);\n  positions(saved.pinned,live.pinned);\n  return saved;\n}\nconst persist=(scheduleSync=true)=>{");
 s=replace(s,"inspectorSession.dirty=JSON.stringify(state)!==inspectorSession.snapshot;","inspectorSession.dirty=iiInspectorChanged(inspectorSession.snapshot);");
 s=replace(s,"inspectorSession.dirty=JSON.stringify(state)!==inspectorSession.snapshot;","inspectorSession.dirty=iiInspectorChanged(inspectorSession.snapshot);");
 s=replace(s,"inspectorSession.dirty=JSON.stringify(state)!==next;","inspectorSession.dirty=iiInspectorChanged(next);");
 s=replace(s,"const snapshot=JSON.parse(inspectorSession.snapshot);","const snapshot=iiPreserveInspectorNavigation(JSON.parse(inspectorSession.snapshot),state);");
 s=replace(s,"if(isInspectorEditTarget(event.target)){","if(isInspectorEditTarget(event.target)&&!event.target?.closest?.('.folder-editor-actions button, .action-preview-test')){");
 s=replace(s,"    if(index<14&&DeckCore.enterFolder(state,index)){persist();render();}","    const enter=()=>{if(Number.isInteger(index)&&index>=0&&index<14&&DeckCore.enterFolder(state,index)){persist();render();}};\n    if(inspectorSession?.dirty)showInspectorLeaveDialog(enter);else enter();");
 return s;
});
// POP-only target routing. Existing inspector DOM, geometry and visual controls are unchanged.
change('editor.js',s=>{
 s=replace(s,"    orderedMultiDialog(draft,updated=>{\n      if(inspectorEditing||inspectorSession?.dirty){","    orderedMultiDialog(draft,updated=>{\n      if(!window.IIPopSharedTargetCurrent?.()||inspectorSession?.dirty){");
 s=replace(s,"window.IISharedPopMenuOpen=()=>{\n  if(inspectorEditing||inspectorSession?.dirty){","window.IISharedPopMenuOpen=()=>{\n  if(inspectorSession?.dirty){");
 s=replace(s,"      if(!persist()){state.popMenuCall=previous;return false;}\n      return true;","      // The inspector capture listener marks even the POP Confirm click as editing.\n      // The shared draft is not a button edit: perform the actual profile write.\n      const wasEditing=inspectorEditing;inspectorEditing=false;\n      try{if(!persist()){state.popMenuCall=previous;return false;}}finally{inspectorEditing=wasEditing;}\n      return true;");
 s=replace(s,"  const rootItem=state.selected===null?null:state.selected>=14?null:DeckCore.visibleActions(state)[state.selected];","  const rootItem=window.IIPopSharedActive?.()?null:state.selected===null?null:state.selected>=14?null:DeckCore.visibleActions(state)[state.selected];");
 s=replace(s,"  if(state.selected!==null&&state.selected>=14){\n    renderControlInspector();","  if(!window.IIPopSharedActive?.()&&state.selected!==null&&state.selected>=14){\n    renderControlInspector();");
 s=replace(s,"  if(state.selected===13&&wideDisplayAvailable()){renderWideInspector();return;}","  if(!window.IIPopSharedActive?.()&&state.selected===13&&wideDisplayAvailable()){renderWideInspector();return;}");
 s=replace(s,"    if(inspectorSession?.dirty)appendInspectorSaveBar(root);return;","    if(inspectorSession?.dirty)appendInspectorSaveBar(root);window.IIPopGuardInspector?.(root);return;");
 s=replace(s,"  footer.append(createInspectorCommand('확인',()=>{\n    if(!validateOrderedActionDraft(draft))return;\n    apply(draft);dialog.close();\n  }));","  if(basic&&step.type==='pop-menu')footer.append(createInspectorCommand('적용',()=>{if(validateOrderedActionDraft(draft))apply(draft,true);}));\n  footer.append(createInspectorCommand('확인',()=>{\n    if(!validateOrderedActionDraft(draft))return;\n    if(basic&&step.type==='pop-menu'){if(apply(draft,false)===false)return;}else apply(draft);\n    dialog.close();\n  }));");
 s=replace(s,"function refreshTitlePreview(item){","function refreshTitlePreview(item){\n  if(window.IIPopInspectorActive?.()){void refreshSelectedVisual();void refreshStateTitleCards(item);return;}");
 s=replace(s,"function renderInspector(){","function renderInspector(){\n  window.IIPopInlineValidate?.();");
 s=replace(s,"  const item=pressIsOrdinary(rootItem)&&state.selected<13?\n    pressSlotAction(rootItem,activePressTab):rootItem;","  const item=window.IIPopInspectorActive?.()?window.IIPopInspectorItem():pressIsOrdinary(rootItem)&&state.selected<13?\n    pressSlotAction(rootItem,activePressTab):rootItem;");
 s=replace(s,"window.iconLabEmptyPressInspector(root);return;","window.iconLabEmptyPressInspector(root);window.IIPopGuardInspector?.(root);return;");
 s=replace(s,"  window.iconLabArrangeInspector(root);","  window.iconLabArrangeInspector(root);window.IIPopGuardInspector?.(root);");
 s=replace(s,"function isCurrentInspectorAction(item){","function isCurrentInspectorAction(item){\n  if(window.IIPopInspectorActive?.())return !!item&&window.IIPopInspectorItem()===item;");
 s=replace(s,"function persistInspectorChange(){","function persistInspectorChange(){\n  if(window.IIPopDraftChanged?.())return true;");
 s=replace(s,"const persist=(scheduleSync=true)=>{","const persist=(scheduleSync=true)=>{\n  if(inspectorEditing&&window.IIPopDraftChanged?.())return true;");
 s=replace(s,"button.disabled=!dirty&&!window.IIFusion.panelOpen();","button.disabled=(!dirty&&!window.IIFusion.panelOpen())||!!window.IIPopInspectorActive?.();");
 s=replace(s,"   const item=pressIsOrdinary(raw)?pressSlotAction(raw,activePressTab):raw;","   const item=window.IIPopInspectorActive?.()?window.IIPopInspectorItem():pressIsOrdinary(raw)?pressSlotAction(raw,activePressTab):raw;");
 s=replace(s,"  const acceptsAction=()=>{\n    const index=state.selected;","  const acceptsAction=()=>{\n    if(window.IIPopInspectorActive?.())return false;\n    const index=state.selected;");
 return s;
});
require('./frontend-api/connect.cjs')(out);
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'frontend-api','server.test.cjs')],{stdio:'inherit'});
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'ha-temp-humidity-ui.test.cjs')],{stdio:'inherit'});
new (require('node:vm').Script)(fs.readFileSync(path.join(ed,'editor.js'),'utf8'),{filename:'generated-editor.js'});
new (require('node:vm').Script)(fs.readFileSync(path.join(ed,'deck-core.js'),'utf8'),{filename:'generated-deck-core.js'});
// Test the actual staged core after all II action registrations, including Fusion.
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'pop-profiles-ii.test.cjs')],{stdio:'inherit',env:{...process.env,DF_II_POP_PROFILE_STAGE:out}});
require('./prepare-actions.cjs')(out);
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'folder-navigation-ii.test.cjs')],{stdio:'inherit',env:{...process.env,DF_II_FOLDER_STAGE:out}});
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'text-edit-menu.test.cjs')],{stdio:'inherit',env:{...process.env,DF_II_TEXT_MENU_STAGE:out}});
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'windows-action-adapter-ii.test.cjs')],{stdio:'inherit',env:{...process.env,DF_II_ACTION_ADAPTER_STAGE:out}});
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'device-isolation-ii.test.cjs')],{stdio:'inherit'});
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'fusion-setup-log.test.cjs')],{stdio:'inherit'});
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'github-gestures.test.cjs')],{stdio:'inherit'});
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'windows-registered-app.test.cjs')],{stdio:'inherit',env:{...process.env,DF_II_REGISTERED_STAGE:out}});
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'windows-program.test.cjs')],{stdio:'inherit',env:{...process.env,DF_II_PROGRAM_STAGE:out}});
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'timer-alert.test.cjs')],{stdio:'inherit',env:{...process.env,DF_II_TIMER_STAGE:out}});
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'windows-resources.test.cjs')],{stdio:'inherit',env:{...process.env,DF_II_RESOURCES_STAGE:out}});
// Verify the staged runtime module and the generated ordinary-file branch without opening applications.
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'windows-file-open.test.cjs')],{stdio:'inherit',env:{...process.env,DF_II_FILE_OPEN_STAGE:out}});
// Fail at prepare time for syntax errors in copied browser scripts, rather than
// letting a missing UI global cause a generic executeJavaScript error later.
for(const n of ['color-ui.js','view.js','press-engine.js','settings-ui.js','github-ui.js','marquee-test.js','fusion-ui.js','action-lab.js','library-window.js']){
 new (require('node:vm').Script)(fs.readFileSync(path.join(out,n),'utf8'),{filename:n});
}
console.log('II_UI_SCRIPT_SYNTAX_OK: all nine copied browser scripts');
console.log('Prepared isolated editor copy at '+out);
