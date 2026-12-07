'use strict';
const fs=require('node:fs'),path=require('node:path');
const src=path.join(__dirname,'../deckforge-editor'),out=path.join(__dirname,'../deckforge-ii-lab-build');
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
for(const n of ['package.json','main.cjs','preload.cjs','view.js','lab.css','fixture.cjs','vendor','action-lab.js','press-engine.js','device-host.cjs','page-ii.cjs','marquee-gif.cjs','ha-host.cjs','github-host.cjs','credentials.cjs','settings-ui.js','github-ui.js','marquee-test.js','fusion-host.cjs','fusion-setup-log.cjs','fusion-ui.js','fusion-artwork.cjs','fusion-basic-art.cjs','prepare-actions.cjs','windows-file-open.cjs','windows-resources.cjs','windows-program.cjs','windows-registered-app.cjs','windows-folder.cjs','update-check.cjs','sdk-state.cjs','color-dialog.cjs','color-ui.js','plugin-package.cjs','library-window.js','window-chrome.js'])fs.cpSync(path.join(__dirname,n),path.join(out,n),{recursive:true});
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
for(const n of ['deck.js','page.js','protocol.js','constants.js','geometry.js','actions-meta.js','sysstats.js'])fs.cpSync(path.join(src,'../lib',n),path.join(lib,n));
fs.cpSync(path.join(src,'transport.cjs'),path.join(ed,'transport.cjs'));
fs.cpSync(path.join(__dirname,'device-sync-ii.js'),path.join(ed,'device-sync.js'));
// Restore the existing native OLE drop bridge only in the II staging tree.
for(const n of ['native-drop-host.cjs','native-drop-helper.cs','build-native-drop-helper.cjs'])fs.copyFileSync(path.join(src,n),path.join(ed,n));
const dropHostPath=path.join(ed,'native-drop-host.cjs');
let dropHost=fs.readFileSync(dropHostPath,'utf8').replace(/\r\n/g,'\n');
dropHost=replace(dropHost,"constructor(directory,notify){this.directory=directory;this.notify=notify;","constructor(directory,notify,diagnostic=()=>{}){this.directory=directory;this.notify=notify;this.diagnostic=diagnostic;");
dropHost=replace(dropHost,"   if(msg.type==='ready'){this.ready=true;return;}","   this.diagnostic('event',{type:msg.type,id:msg.id||null,active:this.active,reason:msg.reason||null,detail:msg.detail||null,index:msg.result?.index,candidateKind:msg.result?.candidate?.kind||null,error:msg.error||msg.result?.error||null,formats:msg.result?.formats||null});\n   if(msg.type==='ready'){this.ready=true;return;}");
dropHost=replace(dropHost,"  child.stderr.on('data',data=>console.warn('Native drop helper:',String(data).slice(0,1000)));","  child.stderr.on('data',data=>{const message=String(data).slice(0,1000);this.diagnostic('stderr',{message});console.warn('Native drop helper:',message);});");
dropHost=replace(dropHost,"  const gone=()=>{","  const gone=(code)=>{\n   this.diagnostic('exit',{code:typeof code==='number'?code:null,error:code instanceof Error?code.message:null,active:this.active});");
dropHost=replace(dropHost," start(id,owner,rects){"," start(id,owner,rects,virtualSource=false){");
dropHost=replace(dropHost,"this.write({type:'show',id,owner,rects})","this.write({type:'show',id,owner,rects,virtualSource:virtualSource===true})");
dropHost=replace(dropHost,"  const current=this.active;this.active=null;this.write({type:'hide',id:current});","  const current=this.active;this.active=null;this.diagnostic('cancel',{id:current});this.write({type:'hide',id:current});");
fs.writeFileSync(dropHostPath,dropHost);
const dropHelper=path.join(ed,'native-drop-helper.cs');
let dropSource=fs.readFileSync(dropHelper,'utf8').replace(/\r\n/g,'\n');
dropSource=replace(dropSource,'      string ext=Path.GetExtension(path).ToLowerInvariant();\n      return ext==".exe"||ext==".lnk"||ext==".bat"||ext==".cmd" ? new {kind="path",value=path,name=name}:null;','      return new {kind="path",value=path,name=name};');
dropSource=replace(dropSource,'      Inspect.SelfTest();','      Inspect.SelfTest();\n      string ordinary=Path.GetTempFileName();\n      try {if(FromValues(ordinary,null,null,null,null)==null)throw new Exception("Ordinary file drop rejected");} finally {File.Delete(ordinary);}');
dropSource=replace(dropSource,"    public string type {get;set;} public string id {get;set;} public string owner {get;set;} public SlotRect[] rects {get;set;}","    public string type {get;set;} public string id {get;set;} public string owner {get;set;} public SlotRect[] rects {get;set;} public bool virtualSource {get;set;}");
dropSource=replace(dropSource,"handoff.Tick+=delegate {handoff.Stop();Finish(\"end\",null);};","handoff.Tick+=delegate {handoff.Stop();Finish(\"end\",null,\"handoff-timeout\");};");
dropSource=replace(dropSource,"      if(!Int64.TryParse(cmd.owner,out ownerValue)){Emit(new {type=\"end\",id=cmd.id});return;}","      if(!Int64.TryParse(cmd.owner,out ownerValue)){Emit(new {type=\"end\",id=cmd.id,reason=\"invalid-owner\"});return;}");
dropSource=replace(dropSource,"      if(!OverlayNative.IsWindow(owner)||!OverlayNative.IsWindowVisible(owner)){Emit(new {type=\"end\",id=cmd.id});return;}","      if(!OverlayNative.IsWindow(owner)||!OverlayNative.IsWindowVisible(owner)){Emit(new {type=\"end\",id=cmd.id,reason=\"owner-hidden\"});return;}");
dropSource=replace(dropSource,"        Emit(new {type=\"end\",id=cmd.id});return;\n      }\n      active=cmd.id;slots=cmd.rects;","        Emit(new {type=\"end\",id=cmd.id,reason=\"pointer-outside-or-button-up\"});return;\n      }\n      active=cmd.id;slots=cmd.rects;");
dropSource=replace(dropSource,"      Bounds=bounds;handoff.Start();\n      Show();\n      if(!OverlayNative.SetWindowPos(Handle,IntPtr.Zero,bounds.X,bounds.Y,bounds.Width,bounds.Height,0x0010|0x0040)){\n        Finish(\"end\",null);return;\n      }","      Bounds=bounds;handoff.Interval=cmd.virtualSource?2500:1200;handoff.Start();\n      Show();\n      if(!OverlayNative.SetWindowPos(Handle,cmd.virtualSource?new IntPtr(-1):IntPtr.Zero,bounds.X,bounds.Y,bounds.Width,bounds.Height,0x0010|0x0040)){\n        Finish(\"end\",null,\"set-window-pos-failed\");return;\n      }\n      Emit(new {type=\"shown\",id=active,detail=new {virtualSource=cmd.virtualSource,x=bounds.X,y=bounds.Y,width=bounds.Width,height=bounds.Height}});");
dropSource=replace(dropSource,"      try {if(index>=0)candidate=ResolveDrop.FromReport(Inspect.Drop(data,pt,allowed));}","      object formats=null;\n      try {if(index>=0){var report=Inspect.Drop(data,pt,allowed);report.TryGetValue(\"formats\",out formats);candidate=ResolveDrop.FromReport(report);}}");
dropSource=replace(dropSource,"new {index=chosen,candidate=value,error=failure}","new {index=chosen,candidate=value,error=failure,formats=formats}");
dropSource=replace(dropSource,"    void Finish(string type,object result){\n      handoff.Stop();string id=active;active=null;slots=null;Hide();\n      if(id!=null)Emit(new {type=type,id=id,result=result});","    void Finish(string type,object result,string reason=null){\n      handoff.Stop();string id=active;active=null;slots=null;Hide();\n      OverlayNative.SetWindowPos(Handle,new IntPtr(-2),0,0,0,0,0x0010|0x0001|0x0002);\n      if(id!=null)Emit(new {type=type,id=id,result=result,reason=reason});");
dropSource=replace(dropSource,"catch(Exception ex){form.Cancel(null);form.Emit(new {type=\"error\",id=cmd.id,error=ex.Message});}","catch(Exception ex){form.Emit(new {type=\"error\",id=cmd.id,error=ex.Message});form.Cancel(null);}");
dropSource=replace(dropSource,"      if(!String.IsNullOrWhiteSpace(appId)&&appId.Length<=512","      if(String.IsNullOrWhiteSpace(appId)&&!String.IsNullOrEmpty(parsing)){\n        const string prefix=@\"shell:AppsFolder\\\";\n        if(parsing.StartsWith(prefix,StringComparison.OrdinalIgnoreCase))appId=parsing.Substring(prefix.Length);\n        else if(Regex.IsMatch(parsing,@\"^[A-Za-z0-9._-]+![A-Za-z0-9._-]+$\"))appId=parsing;\n      }\n      if(!String.IsNullOrWhiteSpace(appId)&&appId.Length<=512");
dropSource=replace(dropSource,"      Inspect.SelfTest();","      Inspect.SelfTest();\n      if(FromValues(null,@\"shell:AppsFolder\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App\",null,null,null)==null)throw new Exception(\"Virtual app parsing name rejected\");");
fs.writeFileSync(dropHelper,dropSource);
const dropBuild=path.join(ed,'build-native-drop-helper.cjs');
fs.writeFileSync(dropBuild,replace(fs.readFileSync(dropBuild,'utf8'),'../../tools/native-drop-probe/NativeDropProbe.cs','../../../tools/native-drop-probe/NativeDropProbe.cs'));
for(const n of ['index.html','style.css','deck-core.js','editor.js','fusion-batch.js','fusion-drag.cjs','action-panel-icons.js','hotkey-keys.js','deckforge-dialog.js','fusion-press.js','icon-pack.cjs','builtin-iconpacks.json','fonts','ai','assets','bundled']){
 const p=path.join(src,n);if(fs.existsSync(p))fs.cpSync(p,path.join(ed,n),{recursive:true});
}
const root=path.join(__dirname,'../..'),manager=path.join(out,'fusion-manager');fs.mkdirSync(manager);
for(const n of ['main.cjs','preload.cjs','index.html','renderer.js','menu-tree.cjs','command-curation.cjs','fusion-language-catalog.cjs','HELP.md','fusion-command-english-names-v1.json'])fs.copyFileSync(path.join(root,'tools/fusion-manager',n),path.join(manager,n));
for(const n of ['fusion-command-catalog-final.json','fusion-menu-catalog.json','fusion-ui-inventory.py'])fs.copyFileSync(path.join(root,'tools/fusion-mcp',n),path.join(manager,n));
fs.copyFileSync(path.join(src,'fusion-drag.cjs'),path.join(manager,'fusion-drag.cjs'));
for(const n of ['fusion-state-client.cjs','bundled-integration.cjs'])fs.copyFileSync(path.join(src,n),path.join(ed,n));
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
 s=replace(s,'<title>DeckForge — D200X 편집기</title>','<title>DeckForge II '+require('./package.json').version+' Beta</title>');
 s=replace(s,'<script src="./editor.js" defer></script>','<link rel="stylesheet" href="../lab.css"><script src="../color-ui.js" defer></script><script src="../view.js" defer></script><script src="../press-engine.js" defer></script><script src="../settings-ui.js" defer></script><script src="../github-ui.js" defer></script><script src="../marquee-test.js" defer></script><script src="../fusion-ui.js" defer></script><script src="../action-lab.js" defer></script><script src="../library-window.js" defer></script><script src="../window-chrome.js" defer></script><script src="./editor.js" defer></script>');
 s=replace(s,'<script src="./ai-launch.js" defer></script>','');
 s=replace(s,'<body>',"<body>\n  <header id=\"ii-window-titlebar\"><div class=\"ii-window-identity\"><img src=\"./assets/deckforge-app.png\" alt=\"\" draggable=\"false\"><strong>DeckForge II</strong><span id=\"ii-window-version\"></span></div><div class=\"ii-window-controls\" role=\"group\" aria-label=\"창 제어\"><button type=\"button\" id=\"ii-window-pin\" aria-label=\"항상 위\" aria-pressed=\"false\" title=\"항상 위 설정\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M16 3H8l1 7-4 4v2h14v-2l-4-4zM12 16v5\"/></svg></button><button type=\"button\" id=\"ii-window-min\" title=\"최소화\" aria-label=\"최소화\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M6 12h12\"/></svg></button><button type=\"button\" id=\"ii-window-max\" title=\"최대화\" aria-label=\"최대화\" aria-pressed=\"false\"><svg class=\"ii-max-symbol\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"6\" y=\"6\" width=\"12\" height=\"12\" rx=\"1\"/></svg><svg class=\"ii-restore-symbol\" viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"5\" y=\"9\" width=\"10\" height=\"10\" rx=\"1\"/><path d=\"M9 9V5h10v10h-4\"/></svg></button><button type=\"button\" id=\"ii-window-close\" title=\"닫기\" aria-label=\"닫기\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"m6 6 12 12M18 6 6 18\"/></svg></button></div></header>");
 s=replace(s,'class="icon-library-dialog" role="dialog" aria-modal="true"','class="icon-library-dialog" role="dialog" aria-modal="false"');
 s=replace(s,"<footer class=\"icon-library-footer\"><span id=\"icon-library-count\">아이콘 선택</span><button type=\"button\" id=\"icon-pack-check-updates\" title=\"NAS 스토어 업데이트 확인\">업데이트 확인</button><span class=\"icon-zoom\">⌕　⊕</span></footer>","<footer class=\"icon-library-footer\"><span id=\"icon-library-count\">아이콘 선택</span><button type=\"button\" id=\"ii-close-icon-library-footer\">닫기</button></footer>");
 s=replace(s,'<button class="active" type="button" aria-pressed="true">기본 액션</button><button type="button" aria-pressed="false" disabled title="이번 구현 범위에서 제외">플러그인</button>','<button class="active" type="button" aria-pressed="true">버튼</button><button type="button" aria-pressed="false">노브</button>');
 s=replace(s,'<p class="prototype-note">D200X 장치 확인 중 · 액션 실행은 아직 연결되지 않았습니다.</p>','');
 return s;
});
change('icon-pack.cjs',s=>{s=replace(s,'const MAX_ICONS=2500;','const MAX_ICONS=10000;');s=replace(s,"if(buffer.length>1024*1024)","if(buffer.length>4*1024*1024)");s=replace(s,'아이콘은 1~2500개만 지원합니다.','아이콘은 1~10000개만 지원합니다.');s=replace(s,"    name,version,\n    packageProfile:","    name,version,purpose:['fusion-original','fusion-basic','home-assistant'].includes(manifest.DeckForgePurpose)?manifest.DeckForgePurpose:'general',\n    packageProfile:");return s;});
change('action-panel-icons.js',s=>replace(s,'["플러그인 · Home Assistant",["ha-toggle","ha-other"]]','["Home Assistant",["ha-toggle","ha-sensor","ha-other"]],["GitHub",["github-build","github-multi"]],["Fusion",["fusion-command"]]'));
change('deck-core.js',s=>{s=replace(s,"const PLUGIN_ACTION_IDS=['ha-toggle','sd-plugin'];","const PLUGIN_ACTION_IDS=['ha-toggle','ha-sensor','ha-other','github-build','github-multi','fusion-command','sd-plugin'];");s=replace(s,"'ha-toggle':{entityId:''},","'ha-toggle':{entityId:'',linked:[],only:'both'},'ha-sensor':{entityId:'',sensorIds:[]},'ha-other':{entityId:'',service:''},'github-build':{repository:'',workflow:'',branch:'',label:''},'github-multi':{targets:[]},'fusion-command':{commandId:'',commandName:'',tooltip:''},");s=replace(s,"'previous','next','goto','profile','sleep','ha-toggle'];","'previous','next','goto','profile','sleep','ha-toggle','ha-sensor','ha-other','github-build','github-multi','fusion-command'];");return s;});
change('deck-core.js',s=>s.replaceAll('image\\/png;base64','image\\/(?:png|gif);base64'));
change('deck-core.js',s=>{
 s=replace(s,"    if(row.slice(0,13).some(x=>x?.type==='indicator'))return 'existing';","    if(row.slice(0,13).some((x,i)=>(x||pins?.[i])?.type==='indicator'))return 'existing';");
 s=replace(s,"  function migrateIndicators(state,value){","  // Remove only exact copies of a visible pinned indicator. Distinct local\n  // artwork/assignments and all non-indicator actions are retained.\n  function reconcilePinnedIndicatorCopies(state){\n    for(const row of state.pages||[]){\n      for(let i=0;i<13;i++){\n        const pin=state.pinned?.[i];\n        if(pin?.type!=='indicator')continue;\n        const equal=item=>item?.type==='indicator'&&JSON.stringify(cleanAction(item))===JSON.stringify(cleanAction(pin));\n        if(row[i]&&!equal(row[i]))continue;\n        for(let j=0;j<13;j++)if(equal(row[j]))row[j]=null;\n      }\n    }\n  }\n  function migrateIndicators(state,value){");
 s=replace(s,"    // Legacy pins are materialized in the exact slots where they used to show.\n    // Never overwrite a page-local item; don't manufacture additional indicators.\n    for(let i=0;i<13;i++){\n      const pin=state.pinned?.[i];\n      if(pin?.type!=='indicator')continue;\n      for(const row of state.pages)if(!row[i])row[i]=copy(pin);\n      state.pinned[i]=null;\n    }","    // II explicitly supports shared indicator pins; keep them through reload.\n    reconcilePinnedIndicatorCopies(state);");
 s=replace(s,"      state.pinned[index]=copy(item);row[index]=null;","      state.pinned[index]=copy(item);row[index]=null;\n      reconcilePinnedIndicatorCopies(state);");
 return s;
});
change('editor.js',s=>{
 s=replace(s,"function wideUnsavedWarningActive(){return document.querySelector('#inspector-unsaved-dialog')?.open===true;}","function wideUnsavedWarningActive(){return inspectorSession?.dirty===true||document.querySelector('#inspector-unsaved-dialog')?.open===true;}");
 s=replace(s,"function refreshWideUnsavedWarning(){\n  renderGrid();","function refreshWideUnsavedWarning(){\n  renderGrid([13]);");
 s=replace(s,"function revealWideUnsavedWarning(){\n  window.deckBridge","window.IIHandleUnsavedWarningInput=event=>handleWideWarningInput(event,false);\nfunction revealWideUnsavedWarning(){\n  if(inspectorSession?.dirty&&!document.querySelector('#inspector-unsaved-dialog'))showInspectorLeaveDialog(()=>{});\n  window.deckBridge");
 s=replace(s,"function updateInspectorSaveButtons(){\n  const dirty=inspectorSession?.dirty===true;","function syncIIUnsavedState(){\n  const dirty=inspectorSession?.dirty===true;\n  if(syncIIUnsavedState.last===dirty)return;\n  syncIIUnsavedState.last=dirty;\n  if(dirty){window.iconLabCancelPhysical?.();window.clearD200XOpenAppHolds?.('unsaved');window.clearD200XSidePresses?.();window.clearD200XFusionPresses?.();}\n  if(window.scheduleD200XWarningSync)refreshWideUnsavedWarning();\n}\nfunction updateInspectorSaveButtons(){\n  const dirty=inspectorSession?.dirty===true;\n  syncIIUnsavedState();");
 s=replace(s,"  render();beginInspectorSession();\n}\nfunction showInspectorLeaveDialog","  render();beginInspectorSession();syncIIUnsavedState();\n}\nfunction showInspectorLeaveDialog");

 s=replace(s,"    root.className=\"inspector empty\";root.textContent=state.selected===null?\"버튼을 선택하세요\":\"액션을 끌어 이 키에 놓으세요\";","    root.className=\"inspector empty\";const brand=document.createElement(\"div\");brand.className=\"ii-empty-brand\";brand.innerHTML='<img src=\"./assets/deckforge-app.png\" alt=\"\" draggable=\"false\"><span>DeckForge <strong>II</strong></span>';root.append(brand);");
 s=replace(s,"document.title='DeckForge '+version+' — D200X 편집기';","document.title='DeckForge II '+version+' Beta';");
 // Hover during drag is visual only; do not select or persist a physical target.
 s=replace(s,"    button.addEventListener(\"dragenter\",()=>{\n      // Reveal the gesture targets below while an action is dragged over\n      // the physical button/knob, without replacing the drop target.\n      if(state.selected!==index){\n        if(inspectorSession?.dirty)return;\n        state.selected=index;controlGesture='down';\n        persist();renderControlInspector();\n      }\n    });","    button.addEventListener(\"dragenter\",event=>{if(Array.from(event.dataTransfer?.types||[]).includes('application/x-d200x-action')&&window.IIExternalAssignments.dragAllowed(event,index))button.classList.add('drag-over');});");
 s=replace(s,'    button.addEventListener("dragover",event=>{event.preventDefault();button.classList.add("drag-over");});','    button.addEventListener("dragover",event=>{if(!Array.from(event.dataTransfer?.types||[]).includes("application/x-d200x-action")||!window.IIExternalAssignments.dragAllowed(event,index))return;event.preventDefault();event.dataTransfer.dropEffect="copy";button.classList.add("drag-over");});');
 s=replace(s,'      if(isAssignableAction(id))controlDrop(index,id);','      if(/^(?:ulanzi|elgato)::/.test(String(id)))window.IIExternalAssignments.assign(id,index);else if(isAssignableAction(id))controlDrop(index,id);');
 s=replace(s,'    button.addEventListener("click",()=>choose(index));','    button.addEventListener("click",()=>choose(index));\n    button.addEventListener("dblclick",event=>{event.preventDefault();window.IIEditorDoubleClick.activate(index);});');
 s=replace(s,"    if(!state.folderPath?.length&&item.type!=='indicator')add(","    if(!state.folderPath?.length&&item.type==='indicator'){\n      const pin=DeckCore.indicatorPinState(state,index);\n      add(pin.checked?'고정 해제':'고정',pin.blocked?null:()=>{\n        const change=()=>{const before=clone(state);if(!DeckCore.setIndicatorPinned(state,index,!DeckCore.indicatorPinState(state,index).checked))return;inspectorSession=null;if(!persist())state=before;render();};\n        if(inspectorSession?.dirty)showInspectorLeaveDialog(change);else change();\n      });\n    }\n    if(!state.folderPath?.length&&item.type!=='indicator')add(");
 s=replace(s,"        const id=DeckCore.createProfile(state,name,true,profile.id);\n        if(id){DeckCore.switchProfile(state,id);persist();render();}","        await window.IIExternalAssignments.duplicateProfile(name,profile.id);");
 // Reuse the original embedded Fusion panel geometry and integrate the II inspector transaction.
 s=replace(s,"  if($('inspector')?.contains(target))return true;","  if($('inspector')?.contains(target)||target?.closest?.('#fusion-inline-panel'))return true;");
 s=replace(s,"  document.querySelectorAll('.inspector-save,.inspector-cancel').forEach(button=>{button.disabled=!dirty;});","  document.querySelectorAll('.inspector-save,.inspector-cancel').forEach(button=>{button.disabled=!dirty&&!window.IIFusion.panelOpen();});");
 s=replace(s,"  const cancel=createInspectorCommand('취소',discardInspector,'inspector-cancel',!inspectorSession?.dirty);","  const cancel=createInspectorCommand('취소',()=>{discardInspector();if(window.IIFusion.panelOpen())void window.IIFusion.close().catch(e=>window.d200xActionStatus(String(e.message||e)));},'inspector-cancel',!inspectorSession?.dirty);");
 s=replace(s,'  // Device image sync is independent from the committed SDK configuration.\n  scheduleSdkSync();','  // Device image sync is independent from the committed SDK configuration.\n  scheduleSdkSync();window.scheduleDeckSync?.(0);');
 s=replace(s,"  const save=createInspectorCommand('저장',saveInspector,'inspector-save',!inspectorSession?.dirty);","  const save=createInspectorCommand('저장',()=>{saveInspector();if(!inspectorSession?.dirty&&window.IIFusion.panelOpen())void window.IIFusion.close().catch(e=>window.d200xActionStatus(String(e.message||e)));},'inspector-save',!inspectorSession?.dirty);");
 s=replace(s,"   last='';\n   if(open){observer.observe","   last='';updateInspectorSaveButtons();\n   if(open){observer.observe");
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
 s=replace(s,'["플러그인 · Home Assistant", [["ha-toggle","HA 장치 켜기/끄기","⌂"]]]','["Home Assistant", [["ha-toggle","스위치 기기","⌂"],["ha-sensor","센서 기기","◉"],["ha-other","기타 기기","▣"]]],["GitHub",[["github-build","빌드 상태","⌘"],["github-multi","다중 저장소 빌드 상태","⌘"]]],["Fusion",[["fusion-command","Fusion 명령 실행","◇"]]]');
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

 s=replace(s,"if(!String(id).startsWith('sd::'))return DeckCore.createAction(id);",`if(!String(id).startsWith('sd::')){const item=DeckCore.createAction(id);if(!item.title)item.title=ACTIONS.get(id)?.label||'';if(['open','open-app','file-open','folder-shortcut'].includes(id))item.settings.autoAppTitle=item.title;return item;}`);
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
  function createDeckGridButton(i){
    const b=document.createElement('button');b.type='button';b.className='deck-key';b.dataset.index=i;
    b.addEventListener('click',()=>{
      if(i===13&&state.folderPath?.length&&!DeckCore.visibleActions(state)[i]){
        const back=()=>{DeckCore.exitFolder(state);persist();render();};
        if(inspectorSession?.dirty)showInspectorLeaveDialog(back);else back();
      }else choose(i);
    });
    b.addEventListener('dblclick',event=>{event.preventDefault();window.IIEditorDoubleClick.activate(i);});
    b.addEventListener('contextmenu',event=>{if(i>=13)return;event.preventDefault();const open=()=>{choose(i);showMenu(i,event.clientX,event.clientY);};if(inspectorSession?.dirty&&state.selected!==i)showInspectorLeaveDialog(open);else open();});
    const allowDrop=event=>{
      if(i>=13||!window.IIExternalAssignments.dragAllowed(event,i))return;
      const types=Array.from(event.dataTransfer?.types||[]);
      if(externalGridDrop(event)){
        event.preventDefault();b.classList.add('drag-over');
        if(['link','linkMove'].includes(event.dataTransfer.effectAllowed))event.dataTransfer.dropEffect='link';
        armNativeGrid(event);return;
      }
      if(types.includes('application/x-d200x-action')||types.includes('application/x-deckforge-fusion-command')||types.includes('text/plain')){event.preventDefault();b.classList.add('drag-over');}
    };
    b.addEventListener('dragenter',event=>{if(externalGridDrop(event))allowDrop(event);});
    b.addEventListener('dragover',allowDrop);
    b.addEventListener('dragleave',()=>b.classList.remove('drag-over'));
    b.addEventListener('drop',event=>{event.preventDefault();b.classList.remove('drag-over');if(i<13){const command=window.DeckForgeFusionDrag?.decode(event.dataTransfer.getData('text/plain'));if(command){if(nativeGridDrag)clearNativeGridDrag(nativeGridDrag,true);window.IIFusion.drop(command,i);return;}if(externalGridDrop(event)||event.dataTransfer?.files?.length){finishExternalGridDrop(i,event);return;}window.iconLabAssignAction(event.dataTransfer.getData('application/x-d200x-action'),i,true);}});
    return b;
  }`);
 s=replace(s,"function externalGridDrop(ev){\n  const types=Array.from(ev.dataTransfer?.types||[]);\n  return types.includes('Files')&&!types.includes('application/x-d200x-action');\n}\n","let iiLocalGridDrag=false;\ndocument.addEventListener('dragstart',()=>{iiLocalGridDrag=true;},true);\ndocument.addEventListener('dragend',()=>{iiLocalGridDrag=false;},true);\ndocument.addEventListener('drop',()=>{iiLocalGridDrag=false;});\nfunction externalGridDrop(ev){\n  const d=ev.dataTransfer;if(!d||iiLocalGridDrag)return false;\n  const types=Array.from(d.types||[],t=>String(t).toLowerCase());\n  return !types.some(t=>t.startsWith('application/x-d200x-')||t.startsWith('application/x-deckforge-'));\n}\n");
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
 s=replace(s,"  dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();\n  if(draft.type==='audio-play')","  dialog.addEventListener('close',()=>{dialog.remove();opts?.onClose?.();},{once:true});dialog.showModal();\n  if(draft.type==='audio-play')");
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
 s=replace(s,"function pressSlotAction(root,slot){\n  if(!root)return null;","function pressSlotAction(root,slot){\n  if(!root||root.type==='github-multi'&&slot!=='single')return null;");
 s=replace(s,"function pressDisplayAction(root){\n  if(!root||!root.pressMeta)return root;","function pressDisplayAction(root){\n  if(!root||root.type==='github-multi'||!root.pressMeta)return root;");
 s=replace(s,"  const current=DeckCore.visibleActions(state)[index]||null;\n  // A registration","  const current=DeckCore.visibleActions(state)[index]||null;\n  if(current?.type==='github-multi'&&slot!=='single')return false;\n  // A registration");
 s=replace(s,"  const rootItem=state.selected===null?null:state.selected>=14?null:DeckCore.visibleActions(state)[state.selected];\n  const item=pressIsOrdinary(rootItem)&&state.selected<13?\n","  const rootItem=state.selected===null?null:state.selected>=14?null:DeckCore.visibleActions(state)[state.selected];\n  if(rootItem?.type==='github-multi')activePressTab='single';\n  const item=pressIsOrdinary(rootItem)&&state.selected<13?\n");
 s=replace(s,"    const action=ordinary?pressSlotAction(root,slot):slot==='single'?root:null;","    const multiLocked=root.type==='github-multi'&&slot!=='single';\n    const action=ordinary?pressSlotAction(root,slot):slot==='single'?root:null;");
 s=replace(s,"choose.disabled=locked;\n    if(!locked)bindPressTabSelection","choose.disabled=locked||multiLocked;\n    if(!locked&&!multiLocked)bindPressTabSelection");
 s=replace(s,"check.disabled=!ordinary||!action;","check.disabled=!ordinary||!action||multiLocked;");
 s=replace(s,"    actionName.textContent=fixed?DeckCore.INDICATOR_NAV_LABELS","    actionName.textContent=multiLocked?(slot==='double'?'다음 저장소':'빌드 페이지 열기'):fixed?DeckCore.INDICATOR_NAV_LABELS");
 s=replace(s,"    if(!ordinary){grid.append(tile);continue;}","    if(multiLocked){tile.setAttribute('aria-disabled','true');tile.addEventListener('dragover',ev=>{ev.stopPropagation();if(ev.dataTransfer)ev.dataTransfer.dropEffect='none';});tile.addEventListener('drop',ev=>{ev.preventDefault();ev.stopPropagation();});grid.append(tile);continue;}\n    if(!ordinary){grid.append(tile);continue;}");
 s=replace(s,"   const host=$('icon-preview-content');if(!item||!host)return;\n   const visible=displayKeyPressItem(inspectorDisplayItem(item,state.selected),state.selected,true,item);","   const host=$('icon-preview-content');if(!item)return;\n   const visible=displayKeyPressItem(inspectorDisplayItem(item,state.selected),state.selected,true,item);\n   if(item.type==='github-multi')window.IIGitHub.syncInspector(visible,state.selected);\n   if(!host)return;");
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
require('./frontend-api/connect.cjs')(out);
require('node:child_process').execFileSync(process.execPath,['--test',path.join(__dirname,'frontend-api','server.test.cjs')],{stdio:'inherit'});
new (require('node:vm').Script)(fs.readFileSync(path.join(ed,'editor.js'),'utf8'),{filename:'generated-editor.js'});
new (require('node:vm').Script)(fs.readFileSync(path.join(ed,'deck-core.js'),'utf8'),{filename:'generated-deck-core.js'});
require('./prepare-actions.cjs')(src,out);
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
