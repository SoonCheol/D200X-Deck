'use strict';
/* Display synchronization only. Do not execute action handlers in this stage.
 * Render each edited slot as PNG or a device-side looping GIF.
 */
(() => {
  const bridge = window.deckBridge;
  const statusNode = document.getElementById('deck-status');
  if (!bridge) {
    if (statusNode) statusNode.title = '브라우저 미리보기: 장치 연결 없음';
    return;
  }

  let renderSerial=0,slotRevision=0;
  let timeout=null,rendering=false,fullPending=false,renderRetryCount=0;
  // Keep each dirty slot until the exact captured revision has been submitted.
  const dirtyNativeSlots=new Map();
  let lastSentImages = null;
  let lastSentWideMode='blank',lastSentPageStamp=null,lastSentPageToken=null;
  let warningPending=false,warningSending=false;
  let folderNotice=null,folderNoticeTimer=null,folderNoticeReleaseUntil=0;
  const FOLDER_NOTICE_MS=4000;
  let online = false,inputPaused=false;
  let cycleTimer=null,cycleFault=false,cycleStates=new Map();
  const pageSession=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  let pageEntry=null,pageGeneration=0,displayedPageToken=null,externalUsed=false;
  const physicalDownTokens=new Map();
  const PAGE_ENTRY_MAX_MS=500;
  const pressedKeys=new Map();
  const releaseTimers=new Map();
  const pageStamp=()=>String(state.profileId)+':'+state.page+':'+(state.folderPath||[]).join('-')+':'+(DeckCore.activeFolder(state)?.pageIndex||0)+':'+(window.D200XPageStructureEpoch?.()||0);
  const keyPressed=index=>pressedKeys.get(index)===pageStamp();
  window.D200XPhysicalKeyPressed=keyPressed;
  let lastStatusMessage='';
  const text = message => { if(message===lastStatusMessage)return;lastStatusMessage=message;void bridge.labLog({event:'device-status',message:String(message)}).catch(()=>{}); };

  bridge.onStatus(status => {
    const wasOnline=online,wasPaused=inputPaused;online = Boolean(status?.connected);inputPaused=Boolean(status?.paused||status?.inputSuspended);
    if(status?.inputSuspended)displayedPageToken=null;
    if(!online||inputPaused){stopMarqueeCycles();window.iconLabCancelPhysical?.();}
    if(online&&!wasOnline)cycleFault=false;
    if(online&&wasPaused&&!inputPaused)schedule(0);
    if(inputPaused&&!wasPaused){physicalDownTokens.clear();pressedKeys.clear();for(const timer of releaseTimers.values())clearTimeout(timer);releaseTimers.clear();window.clearD200XOpenAppHolds?.('input-paused');window.clearD200XFusionPresses?.();window.clearD200XSidePresses?.();window.clearD200XWarningPresses?.();schedule(0);}
    if(!online){
      clearFolderNotice(false);folderNoticeReleaseUntil=0;
      window.clearD200XNativeWide?.();
      window.clearD200XOpenAppHolds?.('hid-disconnect');
      window.clearD200XFusionPresses?.();
      window.clearD200XSidePresses?.();
      window.clearD200XWarningPresses?.();
      displayedPageToken=null;physicalDownTokens.clear();
      pressedKeys.clear();
      for(const timer of releaseTimers.values())clearTimeout(timer);
      releaseTimers.clear();
    }
    if (statusNode) {
      statusNode.classList.toggle('online', online);
      statusNode.title = online
        ? (status?.paused?'D200X 연결됨 · 입력 일시정지':'D200X 연결됨')
        : 'D200X 미연결 — ' + (status?.message || 'USB 장치를 찾을 수 없습니다.');
    }
    try{void bridge.labLog({event:'usb-sleep-trace',stage:'renderer-status',connected:online,enabled:!!status?.enabled,paused:!!status?.paused,inputSuspended:!!status?.inputSuspended,inputPaused,physicalDownCount:physicalDownTokens.size,pressedCount:pressedKeys.size,tooltip:statusNode?.title||'',message:String(status?.message||'')}).catch(()=>{});}catch{}
    text(online
      ? (status?.paused?'D200X 연결됨 · 입력 일시정지':'D200X 연결됨 · 화면 동기화')
      : 'D200X 미연결 · ' + (status?.message || '장치 확인 중'));
    if (online&&!wasOnline){if(window.D200XUnsavedWarning?.())window.scheduleD200XWarningSync?.();else schedule(0);}
  });
  bridge.onError(message => {cycleFault=true;stopMarqueeCycles();text('D200X 전송 오류: ' + message);});
  bridge.onSynced(details => {
    if(online&&details?.pageToken===pageEntry?.token)displayedPageToken=details.pageToken;
    // Transfer details are already logged by the device host; no main-screen diagnostic.
  });
  // The old inspector status node is deliberately hidden; keep the approved
  // layout fixed and show only folder failures as a temporary bottom alert.
  let folderErrorTimer=null;
  function clearFolderNotice(refresh=true){
    clearTimeout(folderNoticeTimer);folderNoticeTimer=null;
    const had=!!folderNotice;folderNotice=null;
    if(had&&refresh&&online)schedule(0);
  }
  function showFolderNotice(message){
    if(!online||window.D200XUnsavedWarning?.()||!pageEntry?.token)return;
    clearFolderNotice(false);
    const detail=message.includes('존재하지 않습니다')?'폴더가 존재하지 않습니다':message.includes('접근할 수 없습니다')?'폴더에 접근할 수 없습니다':message.includes('탭')||message.includes('TAB_')?'대상 탭을 확인할 수 없습니다':message.includes('전면 활성화')||message.includes('FOCUS_')?'창을 앞으로 가져올 수 없습니다':'폴더를 열 수 없습니다';
    folderNotice={token:pageEntry.token,detail};
    folderNoticeTimer=setTimeout(()=>clearFolderNotice(),FOLDER_NOTICE_MS);schedule(0);
  }
  window.d200xActionStatus = message => {
    text('D200X 동작 · ' + message);
    const value=String(message),start=value.indexOf('폴더 열기 실패:');
    if(start<0)return;
    let alert=document.getElementById('ii-folder-error-status');
    if(!alert){alert=document.createElement('div');alert.id='ii-folder-error-status';alert.setAttribute('role','alert');alert.style.cssText='position:fixed;bottom:8px;left:12px;right:12px;z-index:1000;padding:6px 10px;background:#392526;color:#ffb4a9;border:1px solid #915553;border-radius:4px;font-size:12px;overflow-wrap:anywhere;pointer-events:none';document.body.append(alert);}
    alert.textContent=value.slice(start);alert.title=alert.textContent;alert.hidden=false;
    showFolderNotice(alert.textContent);
    clearTimeout(folderErrorTimer);folderErrorTimer=setTimeout(()=>{alert.hidden=true;},12000);
  };
  bridge.onKey(event => {
    const traceDrop=stage=>{if(event?.pressed===true&&Number(event?.kind)===1&&Number(event.index)>=0&&Number(event.index)<13)void bridge.labLog({event:'physical-input-drop-ii',slot:Number(event.index),stage}).catch(()=>{});};
    if(inputPaused){traceDrop('paused');return;}
    // A brief visual press acknowledgement, independent of action/HA state.
    const keyIndex=Number(event?.index);
    if(Number(event?.kind)===1&&Number.isInteger(keyIndex)&&keyIndex>=0&&keyIndex<13){
      // A late release must never activate a different page's action.
      const token=pageEntry?.token;
      if(event.pressed){
        if(displayedPageToken!==token||physicalDownTokens.has(keyIndex)&&physicalDownTokens.get(keyIndex)!==token){
          physicalDownTokens.set(keyIndex,null);traceDrop('page-token');text('페이지 전환 중 · 버튼 입력 보류');return;
        }
        if(physicalDownTokens.has(keyIndex)&&physicalDownTokens.get(keyIndex)===token&&DeckCore.visibleActions(state)[keyIndex]?.type==='folder'){traceDrop('duplicate-folder-down');return;}
        physicalDownTokens.set(keyIndex,token);
      }else{
        const down=physicalDownTokens.get(keyIndex);physicalDownTokens.delete(keyIndex);
        if(down!==token||displayedPageToken!==token)return;
      }
    }
    // Wide key (13/14) has its own mode switch. Do not schedule full-page
    // press/release repaints: those can overwrite the newly chosen mode.
    if(Number(event?.kind)===1&&Number.isInteger(keyIndex)&&keyIndex>=0&&keyIndex<13){
      const oldTimer=releaseTimers.get(keyIndex);
      if(oldTimer){clearTimeout(oldTimer);releaseTimers.delete(keyIndex);}
      if(event.pressed){
        window.clearD200XVisualPreview?.(keyIndex);
        pressedKeys.set(keyIndex,pageStamp());
        schedule(0);window.refreshKeyPressIcons?.();
      }else{
        const raw=DeckCore.visibleActions(state)[keyIndex];
        const current=window.getD200XDisplayItem?.(raw,keyIndex);
        // Different Down artwork returns at the physical Up event.
        // Identical artwork preserves the existing short shrink animation.
        const release=()=>{
          pressedKeys.delete(keyIndex);releaseTimers.delete(keyIndex);
          schedule(0);window.refreshKeyPressIcons?.();
        };
        if(current?.keyPressAlternate)release();
        else releaseTimers.set(keyIndex,setTimeout(release,120));
      }
    }
    if((keyIndex===13||keyIndex===14)&&event?.pressed===true)
      console.info('[D200X wide display press]',{index:keyIndex,kind:event.kind,state:event.state});
    if(!online)return;
    // Only the reserved warning input may bypass the dirty/page guard.
    // All ordinary keys, knobs and navigation remain blocked while dirty.
    if((keyIndex===13||keyIndex===14)&&event?.knob!==true){
      const warning=window.IIHandleUnsavedWarningInput?.(event);
      if(warning){if(warning.message)text(warning.message);return;}
      const now=Date.now();
      if(folderNotice||now<folderNoticeReleaseUntil){
        if(DeckCore.isWideDisplayPress(event)){folderNoticeReleaseUntil=now+600;clearFolderNotice();}
        return;
      }
    }
    if(displayedPageToken!==pageEntry?.token||inspectorSession?.dirty){traceDrop(inspectorSession?.dirty?'dirty':'page-token');return;}
    if(keyIndex>=0&&keyIndex<13&&Number(event?.kind)===1){void window.iconLabPhysicalInput(keyIndex,Boolean(event.pressed));return;}
    const result = window.executeD200XKey?.(event);
    if (result) { text('D200X 버튼 #' + event.index + ' · ' + result); return; }
    if((keyIndex===13||keyIndex===14)&&event?.pressed===true){
      text('가로 버튼 입력 수신 ('+keyIndex+') · 화면 전환 처리 안 됨');
      return;
    }
    const where = Number(event?.kind) === 1 ? '버튼' : '입력 종류 ' + event?.kind;
    const direction = event?.pressed ? '누름' : '뗌';
    if (event?.pressed) text('D200X 입력 수신 · ' + where + ' #' + event.index +
      ' · 해당 동작은 아직 실행되지 않음');
  });

  // DeckForge renders titles over a fixed full-key icon.
  // Preserve the established 72px logical font scale; D200X accepts 196px PNG.
  // Rendering both views from this compositor prevents CSS flex layout drift.
  function applyTitleFont(ctx,height,style){
    const baseSize = Math.max(8, Math.min(48, Number(style?.size) || 12));
    const fontSize = baseSize * height / 72;
    const family = style?.family === 'Segoe UI' ? '"Segoe UI"'
      : style?.family === 'Malgun Gothic' ? '"Malgun Gothic"'
      : '"DeckForge Pretendard"';
    ctx.font = (style?.italic ? 'italic ' : '') +
      (style?.bold ? 'bold ' : '') + fontSize + 'px ' + family + ',sans-serif';
    return fontSize;
  }
  let marqueeMeasureContext=null;
  function marqueePlan(descriptor){
    const item=descriptor.visual,style=item?.titleStyle;
    if(descriptor.wide||!item?.title||style?.marquee!==true||style.visible===false)return null;
    const title=String(item.title).replace(/\r?\n|<br\s*\/?>/gi,' ');
    marqueeMeasureContext??=document.createElement('canvas').getContext('2d');
    applyTitleFont(marqueeMeasureContext,196,style);
    const textWidth=marqueeMeasureContext.measureText(title).width;
    const geometry=window.iiMarqueeGeometry(180,Math.max(8,Math.min(48,Number(style.size)||12))*196/72,textWidth);
    if(!geometry)return null;
    const pxPerSec={1000:48,2000:32,3000:16}[style.marqueeSpeed]||48;
    return {title,textWidth,...geometry,count:Math.ceil(geometry.distance/pxPerSec*10)};
  }
  function drawMarqueeText(ctx,plan,style,offset,bottomMargin=6,topMargin=6){
    const fontSize=applyTitleFont(ctx,196,style),lineHeight=fontSize*1.13;
    const align=({left:'bottom',center:'middle',right:'top'})[style.align]||style.align;
    const top=align==='top'?topMargin:align==='middle'?(196-lineHeight)/2:196-lineHeight-bottomMargin;
    const y=top+lineHeight/2;
    ctx.save();ctx.beginPath();ctx.rect(8,0,180,196);ctx.clip();
    ctx.textAlign='left';ctx.textBaseline='middle';ctx.lineJoin='round';
    for(const x of [8-offset,8-offset+plan.distance]){
    if(style.backgroundEnabled===true){
      const padX=6*196/144,padY=3*196/144,w=plan.textWidth+2*padX,h=lineHeight+2*padY;
      ctx.save();ctx.globalAlpha=Number.isFinite(style.backgroundOpacity)?Math.max(0,Math.min(100,style.backgroundOpacity))/100:.65;
      ctx.fillStyle=/^#[0-9a-f]{6}$/i.test(style.backgroundColor)?style.backgroundColor:'#000000';
      ctx.beginPath();ctx.roundRect(x-padX,top-padY,w,h,Math.min(8*196/144,w/2,h/2));ctx.fill();ctx.restore();
    }
    ctx.fillStyle=style.color||'#ffffff';
    const outline={none:0,thin:fontSize/16,medium:fontSize/10,thick:fontSize/6}[style.outlineWidth||'thin']??fontSize/16;
    if(outline>0){ctx.strokeStyle=/^#[0-9a-f]{6}$/i.test(style.outlineColor)?style.outlineColor:'#000000';ctx.lineWidth=Math.max(1,outline);ctx.strokeText(plan.title,x,y);}
    ctx.fillText(plan.title,x,y);if(style.underline)ctx.fillRect(x,y+fontSize*.48,plan.textWidth,Math.max(1,fontSize/15));
    }
    ctx.restore();
  }
  function drawText(ctx, title, width, height, style, bottomMargin=6,topMargin=6) {
    if (!title || style?.visible === false) return;
    const alignment = ({left:'bottom',center:'middle',right:'top'})[style?.align]
      || (['top','middle','bottom'].includes(style?.align) ? style.align : 'bottom');
    const fontSize=applyTitleFont(ctx,height,style);
    ctx.fillStyle = style?.color || '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    // Title text may overlay artwork; its font size does not control artwork geometry.
    const maxWidth = width - 16;
    const lines = [];
    for (const paragraph of String(title).split(/\r?\n|<br\s*\/?>/gi)) {
      let line = '';
      for (const ch of Array.from(paragraph)) {
        if (ctx.measureText(line + ch).width > maxWidth && line) {
          lines.push(line);
          line = '';
        }
        line += ch;
      }
      if (line || paragraph === '') lines.push(line);
    }
    const lineHeight = fontSize * 1.13;
    const visibleLines = lines.slice(0, Math.max(1, Math.min(3, Math.floor((height - 12) / lineHeight))));
    const blockHeight = visibleLines.length * lineHeight;
    const top = alignment === 'top' ? topMargin
      : alignment === 'middle' ? (height - blockHeight)/2
      : height - blockHeight - bottomMargin;
    // Subtitle background is one rounded block, sized to the longest rendered line.
    if(style?.backgroundEnabled===true&&visibleLines.some(value=>value.trim())){
      const scale=height/144,padX=6*scale,padY=3*scale;
      const longest=Math.max(...visibleLines.map(value=>Math.min(maxWidth,ctx.measureText(value).width)));
      const w=Math.min(width,longest+padX*2),y=Math.max(0,top-padY);
      const h=Math.min(height-y,blockHeight+padY*2);
      const opacity=Number.isFinite(style.backgroundOpacity)?Math.max(0,Math.min(100,style.backgroundOpacity)):65;
      ctx.save();
      ctx.globalAlpha=opacity/100;
      ctx.fillStyle=/^#[0-9a-fA-F]{6}$/.test(style.backgroundColor)?style.backgroundColor:'#000000';
      ctx.beginPath();ctx.roundRect((width-w)/2,y,w,h,Math.min(8*scale,w/2,h/2));ctx.fill();
      ctx.restore();
    }
    visibleLines.forEach((value,index)=>{
      const y = top + (index + 0.5) * lineHeight;
      // A subtle black outline is readable over bright icons without
      // adding an unwanted background when title background is disabled.
      const outlineColor = /^#[0-9a-fA-F]{6}$/.test(style?.outlineColor)
        ? style.outlineColor : '#000000';
      const outlineWidth = {none:0,thin:fontSize/16,medium:fontSize/10,thick:fontSize/6}
        [style?.outlineWidth || 'thin'] ?? fontSize/16;
      if(outlineWidth>0){
        ctx.strokeStyle=outlineColor;
        ctx.lineWidth=Math.max(1,outlineWidth);
        ctx.strokeText(value,width/2,y,maxWidth);
      }
      ctx.fillText(value,width/2,y,maxWidth);
      if(style?.underline){
        const actual = Math.min(maxWidth,ctx.measureText(value).width);
        ctx.fillRect((width-actual)/2,y+fontSize*0.48,actual,Math.max(1,fontSize/15));
      }
    });
  }

  function imageLoaded(source) {
    return new Promise(resolve => {
      const img = new Image();
      let settled=false;
      const finish=value=>{
        if(settled)return;settled=true;clearTimeout(timer);
        img.onload=null;img.onerror=null;resolve(value);
      };
      const timer=setTimeout(()=>finish(null),5000);
      img.onload=()=>finish(img);
      img.onerror=()=>finish(null);
      img.src=source;
    });
  }

  function drawWidePanel(ctx,width,height,mode,now=new Date(),knobs=null){
    const text=(value,x,y,font,align='center',color='#ffffff')=>{
      ctx.font=font;ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(value,x,y);
    };
    ctx.fillStyle='#111823';ctx.fillRect(0,0,width,height);
    const w=width,h=height;
    if(mode==='unsaved'){
      ctx.fillStyle='#301c18';ctx.fillRect(0,0,w,h);
      ctx.strokeStyle='#dc9944';ctx.lineWidth=4;ctx.strokeRect(4,4,w-8,h-8);
      ctx.fillStyle='#ffbd59';ctx.beginPath();
      ctx.moveTo(w/2,18);ctx.lineTo(w/2-29,69);ctx.lineTo(w/2+29,69);ctx.closePath();ctx.fill();
      text('!',w/2,55,'bold 33px "DeckForge Pretendard",sans-serif','center','#301c18');
      text('저장하지 않은 변경 사항',w/2,105,'bold 28px "DeckForge Pretendard",sans-serif','center','#ffbd59');
      text('이 버튼을 눌러 확인',w/2,145,'23px "DeckForge Pretendard",sans-serif');
      text('DeckForge',w/2,174,'17px "DeckForge Pretendard",sans-serif','center','#d5bca9');
    }else if(mode==='clock'){
      const radius=69,cx=88,cy=h/2;
      ctx.strokeStyle='#7e93ab';ctx.lineWidth=3;ctx.beginPath();ctx.arc(cx,cy,radius,0,Math.PI*2);ctx.stroke();
      for(let i=0;i<12;i++){
        const angle=i*Math.PI/6-Math.PI/2;
        const x1=cx+Math.cos(angle)*(radius-12),y1=cy+Math.sin(angle)*(radius-12);
        const x2=cx+Math.cos(angle)*(radius-5),y2=cy+Math.sin(angle)*(radius-5);
        ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
      }
      const hands=[[((now.getHours()%12)+now.getMinutes()/60)*Math.PI/6,39,5],
        [(now.getMinutes()+now.getSeconds()/60)*Math.PI/30,56,3],
        [now.getSeconds()*Math.PI/30,60,1]];
      hands.forEach(([angle,len,lineWidth])=>{
        const a=angle-Math.PI/2;ctx.lineWidth=lineWidth;
        ctx.strokeStyle=lineWidth===1?'#fa7272':'#e8f1fa';
        ctx.beginPath();ctx.moveTo(cx,cy);
        ctx.lineTo(cx+Math.cos(a)*len,cy+Math.sin(a)*len);ctx.stroke();
      });
      const hh=String(now.getHours()).padStart(2,'0'),mm=String(now.getMinutes()).padStart(2,'0');
      text(hh+':'+mm,278,82,'bold 49px "DeckForge Pretendard",sans-serif');
      text(now.toLocaleDateString('ko-KR',{month:'2-digit',day:'2-digit',weekday:'short'}),278,134,'22px "DeckForge Pretendard",sans-serif','center','#aebbd0');
    }else if(mode==='datetime'){
      const date=now.toLocaleDateString('ko-KR',{year:'numeric',month:'long',day:'numeric'});
      const day=now.toLocaleDateString('ko-KR',{weekday:'long'});
      text(date,w/2,43,'bold 27px "DeckForge Pretendard",sans-serif');
      text(now.toLocaleTimeString('ko-KR',{hour12:false,hour:'2-digit',minute:'2-digit'}),w/2,107,'bold 60px "DeckForge Pretendard",sans-serif');
      text(day,w/2,167,'24px "DeckForge Pretendard",sans-serif','center','#aebbd0');
    }else if(mode==='knobs'){
      const info=knobs??window.D200XKnobInfo?.()??[];
      info.slice(0,3).forEach((knob,i)=>{
        const x=65+i*131;
        if(i){
          ctx.strokeStyle='#364657';ctx.lineWidth=1;
          ctx.beginPath();ctx.moveTo(i*131,22);ctx.lineTo(i*131,174);ctx.stroke();
        }
        // Bound each label to its own 112px column; never spill into a
        // neighboring knob, even with long Korean titles.
        const draw=(value,y,size,color='#ffffff')=>{
          ctx.font='bold '+size+'px "DeckForge Pretendard",sans-serif';
          ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;
          ctx.fillText(String(value),x,y,112);
        };
        draw(knob.name||'노브 '+(i+1),38,18,'#aebbd0');
        draw(knob.title||'미설정',83,19);
        if(knob.detail)draw(knob.detail,132,18,'#aebbd0');
      });
    }else{
      text('CPU',76,55,'bold 25px "DeckForge Pretendard",sans-serif');
      text('RAM',196,55,'bold 25px "DeckForge Pretendard",sans-serif');
      text('GPU',316,55,'bold 25px "DeckForge Pretendard",sans-serif');
      text('장치에서 실시간 표시',w/2,125,'21px "DeckForge Pretendard",sans-serif','center','#aebbd0');
    }
  }
  async function drawNativeWide(ctx,frame){
    if(frame.kind==='png'){
      const image=await imageLoaded(frame.data);
      if(!image||image.width!==392||image.height!==196)return false;
      ctx.drawImage(image,0,0,392,196);return true;
    }
    ctx.fillStyle=frame.background;ctx.fillRect(0,0,392,196);
    for(const e of frame.elements){
      ctx.save();ctx.beginPath();ctx.rect(e.x,e.y,e.w,e.h);ctx.clip();
      ctx.fillStyle=e.color;
      if(e.type==='text'){
        ctx.font=e.size+'px "Malgun Gothic","Segoe UI",sans-serif';
        ctx.textAlign=e.align;ctx.textBaseline='middle';
        const x=e.align==='left'?e.x:e.align==='right'?e.x+e.w:e.x+e.w/2;
        ctx.fillText(e.text,x,e.y+e.h/2,e.w);
      }else if(e.type==='rect')ctx.fillRect(e.x,e.y,e.w,e.h);
      else if(e.type==='bar'){
        ctx.fillStyle=e.track;ctx.fillRect(e.x,e.y,e.w,e.h);
        ctx.fillStyle=e.color;ctx.fillRect(e.x,e.y,e.w*e.value,e.h);
      }
      ctx.restore();
    }
    return true;
  }
  // The reserved folder-back key is still the original navigation action.
  // Resolve names from the active folder route, including inherited root pins.
  function folderBackInfo(source=state){
    const path=source.folderPath||[];
    if(!path.length)return null;
    const names=[];
    for(let depth=1;depth<=path.length;depth++){
      const folder=DeckCore.activeFolder({...source,folderPath:path.slice(0,depth)});
      if(!folder)return null;
      const pair=folder.settings?.stateTitles;
      const candidates=[pair?.first?.enabled!==false?pair?.first?.title:null,pair?.second?.enabled===true?pair.second.title:null,pair?.first?.title,pair?.second?.title,folder.title,'폴더'];
      names.push(candidates.map(v=>typeof v==='string'?v.replace(/<br\s*\/?>|\r?\n/g,' ').trim():'').find(Boolean));
    }
    const folder=DeckCore.activeFolder(source);
    return {names,depth:path.length,page:(folder.pageIndex||0)+1,total:DeckCore.folderPageCount(source)};
  }
  const folderFont=(size,weight=600)=>weight+' '+size+'px "DeckForge Pretendard",sans-serif';
  const folderPathText=info=>'\\'+info.names.join('\\')+'\\';
  function fitFolderLine(ctx,value,width,sizes,weight,keepEnd=false){
    for(const size of sizes){
      ctx.font=folderFont(size,weight);
      if(ctx.measureText(value).width<=width)return {text:value,size,truncated:false};
    }
    const size=sizes.at(-1);ctx.font=folderFont(size,weight);
    const chars=Array.from(value);
    while(chars.length&&ctx.measureText(keepEnd?'…'+chars.join(''):chars.join('')+'…').width>width){
      if(keepEnd)chars.shift();else chars.pop();
    }
    return {text:keepEnd?'…'+chars.join(''):chars.join('')+'…',size,truncated:true};
  }
  // Reserve the top area for up to two left-aligned path lines.
  // Prefer wrapping at a folder separator, otherwise break by Unicode characters.
  function folderPathLines(ctx,path,size){
    ctx.font=folderFont(size);
    if(ctx.measureText(path).width<=368)return [path];
    const chars=Array.from(path);
    let end=0,boundary=0;
    while(end<chars.length&&ctx.measureText(chars.slice(0,end+1).join('')).width<=368){
      end++;if(chars[end-1]==='\\')boundary=end;
    }
    const cut=boundary>1?boundary:Math.max(1,end);
    return [chars.slice(0,cut).join(''),chars.slice(cut).join('')];
  }
  function folderPathLayout(ctx,path,allowShrink=true){
    // Canvas font sizes are CSS pixels: one point equals 4/3 px.
    const sizes=(allowShrink?[29,26,24,22,20]:[29]).map(size=>size+4/3);
    for(const size of sizes){
      const lines=folderPathLines(ctx,path,size);
      if(lines.every(line=>ctx.measureText(line).width<=368))return {lines,size,truncated:false};
    }
    const size=sizes.at(-1),lines=folderPathLines(ctx,path,size);
    if(!allowShrink)return {lines,size,truncated:false,overflow:true};
    const fit=fitFolderLine(ctx,lines[1],368,[size],600,true);
    return {lines:[lines[0],fit.text],size,truncated:fit.truncated};
  }
  function drawFolderBackPanel(ctx,info,offset=null,distance=0){
    ctx.fillStyle='#ffffff';ctx.textBaseline='alphabetic';ctx.textAlign='left';
    const path=folderPathText(info),layout=folderPathLayout(ctx,path,offset===null);
    ctx.font=folderFont(layout.size);
    ctx.save();ctx.beginPath();ctx.rect(8,0,376,80);ctx.clip();
    ctx.fillText(layout.lines[0],12,layout.lines.length>1?38:40);
    if(layout.lines.length>1){
      if(offset===null)ctx.fillText(layout.lines[1],12,72);
      else{ctx.fillText(layout.lines[1],12-offset,72);ctx.fillText(layout.lines[1],12-offset+distance,72);}
    }
    ctx.restore();
    ctx.strokeStyle='#414141';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(12,81);ctx.lineTo(380,81);ctx.stroke();
    const parts=[[String(info.page),76,700],[' / ',40,400],[String(info.total),76,700]];
    const widths=parts.map(([s,size,weight])=>{ctx.font=folderFont(size,weight);return ctx.measureText(s).width;});
    const totalWidth=widths.reduce((a,b)=>a+b,0),scale=Math.min(1,274/totalWidth);
    let x=151-totalWidth*scale/2;
    ctx.textAlign='left';
    parts.forEach(([s,size,weight],i)=>{ctx.font=folderFont(size*scale,weight);ctx.fillText(s,x,169);x+=widths[i]*scale;});
    ctx.strokeStyle='#ffffff';ctx.lineWidth=5;ctx.beginPath();ctx.arc(334,138,39,0,Math.PI*2);ctx.stroke();
    ctx.lineWidth=7;ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(320,115);ctx.lineTo(320,146);ctx.quadraticCurveTo(320,155,332,155);ctx.lineTo(353,155);
    ctx.moveTo(305,130);ctx.lineTo(320,115);ctx.lineTo(335,130);ctx.stroke();
  }
  const bitmapCache=DeckCore.createBitmapCache();
  let fontEpoch=0;
  const styleFields=['visible','align','family','size','bold','italic','underline','color','outlineColor','outlineWidth','backgroundEnabled','backgroundColor','backgroundOpacity','marquee','marqueeSpeed'];
  const visualStyle=style=>style?Object.fromEntries(styleFields.map(key=>[key,style[key]])):undefined;
  // Only the automatically supplied Fusion command artwork is constrained.
  // Explicit key artwork and background images retain the normal full canvas.
  function keyDescriptor(item,index,previewPressed=false){
    const wide=index===13;
    const wideMode=item?.type==='wide-display'?(item.wideNotice?'unsaved':window.D200XWideModeName?.()||'clock'):null;
    const panelArtwork=item&&!item.icon?.glyph&&item.icon?.kind!=='file'?window.D200XPanelIcons?.keyArtwork?.(item.type)||null:null;
    const background=item?.keyBackground||item?.settings?.keyBackgrounds?.default;
    const visual=item?{type:item.type,title:item.title||'',titleStyle:visualStyle(item.titleStyle),
      icon:item.icon?{kind:item.icon.kind,value:item.icon.value,glyph:item.icon.glyph}:undefined,
      keyBackground:background?{enabled:background.enabled,color:background.color}:undefined,
      haRows:item.haRows,haValuesOnly:item.haValuesOnly===true,haState:item.haState,ghDisplay:item.ghDisplay,marqueeDiagnostic:item.marqueeDiagnostic,sensorDisplay:item.sensorDisplay===true,sensorOverlay:item.sensorDisplay===true&&typeof item.sensorOverlay==='string'?item.sensorOverlay:null,
      indicatorNumber:item.indicatorNumber,indicatorNumberStyle:visualStyle(item.indicatorNumberStyle),
      fusionOffline:item.fusionOffline===true,artworkLayout:window.iiFusionArtworkLayout(item),titleReserve:window.iiTitleReserve(item,index),iconTitleLayout:window.iiIconTitleLayout(item,index),iconScale:window.iiIconScaleFactor(item,index),iconPosition:window.iiIconRenderPosition(item,index),titleRenderState:item.titleRenderState,
      wideNotice:item.wideNotice===true,wideOverlay:item.wideOverlay?JSON.parse(JSON.stringify(item.wideOverlay)):undefined}:null;
    const pressed=Boolean(item&&(keyPressed(index)||previewPressed||item.previewPressed===true)&&!item.keyPressAlternate);
    const time=wideMode==='clock'?Math.floor(Date.now()/1000)*1000:wideMode==='datetime'?Math.floor(Date.now()/60000)*60000:0;
    const knobs=wideMode==='knobs'?(window.D200XKnobInfo?.()||[]).map(k=>({name:k.name,title:k.title,detail:k.detail,icon:k.icon})):null;
    const folderBack=wide&&item?.type==='folder-back'&&!DeckCore.visibleActions(state)?.[13]?folderBackInfo():null;
    return {version:1,fontEpoch,wide,visual,pressed,panelArtwork,fallback:item?ACTIONS.get(item.type)?.icon||'•':'•',wideMode,time,knobs,folderBack};
  }
  function prepareDeckKeyImage(item,index,previewPressed=false){
    const descriptor=keyDescriptor(item,index,previewPressed);
    return {signature:JSON.stringify(descriptor),render:async()=>{
      await document.fonts?.ready;
      const ready={...descriptor,fontEpoch};
      return bitmapCache.get(JSON.stringify(ready),()=>composeSlot(ready));
    }};
  }
  const {gifLimitForSlot}=window.IIGifBudget;
  const marqueeBlocked=new Set();
  function gifByteLength(b64){return b64.length/4*3-(b64.endsWith('==')?2:b64.endsWith('=')?1:0);}
  function withinMarqueeBudget(gif,index=0){return gifByteLength(gif)<=gifLimitForSlot(index);}
  // Match the actual generated visual and selected title state, not the other state's press animation flag.
  // A different configuration can be tried without mutating the saved profile.
  function marqueeKey(descriptor){
    return JSON.stringify({...descriptor,pressed:false,visual:{...descriptor.visual,titleStyle:{...descriptor.visual.titleStyle,marquee:true}}});
  }
  window.iiMarqueeBlocked=(item,index)=>!!item&&marqueeBlocked.has(marqueeKey(keyDescriptor(item,index,false)));
  window.iiMultiMarqueeBlocked=(item,index)=>item?.type==='github-multi'&&window.iiMarqueeBlocked(item,index);
  function blockMarquee(descriptor,index,bytes){
    const key=marqueeKey(descriptor);
    if(marqueeBlocked.has(key))return;
    marqueeBlocked.add(key);
    if(marqueeBlocked.size>192)marqueeBlocked.delete(marqueeBlocked.values().next().value);
    void bridge.labLog({event:descriptor.visual.type==='github-multi'?'multi-marquee-disabled':'marquee-disabled',actionType:descriptor.visual.type,slot:index+1,bytes,limit:gifLimitForSlot(index)}).catch(()=>{});
    // No error popup or error icon: keep the regular button content.
    renderGrid([index]);window.refreshSelectedVisual?.();
    for(const section of document.querySelectorAll('.ii-github-multi-fields'))section.dispatchEvent(new Event('ii-marquee-budget-change'));
  }
  // A split is only a host-side sequence of independent, ordinary GIF uploads.
  // Each segment begins with a full opaque frame. No firmware/cache commands.
  const MARQUEE_SEGMENT_FRAMES=30, MARQUEE_FRAME_MS=100;
  const splitCache=DeckCore.createBitmapCache({maxEntries:48,maxBytes:32*1024*1024});
  function splitRanges(count){
    if(!Number.isSafeInteger(count)||count<2)throw Error('Invalid GIF frame count');
    const ranges=[];
    for(let start=0;start<count;){
      let n=Math.min(MARQUEE_SEGMENT_FRAMES,count-start);
      if(count-start-n===1)n--;
      if(n<2)throw Error('GIF segment requires at least two frames');
      ranges.push([start,start+n]);start+=n;
    }
    return ranges;
  }
  async function createSplitMarquee(count,encodeRange,index){
    const parts=[];
    async function encode(from,to){
      const png=await encodeRange(from,to);
      if(png&&withinMarqueeBudget(png,index)){
        parts.push({png,frames:to-from,duration:(to-from)*MARQUEE_FRAME_MS});return;
      }
      if(to-from<4)throw Error('GIF segment exceeds '+gifLimitForSlot(index)+' bytes');
      const mid=from+Math.floor((to-from)/2);
      await encode(from,mid);await encode(mid,to);
    }
    for(const [from,to] of splitRanges(count))await encode(from,to);
    if(parts.length<2||parts.reduce((n,p)=>n+p.frames,0)!==count)throw Error('Incomplete GIF cycle');
    void bridge.labLog({event:'device-marquee-cycle-created',slot:index+1,frames:count,parts:parts.map(p=>({bytes:gifByteLength(p.png),frames:p.frames,duration:p.duration}))}).catch(()=>{});
    return JSON.stringify(parts);
  }
  function queueMarquee(create){
    const task=animationQueue.then(create);animationQueue=task.catch(()=>{});return task;
  }
  // One policy for all internally generated device titles. The caller owns
  // only geometry, drawing and the legacy encoding mode, not size or timing.
  async function renderDeviceMarquee({index,key,count,full,encodeRange,staticResult,allowSplit=true,onOversize}){
    let gif;
    try{
      gif=await full();
      if(gif&&withinMarqueeBudget(gif,index))return {index,png:gif,format:'gif'};
      if(allowSplit&&!cycleFault){
        const packed=await splitCache.get(key,()=>queueMarquee(()=>createSplitMarquee(count,encodeRange,index)));
        const parts=JSON.parse(packed);
        return {index,png:parts[0].png,format:'gif',cycle:{key,parts}};
      }
      if(!allowSplit&&gif)onOversize?.(gifByteLength(gif));
    }catch(error){
      void bridge.labLog({event:'device-marquee-fallback',slot:index+1,message:String(error.message||error)}).catch(()=>{});
    }
    // Device-only fallback: never disable the saved title or its PC preview.
    return staticResult();
  }
  function stopMarqueeCycles(){clearTimeout(cycleTimer);cycleTimer=null;cycleStates.clear();}
  // Preserve an unchanged segment on ordinary partial updates. A deadline
  // advances at most one part; never burst-send missed frames to catch up.
  function selectCycleImages(images,previous,token,now,enabled){
    const next=new Map();
    const selected=images.map(image=>{
      const cycle=image.cycle;if(!cycle)return image;
      const old=previous.get(image.index),same=old?.key===cycle.key&&old.token===token;
      let part=same?old.part:0,due=same?old.due:now+cycle.parts[0].duration;
      if(enabled&&same&&now>=due){
        part=(part+1)%cycle.parts.length;due=now+cycle.parts[part].duration;
      }
      if(enabled)next.set(image.index,{key:cycle.key,token,part,due});
      return {...image,png:cycle.parts[part].png};
    });
    return {images:selected,next};
  }
  function armMarqueeCycles(){
    clearTimeout(cycleTimer);cycleTimer=null;
    if(!online||inputPaused||cycleFault||!cycleStates.size||inspectorSession?.dirty)return;
    const token=pageEntry?.token,now=performance.now();
    const deadline=Math.min(...Array.from(cycleStates.values(),v=>v.due));
    cycleTimer=setTimeout(()=>{
      cycleTimer=null;
      if(!online||inputPaused||cycleFault||token!==pageEntry?.token||inspectorSession?.dirty)return;
      const at=performance.now();
      const slots=[...cycleStates].filter(([,v])=>v.token===token&&v.due<=at).map(([slot])=>slot);
      if(slots.length)requestSlots(slots);else armMarqueeCycles();
    },Math.max(1,Math.ceil(deadline-now)));
  }
  const animationCache=DeckCore.createBitmapCache({maxEntries:192,maxBytes:48*1024*1024});
  let animationQueue=Promise.resolve();
  const folderAnimationCache=DeckCore.createBitmapCache({maxEntries:48,maxBytes:16*1024*1024});
  const folderFullCache=DeckCore.createBitmapCache({maxEntries:48,maxBytes:16*1024*1024});
  async function renderFolderBack(descriptor,index=13,device=false){
    await document.fonts?.ready;
    const info=descriptor.folderBack,key=JSON.stringify(['folder-wide-v6',fontEpoch,info]);
    const canvas=document.createElement('canvas');canvas.width=392;canvas.height=196;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const path=folderPathText(info),layout=folderPathLayout(ctx,path,false);
    const staticResult=async()=>({index,png:await composeSlot(descriptor),format:'png'});
    if(!layout.overflow)return staticResult();
    ctx.font=folderFont(layout.size);
    const width=ctx.measureText(layout.lines[1]).width;
    const distance=width+54,count=Math.ceil(distance/48*10);
    const frame=offset=>{ctx.fillStyle='#08090c';ctx.fillRect(0,0,392,196);drawFolderBackPanel(ctx,info,offset,distance);return new Uint8Array(ctx.getImageData(0,0,392,196).data);};
    const encodeRange=(from,to)=>encodeMarqueeFrames(frame(0),frame(distance/count),count,distance,frame,{slot:14,type:'folder-back',wide:true},from,to);
    const full=async()=>{
      const gif=await folderFullCache.get(key,()=>queueMarquee(async()=>await encodeRange(0,count)||'oversize'));
      return gif==='oversize'?null:gif;
    };
    if(device)return renderDeviceMarquee({index,key:JSON.stringify(['device-folder-cycle-v1',key]),count,full,encodeRange,staticResult});
    // Preserve the PC/Touch preview contract: one legacy GIF or static PNG.
    const png=await folderAnimationCache.get(key,async()=>{
      try{
        const gif=await full();
        if(gif&&withinMarqueeBudget(gif,index))return gif;
        void bridge.labLog({event:'folder-wide-marquee-budget',slot:14,limit:gifLimitForSlot(index),bytes:gif?gifByteLength(gif):null}).catch(()=>{});
      }catch(error){void bridge.labLog({event:'folder-wide-marquee-fallback',slot:14,message:String(error.message||error)}).catch(()=>{});}
      return composeSlot(descriptor);
    });
    return {index,png,format:png.startsWith('R0lGOD')?'gif':'png'};
  }
  let diagnosticReplay=null;
  const diagnosticCaptures=new Map();
  function captureDiagnostic(item,index,result,started){
    const d=item?.marqueeDiagnostic;if(!d)return result;
    const key=index+':'+d.id+':'+d.cycle,prior=diagnosticCaptures.get(key);
    if(prior===result.png)return result;
    diagnosticCaptures.set(key,result.png);while(diagnosticCaptures.size>36)diagnosticCaptures.delete(diagnosticCaptures.keys().next().value);
    void bridge.marqueeDiagnostic({id:d.id,cycle:d.cycle,slot:index+1,format:result.format,data:result.png,ms:Math.round(performance.now()-started)}).catch(e=>text('마퀴 시험 저장 오류: '+String(e.message||e)));
    if(result.format==='gif')void(async()=>{let decoder;try{if(typeof ImageDecoder!=='function')throw Error('ImageDecoder unavailable');decoder=new ImageDecoder({type:'image/gif',data:Uint8Array.from(atob(result.png),c=>c.charCodeAt(0))});await decoder.tracks.ready;const frames=decoder.tracks.selectedTrack.frameCount;for(const n of new Set([0,frames-1])){const decoded=await decoder.decode({frameIndex:n});decoded.image.close();}await bridge.labLog({event:'marquee-test-pc-decode',id:d.id,slot:index+1,cycle:d.cycle,frames,ok:true});}catch(e){await bridge.labLog({event:'marquee-test-pc-decode',id:d.id,slot:index+1,cycle:d.cycle,ok:false,error:String(e.message||e)}).catch(()=>{});}finally{decoder?.close();}})();
    return result;
  }
  // Only the unmodified ordinary-key visual can use the original GIF bytes.
  // Keep all title, press, color, layout and live overlay rendering unchanged.
  const originalGifCache=new Map();
  async function originalDeviceGif(descriptor,index){
    const item=descriptor.visual;
    if(!Number.isInteger(index)||index<0||index>=13||!item||descriptor.wide||descriptor.pressed||
       ['wide-display','folder-back','folder','indicator','sd-plugin','press-empty'].includes(item.type)||
       String(item.type||'').startsWith('fusion')||item.icon?.kind!=='file'||
       (item.title&&item.titleStyle?.visible!==false)||item.keyBackground?.enabled===true||
       item.iconTitleLayout||item.titleReserve||(item.iconScale||1)!==1||
       item.iconPosition?.x||item.iconPosition?.y||(item.artworkLayout?.scale||1)!==1||item.artworkLayout?.offset||
       item.haValuesOnly||item.haRows?.length||item.haState||item.ghDisplay||
       item.sensorDisplay||item.sensorOverlay||item.indicatorNumber!==undefined||
       item.fusionOffline||item.marqueeDiagnostic)return null;
    const source=item.icon.value,cached=originalGifCache.get(index);
    if(typeof source!=='string')return null;
    if(cached&&cached.source===source)return cached.result;
    const match=/^data:image\/gif;base64,([A-Za-z0-9+/]+={0,2})$/i.exec(source||'');
    if(!match)return null;
    const png=match[1];
    if(png.length%4||gifByteLength(png)>gifLimitForSlot(index))return null;
    try{
      const head=atob(png.slice(0,20)),tail=atob(png.slice(-4));
      if(head.length<13||!/^GIF8[79]a$/.test(head.slice(0,6))||
         head.charCodeAt(6)!==196||head.charCodeAt(7)!==0||
         head.charCodeAt(8)!==196||head.charCodeAt(9)!==0||tail.at(-1)!==';')return null;
      const image=await imageLoaded(source);
      if(image?.naturalWidth!==196||image.naturalHeight!==196)return null;
      const result={index,png,format:'gif'};
      originalGifCache.set(index,{source,result});return result;
    }catch{return null;}
  }
  async function drawSlot(item,index,previewPressed=false,device=false){
    const started=item?.marqueeDiagnostic?performance.now():0;
    if(index===13&&item?.type==='folder-back'){
      const descriptor=keyDescriptor(item,index,previewPressed);
      if(descriptor.folderBack)return renderFolderBack(descriptor,index,device);
    }
    if(device){
      await document.fonts?.ready;
      const descriptor=keyDescriptor(item,index,previewPressed),plan=marqueePlan(descriptor);
      if(plan){
        // Cosmetic short press shrink would restart animation; alternate Down
        // artwork still changes the descriptor and is transmitted.
        descriptor.pressed=false;
        const staticResult=async()=>({index,png:await prepareDeckKeyImage({...item,titleStyle:{...item.titleStyle,marquee:false}},index,previewPressed).render(),format:'png'});
        if(marqueeBlocked.has(marqueeKey(descriptor)))return captureDiagnostic(item,index,await staticResult(),started);
        const replay=descriptor.visual.marqueeDiagnostic?.replay===true;
        const create=()=>animationCache.get(JSON.stringify(['gif-marquee-v3',descriptor]),()=>{
          const task=animationQueue.then(()=>composeMarquee(descriptor,plan,index));animationQueue=task.catch(()=>{});return task;
        });
        if(replay&&!diagnosticReplay)diagnosticReplay=create().catch(e=>{diagnosticReplay=null;throw e;});
        const result=await renderDeviceMarquee({
          index,key:JSON.stringify(['device-title-cycle-v1',descriptor]),count:plan.count,
          full:()=>replay?diagnosticReplay:create(),
          encodeRange:(from,to)=>composeMarquee(descriptor,plan,index,from,to),
          staticResult,allowSplit:!descriptor.visual.marqueeDiagnostic,
          onOversize:bytes=>blockMarquee(descriptor,index,bytes)
        });
        return captureDiagnostic(item,index,result,started);
      }
      const original=await originalDeviceGif(descriptor,index);
      if(original)return original;
    }
    const result={index,png:await prepareDeckKeyImage(item,index,previewPressed).render(),format:'png'};
    return device?captureDiagnostic(item,index,result,started):result;
  }
  async function composeMarquee(descriptor,plan,index,from=0,to=plan.count){
    const base=await composeSlot(descriptor,true),c=document.createElement('canvas');c.width=c.height=196;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    const frame=offset=>{ctx.drawImage(base,0,0);drawMarqueeText(ctx,plan,descriptor.visual.titleStyle,offset,descriptor.visual.titleReserve?window.iiTitleKeyLayout.bottom:6,6+(descriptor.visual.iconTitleLayout?.centerY===123?window.iiTitleKeyLayout.topInset:0));drawFinalOverlay(ctx,c,descriptor);return new Uint8Array(ctx.getImageData(0,0,196,196).data);};
    return encodeMarqueeFrames(new Uint8Array(base.getContext('2d').getImageData(0,0,196,196).data),frame(0),plan.count,plan.distance,frame,{slot:index+1,type:descriptor.visual.type,haState:descriptor.visual.haState,diagnosticMode:descriptor.visual.marqueeDiagnostic?.encoding},from,to);
  }
  async function encodeMarqueeFrames(base,sample,count,distance,frame,meta,from,to){
    const id=await bridge.marqueeStart(base,sample,to-from,meta);
    try{
      for(let i=from;i<to;){
        const frames=[];for(let j=0;j<8&&i<to;j++,i++)frames.push(frame(i*distance/count));
        if(await bridge.marqueeAppend(id,frames)===-1){await bridge.marqueeAbort(id);return null;}
      }
      return await bridge.marqueeFinish(id);
    }catch(e){await bridge.marqueeAbort(id).catch(()=>{});throw e;}
  }
  async function composeSlot(descriptor,baseOnly=false){
    const {visual:item,wide,pressed,panelArtwork,fallback,wideMode,time,knobs,folderBack}=descriptor;
    const width = wide ? 392 : 196;
    const height = 196;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const background=item?.keyBackground||item?.settings?.keyBackgrounds?.default;
    const baseColor=!wide&&background?.enabled===true&&/^#[0-9a-fA-F]{6}$/.test(background.color)?background.color:'#08090c';
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, width, height);
    if(folderBack){drawFolderBackPanel(ctx,folderBack);return canvas.toDataURL('image/png').split(',')[1];}
    if(item?.type==='wide-display'){
      // The custom knobs screen is rendered as PNG; the device-native mode must stay blank.
      if(item.wideNotice||!item.wideOverlay||!await drawNativeWide(ctx,item.wideOverlay))
      {
        drawWidePanel(ctx,width,height,wideMode,new Date(time),knobs);
        if(wideMode==='knobs'&&!item.wideNotice){
          for(const [i,knob] of (knobs||[]).slice(0,3).entries()){
            if(!knob.icon)continue;
            const icon=await imageLoaded(knob.icon);
            if(!icon||!icon.width||!icon.height)continue;
            const ratio=Math.min(30/icon.width,30/icon.height),w=icon.width*ratio,h=icon.height*ratio;
            ctx.drawImage(icon,65+i*131-w/2,162-h/2,w,h);
          }
        }
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }
    if (item) {
      let indicatorArtwork=false;
      const layout=item.iconTitleLayout,artworkHeight=layout?.height||height,artworkTop=layout?.top||0,factor=item.iconScale||1,position=item.iconPosition||{x:0,y:0},moved=!!(position.x||position.y),transformed=!item.haValuesOnly&&(!!artworkTop||moved||factor!==1);
      const sensorLayout=item.haValuesOnly?window.iiHASensorLayout(item.haRows?.length||0,item.title,item.titleStyle,true):null,iconBox=sensorLayout?.icon;
      if(transformed){ctx.save();ctx.beginPath();ctx.rect(0,moved?0:artworkTop,width,moved?height:artworkHeight);ctx.clip();ctx.translate(position.x+width/2,artworkTop+position.y+artworkHeight/2);ctx.scale(factor,factor);ctx.translate(-width/2,-artworkHeight/2);}
      if(item.haValuesOnly){
        // The selected temperature/humidity readings replace the action artwork.
      } else if (item.icon?.kind === 'file' && typeof item.icon.value === 'string') {
        const image = await imageLoaded(item.icon.value);
        if (image) {
          const sensorIcon=!!(item.haValuesOnly&&iconBox),artworkScale=item.artworkLayout?.scale||1;
          const limitWidth=sensorIcon?width*iconBox.width:width*artworkScale;
          const limitHeight=sensorIcon?height*iconBox.height:artworkHeight*artworkScale;
          const scale=Math.min(limitWidth/image.width,limitHeight/image.height);
          const w=image.width*scale,h=image.height*scale;
          const x=sensorIcon?width*iconBox.left+(limitWidth-w)/2:(width-w)/2;
          const y=sensorIcon?height*iconBox.top+(limitHeight-h)/2:(artworkHeight-h)/2+height*(item.artworkLayout?.offset||0);
          ctx.drawImage(image,x,y,w,h);indicatorArtwork=true;
        }
      } else if(item.sensorDisplay&&!item.icon?.glyph){
        // A sensor with no custom image uses only the selected background.
      } else if (item.type==='indicator'&&item.indicatorNumber!==undefined&&!item.icon?.glyph) {
        // Number is drawn independently of the optional background artwork.
      } else if (!item.icon?.glyph && panelArtwork) {
        const image = await imageLoaded(panelArtwork);
        const sensorIcon=!!(item.haValuesOnly&&iconBox);
        const side=sensorIcon?Math.min(width*iconBox.width,height*iconBox.height)*(152/196):Math.min(width,artworkHeight)*0.79;
        const x=sensorIcon?width*(iconBox.left+iconBox.width/2)-side/2:(width-side)/2;
        const y=sensorIcon?height*(iconBox.top+iconBox.height/2)-side/2:(artworkHeight-side)/2;
        if (image) {
          ctx.drawImage(image,x,y,side,side);
        } else {
          ctx.font=(sensorIcon?100*iconBox.height:154*artworkHeight/height)+'px "Segoe UI Symbol","Malgun Gothic",sans-serif';
          ctx.fillStyle='#f3f3f3';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.fillText(fallback,sensorIcon?width*(iconBox.left+iconBox.width/2):width/2,sensorIcon?height*(iconBox.top+iconBox.height/2)-7*iconBox.height:artworkHeight/2);
        }
      } else if ((item.type === 'previous' || item.type === 'next') && !item.icon?.glyph) {
        // The current placeholder font renders arrow symbols inconsistently
        // on some Windows fonts; draw the direction explicitly instead.
        const backward = item.type === 'previous';
        const centerX = width/2;
        const centerY = artworkHeight/2;
        const extent = Math.min(width,artworkHeight) * 0.30;
        const sign = backward ? -1 : 1;
        ctx.strokeStyle = '#f3f3f3';
        ctx.lineWidth = Math.max(10,artworkHeight*0.105);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(centerX-sign*extent,centerY);
        ctx.lineTo(centerX+sign*extent,centerY);
        ctx.moveTo(centerX,centerY-extent*0.72);
        ctx.lineTo(centerX+sign*extent,centerY);
        ctx.lineTo(centerX,centerY+extent*0.72);
        ctx.stroke();
      } else {
        const sensorIcon=!!(item.haValuesOnly&&iconBox);
        ctx.font=(sensorIcon?100*iconBox.height:154*artworkHeight/height)+'px "Segoe UI Symbol","Malgun Gothic",sans-serif';
        ctx.fillStyle='#f3f3f3';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText(item.icon?.glyph||fallback,sensorIcon?width*(iconBox.left+iconBox.width/2):width/2,sensorIcon?height*(iconBox.top+iconBox.height/2)-7*iconBox.height:artworkHeight/2,Math.min(172,width-12));
        indicatorArtwork=!!item.icon?.glyph;
      }
      if(transformed)ctx.restore();
      if(item.type==='indicator'&&item.indicatorNumber!==undefined)drawText(ctx,item.indicatorNumber,width,height,DeckCore.indicatorNumberDisplayStyle(item.indicatorNumberStyle,baseColor,indicatorArtwork));
      // Bottom to top: button color, custom artwork, live HA readings,
      // then the existing title. Keep the live layer in the cache signature.
      if(item.sensorDisplay&&item.sensorOverlay&&!wide){
        const image=await imageLoaded(item.sensorOverlay);
        if(image)ctx.drawImage(image,0,0,width,height);
      }
      if(item.haRows?.length&&!wide){
        const layout=sensorLayout||window.iiHASensorLayout(item.haRows.length,item.title,item.titleStyle);
        const valuesTransform=item.haValuesOnly&&(factor!==1||moved);
        if(valuesTransform){ctx.save();ctx.translate(width/2+position.x,height/2+position.y);ctx.scale(factor,factor);ctx.translate(-width/2,-height/2);}
        ctx.textAlign='center';ctx.textBaseline='middle';ctx.strokeStyle='#000';ctx.fillStyle='#ffffff';
        for(const [i,row] of item.haRows.entries()){
          const top=height*(layout.top+layout.step*i),step=height*layout.step;
          const valueSize=height*layout.valueSize;
          if(item.haValuesOnly){
            ctx.lineWidth=Math.min(3,valueSize/7);ctx.font='700 '+valueSize+'px "DeckForge Pretendard",sans-serif';
            ctx.strokeText(row.value,width/2,top+step*.5,width-12);ctx.fillText(row.value,width/2,top+step*.5,width-12);
          }else{
            const nameSize=height*layout.nameSize;
            ctx.lineWidth=Math.min(3,nameSize/7);ctx.font='500 '+nameSize+'px "DeckForge Pretendard",sans-serif';
            ctx.strokeText(row.name,width/2,top+step*.25,width-12);ctx.fillText(row.name,width/2,top+step*.25,width-12);
            ctx.lineWidth=Math.min(3,valueSize/7);ctx.font='700 '+valueSize+'px "DeckForge Pretendard",sans-serif';
            ctx.strokeText(row.value,width/2,top+step*.75,width-12);ctx.fillText(row.value,width/2,top+step*.75,width-12);
          }
        }
        if(valuesTransform)ctx.restore();
      }
      if(item.haState){ctx.fillStyle=item.haState==='on'?'#58bd75':item.haState==='off'?'#aaa':'#f0a050';ctx.beginPath();ctx.arc(width-12,12,5,0,Math.PI*2);ctx.fill();}
      if(item.ghDisplay&&!wide){const d=item.ghDisplay,bar=Number.isFinite(d.progress);ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 35px "DeckForge Pretendard",sans-serif';ctx.fillStyle=d.color;ctx.fillText(d.status,width/2,bar?height*.47:100,width-12);ctx.font='700 32px "DeckForge Pretendard",sans-serif';ctx.fillStyle='#fff';ctx.fillText(d.number,width/2,bar?height*.74:160,width-12);if(bar){const x=width*.07,y=height*.91,w=width*.86,h=height*.04;ctx.fillStyle='#454545';ctx.fillRect(x,y,w,h);ctx.fillStyle=d.color;ctx.fillRect(x,y,w*Math.min(1,Math.max(0,d.progress)),h);}}
      if(baseOnly)return canvas;
      drawText(ctx, item.title || '', width, height, item.titleStyle,item.titleReserve?window.iiTitleKeyLayout.bottom:6,6+(item.iconTitleLayout?.centerY===123?window.iiTitleKeyLayout.topInset:0));
      drawFinalOverlay(ctx,canvas,descriptor);
    }
    return canvas.toDataURL('image/png').split(',')[1];
  }
  function drawFinalOverlay(ctx,canvas,descriptor){
    const {visual:item,wide,pressed}=descriptor,width=canvas.width,height=canvas.height;
    const background=item?.keyBackground;
    const baseColor=!wide&&background?.enabled===true&&/^#[0-9a-fA-F]{6}$/.test(background.color)?background.color:'#08090c';
    // Offline indicator overlay.
      if(item.fusionOffline){
        const r=Math.max(11,Math.round(Math.min(width,height)*0.095));
        const x=width-r-8,y=r+8;
        ctx.fillStyle='#15171c';ctx.beginPath();ctx.arc(x,y,r+4,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#e5484d';ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
        ctx.strokeStyle='#fff';ctx.lineWidth=Math.max(3,r*.2);ctx.lineCap='round';
        ctx.beginPath();ctx.moveTo(x-r*.45,y-r*.45);ctx.lineTo(x+r*.45,y+r*.45);
        ctx.moveTo(x+r*.45,y-r*.45);ctx.lineTo(x-r*.45,y+r*.45);ctx.stroke();
      }
      if(pressed){
        const snapshot=document.createElement('canvas');
        snapshot.width=width;snapshot.height=height;
        snapshot.getContext('2d').drawImage(canvas,0,0);
        ctx.fillStyle=baseColor;ctx.fillRect(0,0,width,height);
        const inset=Math.round(Math.min(width,height)*0.05);
        ctx.drawImage(snapshot,inset,inset,width-inset*2,height-inset*2);
      }
  }

  // Same compositor feeds the inspector preview and the D200X transfer.
  const widePreviews=new WeakMap();
  window.iiClearWidePreview=host=>{widePreviews.delete(host);host.querySelector(':scope > .ii-wide-preview')?.remove();};
  window.iiPaintWidePreview=(host,item,index)=>{
    const prepared=prepareDeckKeyImage(item,index);
    let record=widePreviews.get(host);
    if(!record){
      const image=document.createElement('img');image.className='ii-wide-preview';image.alt=item.title||'';
      host.replaceChildren(image);record={image,signature:null,revision:0};widePreviews.set(host,record);
    }
    record.image.alt=item.title||'';
    if(record.signature===prepared.signature)return;
    record.signature=prepared.signature;const revision=++record.revision;
    const output=item.type==='folder-back'?drawSlot(item,index,false,false):prepared.render().then(png=>({png,format:'png'}));
    void output.then(({png,format})=>{
      if(widePreviews.get(host)===record&&record.revision===revision&&host.isConnected)record.image.src='data:image/'+format+';base64,'+png;
    }).catch(error=>{if(widePreviews.get(host)===record&&record.revision===revision){record.signature=null;console.warn('Wide preview failed',error);}});
  };
  setInterval(()=>{const mode=window.D200XWideModeName?.();if(mode==='clock')window.renderGridWideClock?.();},1000);
  window.prepareDeckKeyImage=prepareDeckKeyImage;
  window.renderDeckKeyImage = async (item,index=0,previewPressed=false) => (await drawSlot(item,index,previewPressed)).png;
  if(bridge.labSelfTest){window.iiTestKeyUpCycle={splitRanges,selectCycleImages,renderDeviceMarquee};window.iiTestDeviceImage=(item,index=0)=>drawSlot(item,index,false,true);window.iiTestMarqueeBudget=window.iiTestMultiMarqueeBudget=withinMarqueeBudget;window.iiTestMarqueeBlock=window.iiTestMultiMarqueeBlock=(item,index,bytes)=>blockMarquee(keyDescriptor(item,index,false),index,bytes);window.iiTestFolderNotice=()=>folderNotice?{...folderNotice}:null;window.iiTestFolderBackInfo=folderBackInfo;window.iiTestFolderPathFit=value=>folderPathLayout(document.createElement('canvas').getContext('2d'),value);window.iiTestFolderPathWrap=value=>folderPathLayout(document.createElement('canvas').getContext('2d'),value,false);window.iiTestFolderBackRender=(info,device=false)=>renderFolderBack({...keyDescriptor({type:'folder-back',title:'뒤로'},13),folderBack:info},13,device);}
  document.fonts?.addEventListener?.('loadingdone',()=>{fontEpoch++;renderGrid();window.refreshSelectedVisual?.();schedule(0);});
  renderGrid();
  window.refreshSelectedVisual?.();
  // The initial inspector was constructed before this deferred compositor existed.
  // Repaint its two state cards now, without requiring selection or checkbox changes.
  const initialItem=state.selected===null?null:DeckCore.visibleActions(state)[state.selected];
  if(initialItem)void refreshStateTitleCards(initialItem);

  // Keep normal bitmaps/mode cached. Apply the alert only to the outgoing
  // page, including native clock/stats and legacy populated folder slots.
  const warningPageStamp=()=>JSON.stringify([state.profileId,state.page,state.folderPath||[],DeckCore.activeFolder(state)?.pageIndex||0,window.D200XWideOverlayStamp?.()||0,window.D200XPageStructureEpoch?.()||0]);
  function sendImages(images,mode,liveOnly=false){
    // Keep sequence metadata in the renderer, not in IPC or USB payloads.
    images=images.map(({index,png,format})=>({index,png,...(format?{format}:{})}));
    if(window.D200XUnsavedWarning?.()){
      const canvas=document.createElement('canvas');canvas.width=392;canvas.height=196;
      drawWidePanel(canvas.getContext('2d'),392,196,'unsaved');
      const overlay=images.slice();
      overlay[13]={index:13,png:canvas.toDataURL('image/png').split(',')[1]};
      return bridge.syncPage(overlay,'blank',false,window.D200XPageEntryToken?.());
    }else if(folderNotice&&folderNotice.token===pageEntry?.token){
      const canvas=document.createElement('canvas');canvas.width=392;canvas.height=196;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#301c18';ctx.fillRect(0,0,392,196);ctx.strokeStyle='#dc9944';ctx.lineWidth=4;ctx.strokeRect(4,4,384,188);
      ctx.fillStyle='#ffbd59';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 34px "DeckForge Pretendard",sans-serif';ctx.fillText('폴더 열기 실패',196,52);
      ctx.font='700 22px "DeckForge Pretendard",sans-serif';ctx.fillText(folderNotice.detail,196,101,356);
      ctx.fillStyle='#ffffff';ctx.font='400 18px "DeckForge Pretendard",sans-serif';ctx.fillText('4초 후 복원 · 눌러서 닫기',196,154,356);
      const overlay=images.slice();overlay[13]={index:13,png:canvas.toDataURL('image/png').split(',')[1]};
      return bridge.syncPage(overlay,'blank',false,window.D200XPageEntryToken?.());
    }else return bridge.syncPage(images,mode,liveOnly===true,window.D200XPageEntryToken?.());
  }
  async function cacheAndSendImages(images,mode,stamp,liveOnly=false){
    const token=pageEntry?.token;
    const masked=mode!=='blank'||window.D200XUnsavedWarning?.()||folderNotice?.token===token;
    const previous=new Map(cycleStates);if(masked)previous.delete(13);
    const selected=selectCycleImages(images,previous,token,performance.now(),online&&!inputPaused&&!cycleFault);
    if(masked)selected.next.delete(13);
    const accepted=await sendImages(selected.images,mode,liveOnly);
    if(accepted!==true)throw Error('D200X 화면 전송 요청 미수락');
    if(token!==pageEntry?.token||!online)return;
    lastSentImages=selected.images;lastSentWideMode=mode;lastSentPageStamp=stamp;lastSentPageToken=token;
    if(!cycleFault&&!inputPaused)cycleStates=selected.next;else stopMarqueeCycles();
    armMarqueeCycles();
  }
  async function flushWarning(){
    if(!warningPending||warningSending||rendering||!online)return;
    if(!window.D200XUnsavedWarning?.()){warningPending=false;schedule(0);return;}
    // Never render or send unsaved ordinary-key settings. Reuse the last
    // committed same-page image set; on a first connection without a cache,
    // show only the warning with neutral empty keys, then restore after save.
    if(!pageEntry?.token)observePageEntry();
    const token=pageEntry?.token;
    if(!token)return;
    let images=lastSentPageToken===token&&lastSentImages?.length===14?lastSentImages:null;
    if(!images){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=196;const ctx=canvas.getContext('2d');ctx.fillStyle='#111823';ctx.fillRect(0,0,196,196);
      const png=canvas.toDataURL('image/png').split(',')[1];images=Array.from({length:14},(_,index)=>({index,png}));
    }
    warningPending=false;warningSending=true;
    try{if(pageEntry?.externalTask)await pageEntry.externalTask;if(online&&token===pageEntry?.token&&window.D200XUnsavedWarning?.())await sendImages(images,lastSentWideMode);}
    catch(error){text('D200X 경고 전송 오류: '+String(error.message||error));}
    finally{warningSending=false;if(warningPending)void flushWarning();else if(!window.D200XUnsavedWarning?.())schedule(0);}
  }
  window.scheduleD200XWarningSync=()=>{if(window.D200XUnsavedWarning?.())clearFolderNotice(false);warningPending=true;void flushWarning();};
  async function synchronize(nativeOnly=false) {
    if(rendering||warningSending||!online||inspectorSession?.dirty)return;
    rendering=true;
    const serial=renderSerial;
    let failed=false;
    try{
      const entry=pageEntry;if(entry?.externalTask)await entry.externalTask;
      if(entry!==pageEntry||serial!==renderSerial){fullPending=true;return;}
      const stamp=warningPageStamp(),mode=window.getD200XWideMode?.()||'blank';
      const changed=new Map(dirtyNativeSlots);
      const partial=nativeOnly&&changed.size>0&&lastSentImages?.length===14&&lastSentPageStamp===stamp&&
        (lastSentWideMode===mode||changed.has(13));
      const indices=partial?[...changed.keys()]:Array.from({length:14},(_,i)=>i);
      const images=partial?lastSentImages.slice():new Array(14);
      // Capture visual state before awaiting any decode. The editor and USB
      // compositor consume the same resolved visual state.
      const page=DeckCore.visibleActions(state).slice(0,14);
      const jobs=indices.map(index=>{
        const raw=page[index];
        const item=raw|| (state.folderPath?.length&&index===13?{type:'folder-back',title:'뒤로',icon:{kind:'glyph',glyph:'↩'},titleStyle:DeckCore.TITLE}:null);
        const visual=window.getD200XDisplayItem
          ?window.getD200XDisplayItem(item,index)
          :item?.type==='indicator'?{...item,icon:{kind:'glyph',glyph:String(state.page+1)}}:DeckCore.displaySwitchAction(item);
        return {index,visual};
      });
      const results=await Promise.allSettled(jobs.map(async({visual,index})=>{
        images[index]=await drawSlot(visual,index,false,true);
      }));
      // A newer full page request supersedes all older page bitmaps.
      if(inspectorSession?.dirty||serial!==renderSerial||stamp!==warningPageStamp()||mode!==(window.getD200XWideMode?.()||'blank')){
        fullPending=true;return;
      }
      if([...dirtyNativeSlots].some(([i,rev])=>changed.get(i)!==rev)){fullPending=fullPending||!partial;return;}
      const rejected=results.find(result=>result.status==='rejected');
      if(rejected)throw rejected.reason;
      // Single flight means an older frame can never overwrite an already
      // submitted newer frame. A change during rendering remains dirty.
      // Only a same-page partial render of one ordinary slot is eligible.
      // Main/transport still require a complete snapshot and explicit opt-in.
      await cacheAndSendImages(images,mode,stamp,partial&&indices.length===1&&indices[0]<13&&mode==='blank');
      for(const [index,revision] of changed)
        if(dirtyNativeSlots.get(index)===revision)dirtyNativeSlots.delete(index);
      renderRetryCount=0;
    }catch(error){
      failed=true;fullPending=true;renderRetryCount++;
      text('D200X 아이콘 생성 오류: '+String(error?.message||error));
    }finally{
      rendering=false;if(warningPending)void flushWarning();
      // Bounded retries preserve pending state, without spinning forever on a
      // corrupt asset or a persistent renderer/transport failure.
      if((fullPending||dirtyNativeSlots.size)&&(!failed||renderRetryCount<=3))
        ensureRenderTimer(failed?Math.min(1000,125*2**renderRetryCount):0);
    }
  }
  // A scope transition owns one bounded initial collection window.
  function observePageEntry(){
    const external=window.IIExternalAssignments,entries=external?.descriptors(sdkCommittedSource())||[];
    const scope=pageStamp()+(entries.length?':external:'+JSON.stringify([external.revision(),entries]):'');
    if(pageEntry?.scope===scope)return false;
    stopMarqueeCycles();cycleFault=false;
    clearFolderNotice(false);
    const initial=window.D200XInitialNativeImagesReady?.()||{count:0,ready:true};
    pageEntry={scope,token:pageSession+'-'+(++pageGeneration),deadline:Date.now()+PAGE_ENTRY_MAX_MS,collecting:initial.count>0&&!initial.ready};
    // Every observed scope change invalidates the previous physical gesture, even
    // when persist()->schedule() observes it before render(). Keep the device's
    // physicalDownTokens guard intact until the actual release arrives.
    window.iconLabCancelPhysical?.();
    window.deckBridge?.popTestInvalidate?.();
    if(entries.length||externalUsed){externalUsed=true;pageEntry.externalTask=external.enter(pageEntry.token,entries);}
    dirtyNativeSlots.clear();++renderSerial;fullPending=true;renderRetryCount=0;
    pressedKeys.clear();for(const timer of releaseTimers.values())clearTimeout(timer);releaseTimers.clear();
    return true;
  }
  function entryDelay(delay){
    if(!pageEntry?.collecting)return delay;
    if(window.D200XInitialNativeImagesReady?.()?.ready)return 0;
    return Math.max(0,pageEntry.deadline-Date.now());
  }
  window.D200XPageEntryToken=()=>pageEntry?.token;
  window.D200XPageEntryPending=()=>displayedPageToken!==pageEntry?.token;
  window.D200XObservePageEntry=()=>{if(observePageEntry())ensureRenderTimer(250,true);};
  function runScheduledRender(){
    timeout=null;
    if(rendering||warningSending||!online||inspectorSession?.dirty)return; // retain pending work until save/cancel or reconnect
    observePageEntry();
    const wait=entryDelay(0);
    if(wait>0){ensureRenderTimer(wait);return;}
    if(pageEntry)pageEntry.collecting=false;
    const nativeOnly=!fullPending;
    if(nativeOnly&&!dirtyNativeSlots.size)return;
    fullPending=false;
    void synchronize(nativeOnly);
  }
  function ensureRenderTimer(delay=0,replace=false){
    if(rendering)return;
    if(timeout!==null){
      if(!replace)return;
      clearTimeout(timeout);
    }
    timeout=setTimeout(runScheduledRender,entryDelay(delay));
  }
  function schedule(delay=250){
    observePageEntry();++renderSerial;fullPending=true;renderRetryCount=0;
    ensureRenderTimer(delay,true);
  }
  function requestSlots(slots){
    observePageEntry();
    for(const index of slots)dirtyNativeSlots.set(index,++slotRevision);
    renderRetryCount=0;
    ensureRenderTimer(0,true);
  }
  window.scheduleDeckSync=schedule;
  window.scheduleNativeDeckSync=slots=>{
    if(!Array.isArray(slots)||!slots.length||slots.some(i=>!Number.isInteger(i)||i<0||i>=13)){schedule(0);return;}
    requestSlots(slots);
  };
  // Wide-mode changes share the same single-flight scheduler. The old full
  // page remains the safe fallback if page identity has changed.
  window.scheduleD200XWideSync=()=>requestSlots([13]);
  window.renderGridWideClock?.();
  bridge.ready();
  schedule();
  // CSS preview and the firmware GIF loop require no recurring image transfer.
  // Refresh the date/time image without polling or overwriting unrelated keys.
  setInterval(()=>{
    if(window.getD200XWideMode?.()==='blank'&&window.D200XWideModeName?.()==='datetime'){
      window.renderGridWideClock?.();window.scheduleD200XWideSync();
    }
  },60_000);
})();
