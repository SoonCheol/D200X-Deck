'use strict';
(()=>{
 const modes=Object.freeze({"marquee-test-01":"PNG 기준","marquee-test-02":"기존 GIF · 진행 고정","marquee-test-03":"마퀴만","marquee-test-04":"경량 GIF · 64색","marquee-test-05":"부분 프레임 GIF","marquee-test-06":"동일 GIF 재전송","marquee-test-07":"기존 GIF · 성공 고정","marquee-test-08":"기존 GIF · 진행 갱신","marquee-test-09":"부분 GIF · 진행 갱신"});
 const isTest=value=>Object.hasOwn(modes,typeof value==='string'?value:value?.type);
 const stages=[['환경 준비',11],['검증 중',19],['설치 파일 생성',29],['파일 업로드',32]];
 const records=new Map();
 const key=index=>JSON.stringify([state.profileId,state.page,state.folderPath||[],DeckCore.activeFolder(state)?.pageIndex||0,index]);
 function rec(item,index){
   if(!Number.isInteger(index)||index<0||index>=13)return null;
   const k=key(index),root=DeckCore.visibleActions(state)[index];
   if(!root||root.type!==item.type)return null;
   let entry=records.get(k);
   if(!entry||entry.root!==root){entry={root,on:false,cycle:0,at:0};records.set(k,entry);}
   while(records.size>128)records.delete(records.keys().next().value);
   return entry;
 }
 function fixture(item,on,cycle=0){
   const id=item.type.slice(-2),stage=stages[cycle%stages.length],success=id==='07';
   const titleStyle={...item.titleStyle,visible:true,align:'top',size:12,bold:false,marquee:on&&id!=='01',marqueeSpeed:1000};
   const base={...item,icon:undefined,keyBackground:{enabled:false,color:'#08090c'},titleStyle,sensorDisplay:true,haRows:undefined,haState:undefined,sensorOverlay:undefined};
   if(!on)return {...base,title:'TEST '+id,titleStyle:{...titleStyle,marquee:false},ghDisplay:{status:'시험 OFF',number:'눌러서 ON',color:'#a6a6a6',progress:null}};
   const ghDisplay=id==='03'?undefined:success?{status:'빌드 성공',number:'#156',color:'#39D98A',progress:1}:{status:stage[0],number:'#156 '+stage[1]+'/37',color:'#FFD35A',progress:stage[1]/37};
   return {...base,title:'D200X-DeckForge',ghDisplay,marqueeDiagnostic:{id,cycle,encoding:id==='04'?'light':['05','09'].includes(id)?'delta':'full',replay:id==='06'}};
 }
 function redraw(index){renderGrid([index]);if(state.selected===index)window.refreshSelectedVisual?.();window.scheduleNativeDeckSync?.([index]);}
 function toggle(item,index){
   const entry=rec(item,index);if(!entry)return false;
   entry.on=!entry.on;entry.cycle=0;entry.at=Date.now();
   void window.deckBridge.labLog({event:'marquee-test-toggle',test:item.type,slot:index+1,on:entry.on}).catch(()=>{});
   redraw(index);return entry.on;
 }
 function visual(item,index){const entry=rec(item,index);return fixture(item,!!entry?.on,entry?.cycle||0);}
 function tick(){
   if(typeof state==='undefined'||inspectorSession?.dirty)return;
   for(const [index,item] of DeckCore.visibleActions(state).entries()){
     if(!isTest(item)||!['08','09'].includes(item.type.slice(-2)))continue;
     const entry=rec(item,index);if(!entry?.on||Date.now()-entry.at<5000)continue;
     entry.at=Date.now();entry.cycle=(entry.cycle+1)%stages.length;
     void window.deckBridge.labLog({event:'marquee-test-tick',test:item.type,slot:index+1,cycle:entry.cycle}).catch(()=>{});redraw(index);
   }
 }
 setInterval(tick,500);
 window.IIMarqueeTest={isTest,description:id=>modes[id]||'',visual,toggle,fixture};
})();
