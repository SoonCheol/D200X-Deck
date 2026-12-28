'use strict';
// Pure, UI/HID-independent action model. No action execution in this module.
// DeckForge built-in action defaults preserve the established editor behavior;
// audio-play values were observed on an existing key, not proven install defaults.
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.DeckCore=factory();
})(globalThis,function(){
  // Native SDK settings are declarative data, never plugin-provided HTML or JS.
  const nativeObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const nativeKey=k=>typeof k==='string'&&/^[A-Za-z0-9_-]{1,48}$/.test(k)&&!['__proto__','prototype','constructor'].includes(k);
  const nativeLabel=v=>typeof v==='string'&&v.trim().length>0&&v.length<=100&&!/[\x00-\x1f\x7f]/.test(v);
  const nativeText=v=>typeof v==='string'&&v.length<=256&&!/[\x00-\x1f\x7f]/.test(v);
  function normalizeGitHubMonitorTargets(entries){
    if(!Array.isArray(entries)||entries.length<1||entries.length>10)
      throw Error('저장소는 1~'+10+'개 등록하세요.');
    const segment=s=>/^[A-Za-z0-9_.~-]{1,128}$/.test(s)&&s!=='.'&&s!=='..';
    const read=(value,max,field)=>{
      if(typeof value!=='string'||value.length>max||/[\x00-\x1f\x7f]/.test(value))throw Error(field+' 확인');
      return value.trim();
    };
    const keys=new Set();
    return entries.map(entry=>{
      if(!entry||typeof entry!=='object'||Array.isArray(entry))throw Error('저장소 설정 확인');
      const repository=read(entry.repository,256,'저장소');
      const parts=repository.split('/');
      if(parts.length!==2||!parts.every(segment))throw Error('저장소 이름 확인');
      const workflow=read(entry.workflow,128,'빌드 종류');
      if(!segment(workflow))throw Error('빌드 종류 확인');
      const branch=read(entry.branch??'',256,'브랜치');
      const label=read(entry.label??'',100,'표시 이름')||parts[1].slice(0,100);
      const identity=JSON.stringify([repository.toLowerCase(),workflow,branch]);
      if(keys.has(identity))throw Error('같은 저장소·빌드 종류·브랜치가 중복되었습니다.');
      keys.add(identity);
      return {repository,workflow,branch,label};
    });
  }
  function nativeSettingValue(field,value){
    if(field.type==='boolean')return typeof value==='boolean';
    if(field.type==='color')return typeof value==='string'&&/^#[0-9a-fA-F]{6}$/.test(value);
    if(field.type==='text')return nativeText(value)&&value.length<=field.maxLength;
    if(field.type==='integer')return Number.isSafeInteger(value)&&value>=field.min&&value<=field.max;
    if(field.type==='select')return field.options.some(o=>o.value===value);
    if(field.type==='recordList')return Array.isArray(value)&&value.length<=field.maxItems&&Array.isArray(field.columns)&&
      value.every(row=>nativeObject(row)&&Object.keys(row).length===field.columns.length&&
        field.columns.every(column=>Object.hasOwn(row,column.key)&&nativeText(row[column.key])&&row[column.key].length<=column.maxLength));
    if(field.type==='dynamicSelect')return nativeText(value);
    if(field.type==='dynamicMultiSelect')return Array.isArray(value)&&value.length<=field.maxItems&&
      value.every(v=>nativeText(v)&&v.length>0)&&new Set(value).size===value.length;
    return false;
  }
  function validateNativeSettingsSchema(schema){
    if(schema===undefined)return;
    const check=(ok)=>{if(!ok)throw Error('DeckForge SDK: invalid settings schema');};
    check(Array.isArray(schema)&&schema.length<=16);
    const seen=new Set();
    for(const field of schema){
      check(nativeObject(field)&&nativeKey(field.key)&&!seen.has(field.key)&&nativeLabel(field.label));
      seen.add(field.key);
      const common=['key','label','type','default'];
      let extra=[];
      if(field.type==='text'){
        extra=['maxLength'];check(Number.isInteger(field.maxLength)&&field.maxLength>=1&&field.maxLength<=256);
      }else if(field.type==='integer'){
        extra=['min','max'];check(Number.isSafeInteger(field.min)&&Number.isSafeInteger(field.max)&&
          field.min>=-1000000000&&field.max<=1000000000&&field.min<=field.max);
      }else if(field.type==='select'){
        extra=['options'];check(Array.isArray(field.options)&&field.options.length>=1&&field.options.length<=32);
        const values=new Set();
        for(const option of field.options){
          check(nativeObject(option)&&Object.keys(option).length===2&&nativeLabel(option.label)&&
            nativeText(option.value)&&!values.has(option.value));values.add(option.value);
        }
      }else if(field.type==='recordList'){
        extra=['columns','maxItems'];
        check(Number.isInteger(field.maxItems)&&field.maxItems>=1&&field.maxItems<=10&&
          Array.isArray(field.columns)&&field.columns.length>=1&&field.columns.length<=4);
        const columns=new Set();
        for(const column of field.columns){
          check(nativeObject(column)&&Object.keys(column).length===4&&
            ['key','label','maxLength','default'].every(k=>Object.hasOwn(column,k))&&
            nativeKey(column.key)&&!columns.has(column.key)&&nativeLabel(column.label)&&
            Number.isInteger(column.maxLength)&&column.maxLength>=1&&column.maxLength<=256&&
            nativeText(column.default)&&column.default.length<=column.maxLength);
          columns.add(column.key);
        }
      }else if(field.type==='dynamicSelect'||field.type==='dynamicMultiSelect'){
        extra=['source'];check(nativeKey(field.source));
        if(field.type==='dynamicMultiSelect'){extra.push('maxItems');check(Number.isInteger(field.maxItems)&&field.maxItems>=1&&field.maxItems<=8);}
      }else check(field.type==='boolean'||field.type==='color');
      const keys=[...common,...extra];
      check(Object.keys(field).length===keys.length&&keys.every(k=>Object.hasOwn(field,k))&&nativeSettingValue(field,field.default));
    }
  }
  // Presentation is separate from the stored value contract. No executable UI.
  function validateNativeSettingsUI(schema,ui){
    if(ui===undefined)return;
    const check=ok=>{if(!ok)throw Error('DeckForge SDK: invalid settings UI');};
    check(Array.isArray(schema)&&Array.isArray(ui)&&ui.length<=schema.length);
    const fields=new Map(schema.map(f=>[f.key,f])),seen=new Set();
    for(const entry of ui){
      check(nativeObject(entry)&&Object.keys(entry).every(k=>['key','group','control','visibleWhen'].includes(k))&&fields.has(entry.key)&&!seen.has(entry.key));
      seen.add(entry.key);
      const field=fields.get(entry.key);
      check(entry.group===undefined||nativeLabel(entry.group));
      check(entry.control===undefined||(entry.control==='slider'&&field.type==='integer'&&field.max-field.min<=10000&&field.max>field.min));
      if(entry.visibleWhen!==undefined){
        const rule=entry.visibleWhen;
        check(nativeObject(rule)&&Object.keys(rule).length===2&&Object.hasOwn(rule,'key')&&Object.hasOwn(rule,'equals')&&rule.key!==entry.key);
        const source=fields.get(rule.key);
        check(source&&['boolean','select'].includes(source.type)&&nativeSettingValue(source,rule.equals));
      }
    }
    for(const entry of ui)if(entry.visibleWhen)check(!ui.some(e=>e.key===entry.visibleWhen.key&&e.visibleWhen!==undefined));
  }
  function nativeSettingVisible(entry,values){
    return !entry?.visibleWhen||values[entry.visibleWhen.key]===entry.visibleWhen.equals;
  }
  // Opt-in title policy: stored manual title (even empty) > selected label > live > default.
  function validateNativeTitlePolicy(schema,policy){
    if(policy===undefined)return;
    const check=ok=>{if(!ok)throw Error('DeckForge SDK: invalid title policy');};
    check(nativeObject(policy)&&Object.keys(policy).every(k=>['selectionLabel','defaultTitle'].includes(k))&&Object.keys(policy).length>0);
    check(policy.defaultTitle===undefined||nativeText(policy.defaultTitle));
    check(policy.selectionLabel===undefined||(nativeKey(policy.selectionLabel)&&schema?.some(f=>f.key===policy.selectionLabel&&f.type==='dynamicSelect')));
  }
  function nativeTitle(item,policy,live){
    const settings=item?.settings||{},stored=item?.title;
    if(settings.nativeTitleExplicit===true||(typeof stored==='string'&&stored!==''))return typeof stored==='string'?stored.slice(0,256):'';
    const selection=settings.nativeTitleSelection,key=policy?.selectionLabel;
    if(key&&selection?.key===key&&selection.value===settings.pluginSettings?.[key]&&nativeLabel(selection.label))return selection.label;
    if(typeof live==='string')return live.slice(0,256);
    return policy?.defaultTitle??'';
  }
  function nativeTitleSelection(policy,values,label,previous){
    const key=policy?.selectionLabel,value=key?values?.[key]:undefined;
    if(!key||!nativeText(value)||!value)return null;
    if(nativeLabel(label))return {key,value,label};
    return previous?.key===key&&previous.value===value&&nativeLabel(previous.label)?{key,value,label:previous.label}:null;
  }
  // Non-destructive adapter for old auto-title snapshots. Render uses the copy;
  // a user-accepted edit may commit it. Explicit blank/independent state titles survive.
  function nativeAdoptLegacyTitle(item,policy,legacyLabel){
    const old=item?.settings;
    if(!old||!policy?.selectionLabel||!nativeLabel(legacyLabel)||old.nativeTitleLegacyMigrated===true)return item;
    const settings={...old,nativeTitleLegacyMigrated:true};
    let title=item.title;
    if(settings.nativeTitleExplicit!==true&&title===legacyLabel){title='';settings.nativeTitleExplicit=false;}
    else if(settings.nativeTitleExplicit===undefined)settings.nativeTitleExplicit=true;
    if(settings.stateTitles){
      const flags={...settings.nativeTitleAutoStates};
      for(const key of ['first','second'])if(settings.stateTitles[key]&&!Object.hasOwn(flags,key))
        flags[key]=settings.stateTitles[key].title===legacyLabel;
      settings.nativeTitleAutoStates=flags;
    }
    if(!settings.nativeTitleSelection){
      const selection=nativeTitleSelection(policy,settings.pluginSettings,legacyLabel);
      if(selection)settings.nativeTitleSelection=selection;
    }
    return {...item,title,settings};
  }
  // Only inert, validated display data leaves the plugin service for the editor.
  function nativeDynamicOptions(field,snapshot){
    const list=snapshot?.[field.source],out=[],seen=new Set();
    if(!Array.isArray(list))return out;
    for(const row of list.slice(0,2048)){
      if(!nativeObject(row)||!nativeText(row.value)||!row.value||!nativeLabel(row.label)||seen.has(row.value)||
        (row.group!==undefined&&!nativeLabel(row.group)))continue;
      seen.add(row.value);out.push({value:row.value,label:row.label,...(row.group?{group:row.group}:{})});
    }
    return out;
  }
  // The order of a dynamic multi-selection is its display/rotation order.
  function moveNativeSelection(values,index,delta){
    if(!Array.isArray(values)||!Number.isInteger(index)||![-1,1].includes(delta)||
      index<0||index>=values.length||index+delta<0||index+delta>=values.length)return values;
    const next=values.slice();
    [next[index],next[index+delta]]=[next[index+delta],next[index]];
    return next;
  }
  function isLegacyHaControl(item){
    return item?.type==='sd-plugin'&&item.settings?.pluginUUID==='de.perdoctus.streamdeck.homeassistant'&&item.settings.actionUUID==='de.perdoctus.streamdeck.homeassistant.dual-state-entity';
  }
  function applyLegacyHaTitle(item,entity,label){
    if(!isLegacyHaControl(item)||item.settings.pluginSettings?.display?.entityId!==entity||typeof label!=='string'||!label.trim())return false;
    const name=label.trim().slice(0,256),previous=item.settings.haAutoTitle;
    let changed=false;
    const automatic=value=>!value||value===previous;
    if(item.settings.haManualTitle!==true&&automatic(item.title)&&item.title!==name){item.title=name;changed=true;}
    for(const key of ['first','second']){
      const entry=item.settings.stateTitles?.[key];
      if(entry&&item.settings.haManualTitles?.[key]!==true&&automatic(entry.title)&&entry.title!==name){entry.title=name;changed=true;}
    }
    if(item.settings.haAutoTitle!==name){item.settings.haAutoTitle=name;changed=true;}
    return changed;
  }
  function isNativeHaSensor(item){
    return item?.type==='sd-plugin'&&item.settings?.actionUUID==='com.deckforge.native.home-assistant.sensor';
  }
  // Native single-card foreground is declared by the installed manifest.
  // HA's historical action ID is a compatibility fallback for old manifests/profiles.
  function sdkAvailability(item,plugins){
    if(item?.type!=='sd-plugin'||!Array.isArray(plugins))return null;
    const plugin=plugins.find(p=>p.uuid===item.settings?.pluginUUID);
    if(!plugin)return 'missing';
    if(plugin.available===false)return 'dependency';
    return plugin.actions?.some(a=>a.uuid===item.settings?.actionUUID)?'available':'action-missing';
  }
  function isNativeForeground(item,plugins){
    if(item?.type!=='sd-plugin')return false;
    const plugin=Array.isArray(plugins)?plugins.find(p=>p.runtime==='deckforge-sdk'&&p.uuid===item.settings?.pluginUUID):null;
    const action=plugin?.actions?.find(a=>a.uuid===item.settings?.actionUUID);
    return action?.visualPolicy==='foreground'&&action.states===1||isNativeHaSensor(item);
  }
  function nativeEffectiveSettings(schema,stored){
    validateNativeSettingsSchema(schema);
    if(!nativeObject(stored))throw Error('DeckForge SDK: invalid stored settings');
    const next={...stored};
    for(const field of schema||[]){
      if(!Object.hasOwn(stored,field.key))next[field.key]=field.default;
      else if(!nativeSettingValue(field,stored[field.key]))throw Error('DeckForge SDK: invalid setting '+field.key);
    }
    if(new TextEncoder().encode(JSON.stringify(next)).length>8192)throw Error('DeckForge SDK: settings size limit');
    return next;
  }
  // Runtime artwork belongs only to the current native action identity.
  function nativeVisualOwner(instance){
    return typeof instance?.pluginUUID==='string'&&instance.pluginUUID.startsWith('com.deckforge.native.')&&
      typeof instance.actionUUID==='string'?JSON.stringify([instance.pluginUUID,instance.actionUUID]):null;
  }
  function nativeVisualDelta(previous,instance,message){
    const owner=nativeVisualOwner(instance);
    if(!owner)return null;
    const old=previous?.nativeOwner===owner?previous:{nativeOwner:owner};
    const payload=message?.payload;
    let key,value;
    if(message?.kind==='setTitle'&&typeof payload?.title==='string'){key='title';value=payload.title.slice(0,256);}
    else if(message?.kind==='setState'&&[0,1].includes(payload?.state)){key='state';value=payload.state;}
    else if(message?.kind==='setImage'&&typeof payload?.image==='string'&&payload.image.length<1024*1024&&/^data:image\/(png|svg\+xml);base64,/.test(payload.image)){key='image';value=payload.image;}
    else return null;
    return Object.hasOwn(old,key)&&old[key]===value?null:{...old,[key]:value};
  }
  function pruneNativeVisuals(cache,instances){
    const active=new Map(instances.map(i=>[i.context,nativeVisualOwner(i)]));
    let removed=0;
    for(const [context,visual] of cache)if(visual?.nativeOwner&&active.get(context)!==visual.nativeOwner){cache.delete(context);removed++;}
    return removed;
  }
  // Native animation updates do not invalidate an ongoing full-page render.
  // A regular navigation/edit can still invalidate it via renderSerial.
  function createNativeRenderGate(request){
    let dirty=false,running=0;
    const pump=()=>{if(dirty&&!running)request();};
    return {
      mark(){dirty=true;pump();},
      begin(){dirty=false;running++;},
      end(){if(running>0)running--;pump();},
      pending(){return dirty;},
      busy(){return running>0;}
    };
  }
  const ACTION_IDS=[
    'audio-play','audio-stop','timer','brightness','sleep','virtual',
    'multi','multi-switch','random','logic','website','hotkey-switch',
    'hotkey','open','open-app','close','text','media','folder',
    'profile','previous','next','goto','indicator'
  ];
  // New D200X actions stay separate from the original 24.
  const D200X_ACTION_IDS=['system-volume','system-mute','system-scroll','edit-history','window-switch','desktop-switch','device-brightness','system-zoom',
    'screenshot','clipboard-edit','window-state','window-monitor','explorer-open',
    'brush-size','timeline-step','timeline-zoom','file-open','folder-shortcut','terminal','terminal-admin','gesture-test','pop-menu'];
  const PLUGIN_ACTION_IDS=['ha-toggle','ha-temp-humidity','sd-plugin'];
  const POP_SLOT_TYPES=Object.freeze(["hotkey","file-open","folder-shortcut","open-app","open","close","website","text","media","audio-play","audio-stop","timer","brightness","system-volume","system-mute","system-scroll","edit-history","window-switch","desktop-switch","system-zoom","device-brightness","screenshot","clipboard-edit","window-state","window-monitor","explorer-open","brush-size","timeline-step","timeline-zoom","terminal","terminal-admin","fusion-command"]);
  const DEFAULTS={
    'audio-play':{file:'',mode:'play-stop',fade:'none',fadeDuration:2,volume:50,output:'default'},
    'audio-stop':{},timer:{seconds:30,sound:'connect',soundFile:'',soundVolume:100},
    brightness:{mode:'up'},sleep:{},virtual:{},
    multi:{},'multi-switch':{activeState:0},random:{},logic:{},
    'gesture-test':{single:'hotkey',double:'open-app',hold:'folder-shortcut',logEnabled:true},
    'press-empty':{},'pop-menu':{popKnob:0,popSlots:Array(8).fill(null),popPages:[],popMode:'foreground',popApps:[],popFusion:{path:'',slots:Array(8).fill(null),pages:[]}},
    website:{url:'',open:'default',browserPath:''},'hotkey-switch':{first:'',second:''},
    hotkey:{keys:'',source:'preset'},open:{path:'',args:''},
    'open-app':{app:'',args:'',hold:'close',foreground:true,preventDuplicate:true},close:{path:'',force:false},
    text:{body:'',enter:false,mode:'typing'},media:{op:'playpause'},
    folder:{autoExitEnabled:false,autoExitSeconds:0},profile:{profile:'next'},previous:{},next:{},
    goto:{page:0},indicator:{indicatorDown:{navigation:'none'},indicatorHold:{navigation:'none'}},'side-nav':{navigation:'none'},
    'system-volume':{direction:'up',step:1},'system-mute':{},
    'system-scroll':{axis:'vertical',direction:'down',step:1},
    'edit-history':{operation:'undo',step:1},
    'window-switch':{direction:'next'},'desktop-switch':{direction:'next'},
    'device-brightness':{direction:'up',step:5},'system-zoom':{operation:'in',step:1},
    'ha-toggle':{entityId:''},'ha-temp-humidity':{deviceId:'',temperatureEntityId:'',humidityEntityId:'',showTemperature:true,showHumidity:true},'sd-plugin':{pluginUUID:'',actionUUID:'',pluginSettings:{}},
    screenshot:{},'clipboard-edit':{operation:'copy'},
    'window-state':{operation:'maximize'},'window-monitor':{direction:'right'},
    'explorer-open':{},'brush-size':{direction:'increase'},
    'timeline-step':{direction:'next'},'timeline-zoom':{operation:'in'},'file-open':{path:''},'folder-shortcut':{path:'',alwaysNewWindow:false,foreground:true},
    terminal:{foreground:true,preventDuplicate:true},'terminal-admin':{foreground:true,preventDuplicate:true}
  };
  const GESTURE_TEST_KINDS=['none','hotkey','open-app','file-open','folder-shortcut','text','ha-toggle','goto','media'];
  // Secondary touch assignments are one level only; no nested composites or SDK.
  const PRESS_ACTION_TYPES=['hotkey','hotkey-switch','media','website','open','open-app','close','text',
    'audio-play','audio-stop','timer','brightness','system-volume','system-mute','system-scroll',
    'edit-history','window-switch','desktop-switch','system-zoom','device-brightness','screenshot',
    'clipboard-edit','window-state','window-monitor','explorer-open','brush-size','timeline-step',
    'timeline-zoom','file-open','folder-shortcut','terminal','terminal-admin',
    'previous','next','goto','profile','sleep','ha-toggle','ha-temp-humidity'];
  const TITLE={visible:true,align:'bottom',family:'default',size:12,
    bold:false,italic:false,underline:false,color:'#ffffff',
    outlineColor:'#000000',outlineWidth:'thin',
    backgroundEnabled:false,backgroundColor:'#000000',backgroundOpacity:65,marquee:false,marqueeSpeed:1000};
  const INDICATOR_NUMBER_STYLE={...TITLE,align:'middle',size:48,outlineWidth:'none'};
  const copy=x=>JSON.parse(JSON.stringify(x));
  const validId=id=>ACTION_IDS.includes(id)||D200X_ACTION_IDS.includes(id)||PLUGIN_ACTION_IDS.includes(id)||id==='side-nav'||id==='press-empty';
  // Persistent identity is separate from a mounted SDK execution context.
  const validInstanceId=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
  function newInstanceId(){
    const crypto=globalThis.crypto;
    if(crypto?.randomUUID)return crypto.randomUUID();
    if(crypto?.getRandomValues){
      const bytes=crypto.getRandomValues(new Uint8Array(16));
      bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
      const hex=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
      return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
    }
    if(typeof require==='function')return require('node:crypto').randomUUID();
    throw Error('Secure SDK instance identity generation unavailable');
  }
  // Traverse only action-bearing model fields. Never interpret arbitrary
  // pluginSettings, icons, or other user JSON as actions.
  function walkSdkActions(value,visit,seen=new WeakSet()){
    if(!value||typeof value!=='object'||seen.has(value))return;
    seen.add(value);
    const walk=child=>walkSdkActions(child,visit,seen);
    if(Array.isArray(value)){value.forEach(walk);return;}
    if(validId(value.type)){
      if(value.type==='sd-plugin')visit(value);
      for(const key of ['children','pages','sequences'])walk(value[key]);
      for(const key of ['slots','pressActions'])for(const gesture of ['single','double','hold'])walk(value[key]?.[gesture]);
      return;
    }
    for(const key of ['pages','pinned','controls','global','inactiveProfiles','down','sideHold','left','right','holdLeft','holdRight'])walk(value[key]);
  }
  // Mutate only a detached profile snapshot. Preserve grid indices and
  // nonmatching actions; compact only ordered composite sequences.
  function removePluginReferences(state,pluginId){
    if(typeof pluginId!=='string'||!pluginId)return 0;
    let count=0;
    const matches=a=>a?.type==='sd-plugin'&&a.settings?.pluginUUID===pluginId;
    function action(a){
      if(!a||typeof a!=='object')return a;
      if(matches(a)){count++;return null;}
      if(Array.isArray(a.children)){
        a.children=a.type==='folder'?a.children.map(action):a.children.flatMap(child=>{const next=action(child);return matches(child)?[]:[next];});
      }
      if(Array.isArray(a.pages))a.pages=a.pages.map(row=>Array.isArray(row)?row.map(action):row);
      if(Array.isArray(a.sequences))a.sequences=a.sequences.map(row=>Array.isArray(row)?row.flatMap(child=>{const next=action(child);return matches(child)?[]:[next];}):row);
      const representativeRemoved=matches(a.pressActions?.[a.pressMeta?.representative]);
      for(const key of ['slots','pressActions'])if(a[key])for(const gesture of ['single','double','hold'])
        if(Object.hasOwn(a[key],gesture))a[key][gesture]=action(a[key][gesture]);
      if(representativeRemoved)
        a.pressMeta.representative='single';
      return a;
    }
    function bindings(row){
      if(!Array.isArray(row))return;
      for(const binding of row)if(binding&&typeof binding==='object')
        for(const key of ['down','sideHold','left','right','holdLeft','holdRight'])
          if(Object.hasOwn(binding,key))binding[key]=action(binding[key]);
    }
    function profile(p){
      if(!p)return;
      if(Array.isArray(p.pages))p.pages=p.pages.map(row=>Array.isArray(row)?row.map(action):row);
      if(Array.isArray(p.pinned))p.pinned=p.pinned.map(action);
      bindings(p.controls?.global);
      for(const row of p.controls?.pages||[])bindings(row);
    }
    profile(state);
    for(const p of state.inactiveProfiles||[])profile(p);
    for(const t of state.profileTemplates||[])profile(t.snapshot);
    return count;
  }
  function normalizeInstanceIds(value){
    const ids=new Set();
    walkSdkActions(value,action=>{
      const id=validInstanceId(action.instanceId)?action.instanceId.toLowerCase():null;
      if(!id||ids.has(id))action.instanceId=newInstanceId();
      else action.instanceId=id;
      ids.add(action.instanceId);
    });
    return value;
  }
  function cloneActionInstances(value){
    const next=copy(value);
    walkSdkActions(next,action=>{action.instanceId=newInstanceId();});
    return next;
  }
  function legacyActionSignature(value){
    const next=copy(value);
    walkSdkActions(next,action=>{delete action.instanceId;});
    return JSON.stringify(next);
  }
  // Context strings are opaque mount capabilities, not persistent IDs or coordinates.
  function sdkMountDescriptors(source){
    const entries=[];
    const append=(item,slot,gesture)=>{
      if(item?.type!=='sd-plugin'||!validInstanceId(item.instanceId))return;
      entries.push({instanceId:item.instanceId,slot,gesture,pluginUUID:item.settings?.pluginUUID,
        actionUUID:item.settings?.actionUUID,settings:item.settings?.pluginSettings||{}});
    };
    visibleActions(source).slice(0,14).forEach((item,slot)=>append(item,slot,'down'));
    for(let slot=16;slot<=18;slot++){
      const binding=controlBinding(source,slot);
      for(const gesture of ['down','left','right','hold-left','hold-right'])
        append(activeControlAction(binding,gesture),slot,gesture);
    }
    return entries;
  }
  // Project only current encoder feedback into the existing three-column panel.
  // Latest feedback wins when a knob has different actions per gesture.
  function originalKnobFeedback(slot,mounts,visuals,plugins){
    if(slot<16||slot>18)return null;
    const ids=new Set(plugins.filter(p=>p.runtime==='ulanzi-original').map(p=>p.uuid));
    let best=null;
    for(const entry of mounts){
      if(entry.slot!==slot||!ids.has(entry.pluginUUID))continue;
      const value=visuals.get(entry.context)?.feedback;
      if(value?.layout==='$UA1'&&(!best||value.sequence>best.sequence))best=value;
    }
    return best?{...(typeof best.title==='string'?{title:best.title}:{}),...(best.icon?{icon:best.icon}:{})}:null;
  }
  function createSdkMountTracker(){
    const session=newInstanceId(),mounted=new Map();
    let generation=0,priorScope=null;
    return {
      reconcile(scope,descriptors){
        if(scope!==priorScope){mounted.clear();priorScope=scope;}
        const seen=new Set(),result=[];
        for(const entry of descriptors){
          if(!validInstanceId(entry.instanceId)||typeof entry.pluginUUID!=='string'||!entry.pluginUUID||entry.pluginUUID.length>160||typeof entry.actionUUID!=='string'||!entry.actionUUID||entry.actionUUID.length>160)continue;
          const key=entry.slot+':'+entry.gesture;
          if(seen.has(key))continue;
          seen.add(key);
          const signature=JSON.stringify([entry.instanceId,entry.pluginUUID,entry.actionUUID]);
          const settingsSignature=JSON.stringify(entry.settings||{});
          let mount=mounted.get(key);
          if(!mount||mount.signature!==signature){
            const mountGeneration=++generation;
            mount={signature,mountGeneration,configRevision:0,settingsSignature,context:'df:'+entry.instanceId+':'+session+':'+mountGeneration};
            mounted.set(key,mount);
          }else if(mount.settingsSignature!==settingsSignature){
            mount.settingsSignature=settingsSignature;mount.configRevision++;
          }
          result.push({...entry,context:mount.context,mountGeneration:mount.mountGeneration,configRevision:mount.configRevision});
        }
        for(const key of mounted.keys())if(!seen.has(key))mounted.delete(key);
        return result;
      }
    };
  }
  function validSdkMount(entry){
    if(!entry||!validInstanceId(entry.instanceId)||!Number.isSafeInteger(entry.mountGeneration)||entry.mountGeneration<1||
       !Number.isSafeInteger(entry.configRevision)||entry.configRevision<0||
       typeof entry.context!=='string'||typeof entry.pluginUUID!=='string'||!entry.pluginUUID||entry.pluginUUID.length>160||
       typeof entry.actionUUID!=='string'||!entry.actionUUID||entry.actionUUID.length>160||
       !Number.isInteger(entry.slot)||entry.slot<0||entry.slot>18||[14,15].includes(entry.slot))return false;
    if(entry.slot<14?entry.gesture!=='down':!['down','left','right','hold-left','hold-right'].includes(entry.gesture))return false;
    const parts=entry.context.split(':');
    return parts.length===4&&parts[0]==='df'&&parts[1]===entry.instanceId&&validInstanceId(parts[2])&&parts[3]===String(entry.mountGeneration);
  }
  function nativeSettingsCommitMatches(instance,message,now=Date.now()){
    return !!instance&&!!message&&message.kind==='nativeSettingsCommit'&&
      message.operation?.op==='settings'&&typeof message.requestId==='string'&&
      /^[a-f0-9-]{36}$/.test(message.requestId)&&message.requestId===message.receiptId&&
      Number.isFinite(message.expiresAt)&&now<=message.expiresAt&&
      instance.context===message.context&&instance.instanceId===message.instanceId&&
      instance.mountGeneration===message.mountGeneration&&instance.configRevision===message.expectedRevision&&
      instance.slot===message.slot&&instance.gesture===message.gesture&&
      instance.pluginUUID===message.pluginUUID&&instance.actionUUID===message.actionUUID&&
      JSON.stringify(instance.settings)===JSON.stringify(message.expectedSettings);
  }
  // Shared bounded LRU. Keys are exact canonical visual descriptors; neither
  // plugin settings nor action execution data belong in a bitmap cache.
  function createBitmapCache({maxEntries=192,maxBytes=32*1024*1024,maxPending=64,maxPendingBytes=24*1024*1024}={}){
    const ready=new Map(),pending=new Map();
    let bytes=0,pendingBytes=0;
    return {
      get(key,produce){
        if(ready.has(key)){
          const entry=ready.get(key);ready.delete(key);ready.set(key,entry);
          return Promise.resolve(entry.png);
        }
        if(pending.has(key))return pending.get(key);
        const cost=key.length*2;
        if(pending.size>=maxPending||pendingBytes+cost>maxPendingBytes)
          return Promise.reject(Error('bitmap rendering capacity'));
        pendingBytes+=cost;
        const promise=Promise.resolve().then(produce).then(png=>{
          if(typeof png!=='string'||!png)throw Error('invalid bitmap');
          const size=cost+png.length*2;
          if(size<=maxBytes&&maxEntries>0){
            while(ready.size&&(ready.size>=maxEntries||bytes+size>maxBytes)){
              const first=ready.keys().next().value;
              bytes-=ready.get(first).size;ready.delete(first);
            }
            ready.set(key,{png,size});bytes+=size;
          }
          return png;
        }).finally(()=>{pending.delete(key);pendingBytes-=cost;});
        pending.set(key,promise);return promise;
      },
      stats:()=>({entries:ready.size,bytes,pending:pending.size,pendingBytes})
    };
  }
  function createAction(id){
    if(!validId(id))throw new Error('Unsupported built-in action: '+String(id));
    return {type:id,...(id==='sd-plugin'?{instanceId:newInstanceId()}:{}),title:id==='folder'?'폴더':'',
      settings:copy(DEFAULTS[id]),titleStyle:copy(TITLE),children:[]};
  }
  // Pure bounded frame selector: only overflowing enabled titles move.
  // Width comes from the same font measurement used by the bitmap compositor.
  function titleMarqueeFrame(title,style,width,measure,now=Date.now()){
    if(style?.visible===false||style?.marquee!==true||typeof title!=='string'||!title||width<=0)return null;
    const line=title.replace(/\r?\n|<br\s*\/?>/gi,' ');
    if(measure(line)<=width)return null;
    const chars=typeof Intl.Segmenter==='function'?[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(line)].map(x=>x.segment):Array.from(line);
    if(!chars.length)return null;
    const loop=[...chars,' ',' ','•',' ',' '];
    const speed=[1000,2000,3000].includes(style.marqueeSpeed)?style.marqueeSpeed:1000;
    const offset=Math.floor(Math.max(0,now)/speed)%loop.length;
    let frame='';
    for(let i=0;i<loop.length;i++){
      const next=frame+loop[(offset+i)%loop.length];
      if(measure(next)>width&&frame)break;
      frame=next;
    }
    return frame;
  }
  function cleanTitleStyle(value,defaults){
    const st={...defaults,...(value&&typeof value==='object'&&!Array.isArray(value)?value:{})};
    st.visible=st.visible!==false;
    st.align=({left:'bottom',center:'middle',right:'top'}[st.align]) ||
      (['bottom','middle','top'].includes(st.align)?st.align:'bottom');
    st.family=['default','DeckForge Pretendard','Malgun Gothic','Segoe UI'].includes(st.family)?st.family:'default';
    st.size=Math.max(8,Math.min(48,Number(st.size)||12));
    for(const key of ['bold','italic','underline'])st[key]=Boolean(st[key]);
    st.color=/^#[0-9a-fA-F]{6}$/.test(st.color)?st.color:'#ffffff';
    st.outlineColor=/^#[0-9a-fA-F]{6}$/.test(st.outlineColor)?st.outlineColor:'#000000';
    st.outlineWidth=['none','thin','medium','thick'].includes(st.outlineWidth)?st.outlineWidth:'thin';
    st.marquee=st.marquee===true;
    st.marqueeSpeed=[1000,2000,3000].includes(st.marqueeSpeed)?st.marqueeSpeed:1000;
    st.backgroundEnabled=st.backgroundEnabled===true;
    st.backgroundColor=/^#[0-9a-fA-F]{6}$/.test(st.backgroundColor)?st.backgroundColor:'#000000';
    st.backgroundOpacity=Number.isFinite(st.backgroundOpacity)?Math.max(0,Math.min(100,st.backgroundOpacity)):65;
    return st;
  }
  function cleanPopSlots(value){
    const items=Array.isArray(value)?value:[];
    return Array.from({length:8},(_,i)=>{
      const item=items[i];
      if(!item||!POP_SLOT_TYPES.includes(item.type))return null;
      const settings={};
      for(const [key,def] of Object.entries(DEFAULTS[item.type])){
        const raw=item.settings?.[key];
        if(typeof raw===typeof def&&(typeof raw==='string'||typeof raw==='boolean'||Number.isFinite(raw)))settings[key]=typeof raw==='string'?raw.slice(0,8192):raw;
      }
      // This is one plain action, never an executable nested menu or press binding.
      if(item.type==='open-app')settings.hold='none';
      // Preserve the common visual editor's data, not any nested actions or runtime settings.
      for(const key of ['iconScales','iconPositions','keyBackgrounds'])if(item.settings?.[key]&&typeof item.settings[key]==='object')settings[key]=item.settings[key];
      const pair=item.settings?.stateTitles;
      if(pair&&typeof pair==='object')settings.stateTitles=Object.fromEntries(['first','second'].map(key=>{
        const entry=pair[key];return [key,{enabled:entry?.enabled===true,title:typeof entry?.title==='string'?entry.title.slice(0,256):'',style:cleanTitleStyle(entry?.style,TITLE)}];
      }));
      const icons=item.settings?.keyPressIcons;
      if(icons&&typeof icons==='object'){
        settings.keyPressIcons={};
        for(const key of ['up','down']){
          const icon=icons[key];
          if(icon?.kind==='file'&&typeof icon.value==='string'&&icon.value.length<1024*1024&&/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(icon.value))settings.keyPressIcons[key]={kind:'file',value:icon.value,...(typeof icon.packId==='string'&&icon.packId.length<=128?{packId:icon.packId}:{})};
        }
      }
      return cleanAction({type:item.type,title:typeof item.title==='string'?item.title.slice(0,256):'',settings,icon:item.icon,titleStyle:item.titleStyle});
    });
  }
  const POP_MAX_PAGES=16;
  function cleanPopPages(value){return (Array.isArray(value)?value:[]).slice(0,POP_MAX_PAGES-1).map(cleanPopSlots);}
  // Exact Windows executable path, case insensitive; no filename-only or title guesses.
  function popAppKey(value){
    if(typeof value!=='string'||value.length>32767||/[\x00-\x1f]/.test(value))return '';
    const normalized=value.replace(/\//g,'\\');
    if(!/^(?:[a-z]:\\|\\\\[^\\]+\\[^\\]+\\)/i.test(normalized)||!/\.exe$/i.test(normalized)||normalized.split('\\').some(part=>part==='.'||part==='..'))return '';
    return normalized.toLowerCase();
  }
  function cleanPopApps(value){
    const seen=new Set(),apps=[];
    for(const entry of Array.isArray(value)?value:[]){
      const key=popAppKey(entry?.path);
      if(!key||seen.has(key))continue;
      seen.add(key);apps.push({path:entry.path.replace(/\//g,'\\'),slots:cleanPopSlots(entry.slots),pages:cleanPopPages(entry.pages)});
    }
    return apps;
  }
  function cleanPopFusion(value,apps){
    const entry={path:popAppKey(value?.path)?value.path.replaceAll('/','\\'):'',slots:cleanPopSlots(value?.slots),pages:cleanPopPages(value?.pages)};
    const legacy=apps.filter(x=>popAppKey(x.path).endsWith('\\fusion360.exe'));
    if(!entry.path&&!entry.slots.some(Boolean)&&entry.pages.length===0&&legacy.length===1){
      apps.splice(apps.indexOf(legacy[0]),1);return legacy[0];
    }
    return entry;
  }
  // Independent POP profile storage candidate. Migration is explicit and
  // transactional; ordinary deck migration and the existing UI remain unchanged
  // until the profile assignment/management UI is connected.
  const POP_PROFILE_FORMAT='deckforge-ii-pop-profile-v1';
  const validPopProfileId=id=>typeof id==='string'&&/^pop-profile-[1-9]\d{0,14}$/.test(id);
  function popProfileName(value){
    if(typeof value!=='string'||!value.trim()||value.trim().length>80||/[\x00-\x1f\x7f]/.test(value))throw Error('POP 프로필 이름은 1~80자입니다.');
    return value.trim();
  }
  function cleanPopProfile(value){
    if(!value||!validPopProfileId(value.id)||!['common','fusion','app'].includes(value.kind))throw Error('POP 프로필 데이터가 올바르지 않습니다.');
    const path=popAppKey(value.path)?value.path.replaceAll('/','\\'):'';
    if(value.kind==='app'&&!path)throw Error('프로그램 실행 경로가 올바르지 않습니다.');
    if(value.kind==='common'&&value.path)throw Error('공통 POP 프로필에 프로그램 경로를 지정할 수 없습니다.');
    if(value.kind==='fusion'&&value.path&&!path)throw Error('Fusion 실행 경로가 올바르지 않습니다.');
    if(!Array.isArray(value.slots)||value.slots.length!==8||!Array.isArray(value.pages)||value.pages.length>=POP_MAX_PAGES||value.pages.some(row=>!Array.isArray(row)||row.length!==8))throw Error('POP 페이지 데이터가 올바르지 않습니다.');
    // Reject unsupported nonempty slots on independent profile import rather
    // than silently losing their content. Use the existing POP action cleaner.
    for(const item of [value.slots,...value.pages].flat())if(item!==null&&!POP_SLOT_TYPES.includes(item?.type))throw Error('지원하지 않는 POP 명령입니다.');
    return {id:value.id,name:popProfileName(value.name),kind:value.kind,path,slots:cleanPopSlots(value.slots),pages:cleanPopPages(value.pages)};
  }
  // Fusion has one well-known identity regardless of its detected install
  // directory. Other apps currently use the verified absolute EXE path.
  function popDedicatedKey(p){
    return p?.kind==='fusion'?'@fusion':p?.kind==='app'?popAppKey(p.path):'';
  }
  function assertUniquePopDedicated(catalog,profile,except=null){
    const key=popDedicatedKey(profile),path=popAppKey(profile.path);
    if(!key)return;
    if(catalog.profiles.some(p=>p.id!==except&&popDedicatedKey(p)&&
      (popDedicatedKey(p)===key||(path&&popAppKey(p.path)===path))))
      throw Error('이 프로그램의 전용 POP 프로필이 이미 있습니다. 기존 프로필을 편집하세요.');
  }
  function popProfileCatalog(value){
    if(value===undefined)return {profiles:[],seq:0};
    if(!value||!Array.isArray(value.profiles)||!Number.isSafeInteger(value.seq)||value.seq<0||value.seq>999999999999999)throw Error('POP 프로필 저장소가 올바르지 않습니다.');
    const ids=new Set(),names=new Set();
    const profiles=value.profiles.map(record=>{
      const p=cleanPopProfile(record),name=p.name.toLowerCase();
      if(ids.has(p.id)||names.has(name))throw Error('POP 프로필 식별자 또는 이름이 중복되었습니다.');
      ids.add(p.id);names.add(name);return p;
    });
    for(const p of profiles)assertUniquePopDedicated({profiles},p,p.id);
    if(profiles.some(p=>Number(p.id.slice(12))>value.seq))throw Error('POP 프로필 순번이 올바르지 않습니다.');
    return {profiles,seq:value.seq};
  }
  function popProfileRecord(catalog,id){
    return catalog?.profiles?.find(p=>p.id===id)||null;
  }
  function uniquePopProfileName(catalog,base){
    const prefix=String(base||'POP 프로필').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,70)||'POP 프로필';
    let name=prefix,n=1;
    while(catalog.profiles.some(p=>p.name.toLowerCase()===name.toLowerCase()))name=prefix+' '+(++n);
    return name;
  }
  function createPopProfile(catalog,{name,kind='common',path='',slots=Array(8).fill(null),pages=[]}={}){
    const label=popProfileName(name);
    if(catalog.profiles.some(p=>p.name.toLowerCase()===label.toLowerCase()))throw Error('같은 이름의 POP 프로필이 이미 있습니다.');
    if(!Number.isSafeInteger(catalog.seq)||catalog.seq<0||catalog.seq>=999999999999999)throw Error('POP 프로필 순번 한도입니다.');
    const seq=catalog.seq+1,profile=cleanPopProfile({id:'pop-profile-'+seq,name:label,kind,path,slots,pages});
    if(popProfileRecord(catalog,profile.id))throw Error('POP 프로필 식별자가 중복되었습니다.');
    assertUniquePopDedicated(catalog,profile);
    catalog.seq=seq;catalog.profiles.push(profile);return profile.id;
  }
  function updatePopProfile(catalog,id,changes){
    const old=popProfileRecord(catalog,id);
    if(!old)throw Error('POP 프로필을 찾지 못했습니다.');
    if(changes.kind!==undefined&&changes.kind!==old.kind)throw Error('연결된 POP 프로필의 종류는 변경할 수 없습니다.');
    const next=cleanPopProfile({...old,...changes,id,kind:old.kind});
    if(catalog.profiles.some(p=>p.id!==id&&p.name.toLowerCase()===next.name.toLowerCase()))throw Error('같은 이름의 POP 프로필이 이미 있습니다.');
    assertUniquePopDedicated(catalog,next,id);
    catalog.profiles[catalog.profiles.indexOf(old)]=next;return next;
  }
  function duplicatePopProfile(catalog,id,name){
    const old=popProfileRecord(catalog,id);
    if(!old)throw Error('복제할 POP 프로필이 없습니다.');
    if(old.kind!=='common')throw Error('프로그램 전용 POP 프로필은 복제할 수 없습니다. 기존 프로필을 편집하세요.');
    return createPopProfile(catalog,{...copy(old),name});
  }
  function exportPopProfile(catalog,id){
    const p=popProfileRecord(catalog,id);
    if(!p)throw Error('내보낼 POP 프로필이 없습니다.');
    const {id:_,...profile}=copy(p);
    return {format:POP_PROFILE_FORMAT,profile};
  }
  function importPopProfile(catalog,payload,name){
    if(payload?.format!==POP_PROFILE_FORMAT||!payload.profile||typeof payload.profile!=='object')throw Error('POP 프로필 파일 형식 오류');
    const p=payload.profile;
    // Validate all pages before allocating an ID or modifying the catalog.
    const clean=cleanPopProfile({...p,id:'pop-profile-1',name:name??p.name});
    return createPopProfile(catalog,clean);
  }
  function walkPopButtons(value,visit,seen=new WeakSet()){
    if(!value||typeof value!=='object'||seen.has(value))return;
    seen.add(value);
    const walk=v=>walkPopButtons(v,visit,seen);
    if(Array.isArray(value)){value.forEach(walk);return;}
    if(value.type==='pop-menu'){visit(value);return;}
    // Active/inactive deck snapshots, pinned buttons, nested folders,
    // templates and controls. Never traverse icon/settings data.
    for(const key of ['pages','pinned','controls','global','inactiveProfiles','profileTemplates','snapshot','children','sequences','down','sideHold','left','right','holdLeft','holdRight'])walk(value[key]);
    for(const key of ['slots','pressActions'])for(const gesture of ['single','double','hold'])walk(value[key]?.[gesture]);
  }
  function cleanPopProfileLinks(catalog,links){
    if(!links||typeof links!=='object'||Array.isArray(links)||Object.keys(links).some(k=>k!=='common'))throw Error('POP 버튼에는 공용 프로필만 연결할 수 있습니다.');
    if(links.common===null)return {common:null};
    const p=popProfileRecord(catalog,links.common);
    if(!p||p.kind!=='common')throw Error('연결된 공용 POP 프로필을 찾지 못했습니다.');
    return {common:p.id};
  }
  function assignPopProfiles(root,catalog,links){
    if(root?.type!=='pop-menu')throw Error('POP 버튼이 아닙니다.');
    const next=cleanPopProfileLinks(catalog,links);
    const settings={...root.settings,popProfileLinks:next};
    for(const key of ['popSlots','popPages','popFusion','popApps'])delete settings[key];
    root.settings=settings;return root;
  }
  function popProfileUseCount(state,id){
    const profile=popProfileRecord(state.popProfileCatalog,id);
    if(!profile)return 0;
    let count=0;walkPopButtons(state,button=>{
      const links=button.settings?.popProfileLinks;
      if(links&&(profile.kind==='common'?links.common===id:button.settings.popMode==='foreground'))count++;
    });return count;
  }
  function deletePopProfile(state,id){
    const catalog=state.popProfileCatalog,profile=popProfileRecord(catalog,id);
    if(!profile)return false;
    // Dedicated profiles have no persistent button references. Deletion is
    // an explicit management operation; all automatic buttons fall back.
    if(profile.kind==='common'&&popProfileUseCount(state,id))throw Error('사용 중인 공용 POP 프로필입니다. 버튼 연결을 먼저 해제하세요.');
    catalog.profiles=catalog.profiles.filter(p=>p.id!==id);return true;
  }
  function materializePopProfileAction(root,catalog){
    if(root?.type!=='pop-menu')return null;
    const draft=copy(root),links=draft.settings?.popProfileLinks;
    if(!links)return cleanAction(draft);
    const {common}=cleanPopProfileLinks(catalog,links);
    const empty=()=>({path:'',slots:Array(8).fill(null),pages:[]});
    const menu=p=>p?copy({path:p.path,slots:p.slots,pages:p.pages}):empty();
    const base=menu(popProfileRecord(catalog,common)),fusion=catalog.profiles.find(p=>p.kind==='fusion');
    delete draft.settings.popProfileLinks;
    Object.assign(draft.settings,{popSlots:base.slots,popPages:base.pages,popFusion:menu(fusion),popApps:catalog.profiles.filter(p=>p.kind==='app').map(menu)});
    return cleanAction(draft);
  }
  function selectLinkedPopMenu(root,catalog,appPath,verifiedFusion=false){
    if(root?.type!=='pop-menu')return {items:[],matched:false};
    const links=root.settings?.popProfileLinks;
    if(!links)return selectPopMenu(root,appPath,verifiedFusion);
    const {common}=cleanPopProfileLinks(catalog,links),key=popAppKey(appPath);
    const fusion=catalog.profiles.find(p=>p.kind==='fusion');
    const candidate=root.settings.popMode==='foreground'&&key?
      ((fusion&&(verifiedFusion===true||key===popAppKey(fusion.path)))?fusion:
        catalog.profiles.find(p=>p.kind==='app'&&popAppKey(p.path)===key)):null;
    const profile=candidate||popProfileRecord(catalog,common);
    return {items:profile?copy([...profile.slots,...profile.pages.flat()]):Array(8).fill(null),matched:!!candidate};
  }
  function migratePopProfiles(value){
    // Return a detached next state, so conflicts leave every source menu intact.
    const next=copy(value),catalog=popProfileCatalog(next.popProfileCatalog);
    let migrated=0;
    const blank=p=>!p.slots.some(Boolean)&&p.pages.length===0;
    const same=(a,b)=>JSON.stringify([a.slots,a.pages])===JSON.stringify([b.slots,b.pages]);
    const make=(kind,base,data)=>createPopProfile(catalog,{name:uniquePopProfileName(catalog,base),kind,...data});
    function dedicated(kind,base,data){
      const key=popDedicatedKey({kind,path:data.path});
      const old=catalog.profiles.find(p=>popDedicatedKey(p)===key);
      if(!old){make(kind,base,data);return;}
      // An empty default must never override populated data. Different populated
      // menus, or different nonempty Fusion paths, require explicit resolution.
      if(old.path&&data.path&&popAppKey(old.path)!==popAppKey(data.path))
        throw Error('POP 이전 충돌: '+base+'의 실행 경로가 다릅니다. 원본을 유지합니다.');
      if(!blank(old)&&!blank(data)&&!same(old,data))
        throw Error('POP 이전 충돌: '+base+'에 서로 다른 전용 메뉴가 있습니다. 원본을 유지합니다.');
      const content=blank(old)&&!blank(data)?data:old;
      updatePopProfile(catalog,old.id,{path:old.path||data.path,slots:content.slots,pages:content.pages});
    }
    walkPopButtons(next,button=>{
      if(button.settings?.popProfileLinks){
        assignPopProfiles(button,catalog,button.settings.popProfileLinks);return;
      }
      const s=cleanAction(button).settings;
      const common=make('common','공용 POP',{slots:s.popSlots,pages:s.popPages});
      dedicated('fusion','Fusion 360 POP',s.popFusion);
      for(const p of s.popApps)dedicated('app',p.path.split('\\').pop()+' POP',p);
      assignPopProfiles(button,catalog,{common});migrated++;
    });
    next.popProfileCatalog=catalog;
    return {next,migrated};
  }
  // One POP configuration per deck profile. Trigger actions retain their own
  // title/icon/press metadata, not a second copy of the menu.
  const SHARED_POP_KEYS=['popKnob','popSlots','popPages','popMode','popApps','popFusion'];
  function cleanSharedPopSettings(settings){
    const cleaned=cleanAction({type:'pop-menu',settings}).settings;
    return Object.fromEntries(SHARED_POP_KEYS.map(key=>[key,cleaned[key]]));
  }
  function activePopButtons(state){
    const buttons=[];
    walkPopButtons({pages:state.pages,pinned:state.pinned,controls:state.controls},root=>buttons.push(root));
    return buttons;
  }
  function popContentCount(s){
    return [s.popSlots,...s.popPages,s.popFusion.slots,...s.popFusion.pages,...s.popApps.flatMap(p=>[p.slots,...p.pages])].flat().filter(Boolean).length;
  }
  function normalizeSharedPopMenu(state,source=state){
    const buttons=activePopButtons(state);
    if(source.sharedPopMenu){
      if(source!==state)state.sharedPopMenu=cleanSharedPopSettings(source.sharedPopMenu);if(![1,2,3].includes(Number(state.sharedPopMenu?.popKnob))){const knobs=[...new Set([...buttons.map(r=>r.settings?.popKnob),...(Array.isArray(source.legacyPopMenuConflicts)?source.legacyPopMenuConflicts.map(s=>s?.popKnob):[])].map(Number).filter(k=>[1,2,3].includes(k)))];if(knobs.length===1)state.sharedPopMenu={...cleanSharedPopSettings(state.sharedPopMenu),popKnob:knobs[0]};}
    }else if(buttons.length){
      const candidates=buttons.map(root=>cleanSharedPopSettings(root.settings));
      const ranked=candidates.slice().sort((a,b)=>Number(!!b.popKnob&&!!popContentCount(b))-Number(!!a.popKnob&&!!popContentCount(a))||popContentCount(b)-popContentCount(a)||Number(!!b.popKnob)-Number(!!a.popKnob));
      const chosen=copy(ranked[0]);
      const knobs=[...new Set(candidates.map(s=>s.popKnob).filter(Boolean))];
      if(!chosen.popKnob&&knobs.length===1)chosen.popKnob=knobs[0];
      state.sharedPopMenu=chosen;
      // Retain genuinely different legacy data for recovery, never as a live
      // trigger configuration. Empty physical placeholders are not conflicts.
      const signatures=new Set([JSON.stringify(chosen)]);
      const conflicts=candidates.filter(s=>{
        if(!popContentCount(s)&&!s.popApps.length&&(!s.popFusion.path||popAppKey(s.popFusion.path)===popAppKey(chosen.popFusion.path))&&(!s.popKnob||s.popKnob===chosen.popKnob))return false;
        const signature=JSON.stringify(s);
        if(signatures.has(signature))return false;
        signatures.add(signature);return true;
      });
      if(conflicts.length)state.legacyPopMenuConflicts=conflicts;
    }
    if(Array.isArray(source.legacyPopMenuConflicts)&&source.legacyPopMenuConflicts.length)
      state.legacyPopMenuConflicts=copy(source.legacyPopMenuConflicts);
    if(state.sharedPopMenu)for(const root of buttons){
      if(!root.settings)root.settings={};
      for(const key of SHARED_POP_KEYS)delete root.settings[key];
    }
    return state;
  }
  function sharedPopAction(state,root){
    if(root?.type!=='pop-menu')return null;
    return cleanAction({...root,settings:{...root.settings,...(state.sharedPopMenu||{})}});
  }
  function setSharedPopMenu(state,draft){
    if(draft?.type!=='pop-menu')throw Error('POP 메뉴가 아닙니다.');
    state.sharedPopMenu=cleanSharedPopSettings(draft.settings);
    return state.sharedPopMenu;
  }
  function selectPopMenu(root,appPath,verifiedFusion=false){
    const settings=cleanAction(root)?.settings;
    if(root?.type!=='pop-menu'||!settings)return {items:[],matched:false};
    const key=popAppKey(appPath),entry=settings.popMode==='foreground'&&key?(settings.popApps.find(x=>popAppKey(x.path)===key)||((key===popAppKey(settings.popFusion.path)||verifiedFusion===true)?settings.popFusion:null)):null;
    return {items:[...(entry?entry.slots:settings.popSlots),...(entry?entry.pages:settings.popPages).flat()],matched:!!entry};
  }
  function cleanAction(value){
    if(!value||!validId(value.type))return null;
    const base=createAction(value.type);
    if(value.type==='sd-plugin'&&validInstanceId(value.instanceId))base.instanceId=value.instanceId.toLowerCase();
    base.title=typeof value.title==='string'?value.title.slice(0,256):base.title;
    if(value.settings&&typeof value.settings==='object'&&!Array.isArray(value.settings))
      base.settings={...base.settings,...value.settings};
    if(value.type==='ha-temp-humidity'){
      for(const key of ['deviceId','temperatureEntityId','humidityEntityId'])base.settings[key]=typeof base.settings[key]==='string'?base.settings[key].slice(0,256):'';
      base.settings.showTemperature=base.settings.showTemperature!==false;
      base.settings.showHumidity=base.settings.showHumidity!==false;
    }
    if(value.type==='pop-menu'){
      base.settings.popKnob=[1,2,3].includes(base.settings.popKnob)?base.settings.popKnob:0;
      base.settings.popSlots=cleanPopSlots(base.settings.popSlots);
      base.settings.popPages=cleanPopPages(base.settings.popPages);
      base.settings.popMode=value.settings?.popMode==='foreground'?'foreground':'fixed';
      base.settings.popApps=cleanPopApps(base.settings.popApps);
      base.settings.popFusion=cleanPopFusion(base.settings.popFusion,base.settings.popApps);
    }
    if(value.type==='gesture-test'){
      for(const slot of ['single','double','hold']){
        if(!GESTURE_TEST_KINDS.includes(base.settings[slot]))
          base.settings[slot]=DEFAULTS['gesture-test'][slot];
      }
      base.settings.logEnabled=base.settings.logEnabled!==false;
    }
    // An absent pressActions value preserves legacy immediate and native hold actions.
    if(value.pressActions&&typeof value.pressActions==='object'&&!Array.isArray(value.pressActions)&&
      !['virtual','gesture-test','multi','multi-switch','random','logic','sd-plugin','pop-menu'].includes(value.type)){
      const bindings={double:null,hold:null};
      for(const slot of ['double','hold']){
        const candidate=value.pressActions[slot];
        if(candidate&&PRESS_ACTION_TYPES.includes(candidate.type)){
          const plain={...candidate};
          delete plain.pressActions;
          bindings[slot]=cleanAction(plain);
        }
      }
      if(bindings.double||bindings.hold)base.pressActions=bindings;
    }
    // Ordinary keys can keep three independent, switchable press slots.
    // Old profiles without pressMeta preserve their exact legacy behavior.
    if(value.pressMeta&&typeof value.pressMeta==='object'&&!Array.isArray(value.pressMeta)&&
      !['virtual','gesture-test','multi','multi-switch','random','logic','sd-plugin','indicator','folder'].includes(value.type)){
      const enabled=value.pressMeta.enabled||{};
      base.pressMeta={
        enabled:{single:enabled.single!==false,double:value.type!=='pop-menu'&&enabled.double!==false,hold:value.type!=='pop-menu'&&enabled.hold!==false},
        representative:value.type!=='pop-menu'&&['single','double','hold'].includes(value.pressMeta.representative)
          ?value.pressMeta.representative:'single'
      };
    }
    // Preserve old text actions whose mode field was absent when clipboard was the default.
    if(value.type==='text'&&value.settings?.mode===undefined)base.settings.mode='clipboard';
    // Keep existing repeat-launch buttons repeatable; new actions default to both options.
    if(value.type==='open-app'&&typeof value.settings?.preventDuplicate!=='boolean')
      base.settings.preventDuplicate=base.settings.foreground===true&&!String(base.settings.args||'').trim()&&(!base.settings.app||String(base.settings.app).startsWith('shell:AppsFolder\\')||/\.(exe|lnk)$/i.test(String(base.settings.app)));
    base.titleStyle=cleanTitleStyle(value.titleStyle,TITLE);
    if(value.type==='indicator'){
      base.settings.indicatorDown=indicatorConfig(base,'down');
      base.settings.indicatorHold=indicatorConfig(base,'hold');
      base.settings.indicatorNumberStyle=cleanTitleStyle(value.settings?.indicatorNumberStyle,INDICATOR_NUMBER_STYLE);
      if(typeof value.settings?.indicatorDownTitle==='string')base.settings.indicatorDownTitle=value.settings.indicatorDownTitle.slice(0,256);
      else delete base.settings.indicatorDownTitle;
      if(value.settings?.indicatorDownTitleStyle&&typeof value.settings.indicatorDownTitleStyle==='object'&&!Array.isArray(value.settings.indicatorDownTitleStyle))
        base.settings.indicatorDownTitleStyle=cleanTitleStyle(value.settings.indicatorDownTitleStyle,base.titleStyle);
      else delete base.settings.indicatorDownTitleStyle;
    }
    if(base.settings.iconPositions!==undefined){
      const raw=base.settings.iconPositions,cleaned={};
      for(const key of ['default','first','second']){
        const v=raw?.[key];if(v&&typeof v==='object'&&!Array.isArray(v)){
          const axis=(n,limit)=>Number.isInteger(n)?Math.max(-limit,Math.min(limit,n)):0;
          const x=axis(v.x,98),y=axis(v.y,123);if(x||y)cleaned[key]={x,y};
        }
      }
      if(Object.keys(cleaned).length)base.settings.iconPositions=cleaned;else delete base.settings.iconPositions;
    }
    if(base.settings.iconScales!==undefined){
      const raw=base.settings.iconScales,cleaned={};
      for(const key of ['default','first','second'])if(Number.isInteger(raw?.[key]))cleaned[key]=Math.max(50,Math.min(150,raw[key]));
      base.settings.iconScales=cleaned;
    }
    if(base.settings.keyBackgrounds!==undefined){
      const raw=base.settings.keyBackgrounds, cleaned={};
      for(const key of ['default','first','second']){
        const entry=raw?.[key];
        if(entry&&typeof entry==='object'&&!Array.isArray(entry))cleaned[key]={enabled:entry.enabled===true,color:/^#[0-9a-fA-F]{6}$/.test(entry.color)?entry.color:'#08090c'};
      }
      base.settings.keyBackgrounds=cleaned;
    }
    if(value.icon&&value.icon.kind==='glyph'&&typeof value.icon.glyph==='string')
      base.icon={kind:'glyph',glyph:value.icon.glyph.slice(0,8)};
    if(value.icon&&value.icon.kind==='file'&&typeof value.icon.value==='string'&&
      /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(value.icon.value)&&value.icon.value.length<1024*1024)
      base.icon={kind:'file',value:value.icon.value,
        ...(typeof value.icon.packId==='string'&&value.icon.packId.length<=128?{packId:value.icon.packId}:{})};
    // Preserve known child structure but do not execute untrusted or unknown actions.
    if(Array.isArray(value.children))base.children=value.children.slice(0,value.type==='folder'?14:100)
      .map(child=>value.type==='folder'?cleanAction(child):cleanCompositeEntry(child));
    if(value.type!=='folder')base.children=base.children.filter(Boolean);
    if(value.type==='folder'){
      // Page one remains children[] for backward compatibility with existing profiles.
      base.pages=Array.isArray(value.pages)?value.pages.slice(0,9).map(page=>
        Array.from({length:14},(_,index)=>cleanAction(Array.isArray(page)?page[index]:null))):[];
      base.pageIndex=Number.isInteger(value.pageIndex)?
        Math.max(0,Math.min(value.pageIndex,base.pages.length)):0;
      base.settings.autoExitSeconds=Number.isInteger(value.settings?.autoExitSeconds)
        ?Math.max(0,Math.min(60,value.settings.autoExitSeconds)):0;
      base.settings.autoExitEnabled=value.settings?.autoExitEnabled===true ||
        (value.settings?.autoExitEnabled===undefined&&base.settings.autoExitSeconds>0);
    }
    // Folder positions (including empty holes) must survive reloading.
    // Multi Action Switch stores two independent sequences. Older profiles only
    // had children[]: leave them untouched rather than guessing the state.
    if(value.type==='multi-switch'){
      base.settings.activeState=value.settings?.activeState===1?1:0;
      if(Array.isArray(value.stateVisuals)){
        base.stateVisuals=[0,1].map(index=>{
          const source=value.stateVisuals[index];
          if(!source||typeof source!=='object'||Array.isArray(source))return {};
          const visual={};
          if(typeof source.title==='string')visual.title=source.title.slice(0,256);
          if(source.icon?.kind==='glyph'&&typeof source.icon.glyph==='string')
            visual.icon={kind:'glyph',glyph:source.icon.glyph.slice(0,8)};
          if(source.icon?.kind==='file'&&typeof source.icon.value==='string'&&
            /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(source.icon.value)&&source.icon.value.length<1024*1024)
            visual.icon={kind:'file',value:source.icon.value,
              ...(typeof source.icon.packId==='string'&&source.icon.packId.length<=128?{packId:source.icon.packId}:{})};
          return visual;
        });
      }
    }
    if(value.type==='multi-switch' && Array.isArray(value.sequences)){
      base.sequences=[0,1].map(i=>Array.isArray(value.sequences[i])
        ?value.sequences[i].slice(0,100).map(cleanCompositeEntry).filter(Boolean):[]);
    }
    // Key Logic keeps its physical gestures separate from a sequential list.
    if(value.type==='logic' && value.slots && typeof value.slots==='object' && !Array.isArray(value.slots)){
      base.slots={single:cleanAction(value.slots.single),double:cleanAction(value.slots.double),hold:cleanAction(value.slots.hold)};
    }
    // One-time, non-destructive adaptation of the old two-card HA sensor.
    // Keep the original state entries for backward data compatibility.
    if(isNativeHaSensor(base)&&base.settings.haSingleVisual!==true){
      const pair=base.settings.stateTitles;
      const source=pair?(pair.first?.enabled?'first':pair.second?.enabled?'second':null):base.titleStyle.visible?'first':null;
      const chosen=source?pair?.[source]:null;
      if(pair){
        base.title=chosen&&typeof chosen.title==='string'?chosen.title.slice(0,256):'';
        base.titleStyle=cleanTitleStyle({...chosen?.style,visible:!!source},base.titleStyle);
      }
      const bg=source?base.settings.keyBackgrounds?.[source]:null;
      if(bg&&!base.settings.keyBackgrounds.default)
        base.settings.keyBackgrounds.default={...bg};
      const oldIcon=base.settings.sdkStateIcons?.off;
      if(!base.icon&&oldIcon?.kind==='file'&&typeof oldIcon.value==='string'&&
         /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(oldIcon.value)&&oldIcon.value.length<1024*1024)
        base.icon={...oldIcon};
      base.settings.haSingleVisual=true;
    }
    return base;
  }
  function timerSeconds(value){return Math.max(1,Math.min(86400,Math.round(Number(value)||30)));}
  function formatTimerTime(remaining,configured){
    const seconds=Math.max(0,Math.min(86400,Math.ceil(Number(remaining)||0)));
    if(timerSeconds(configured)<60)return seconds+'초';
    return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  }
  function displaySwitchAction(action){
    if(!action||action.type!=='multi-switch')return action;
    const state=action.settings?.activeState===1?1:0;
    const visual=action.stateVisuals?.[state];
    const sharedTitle=action.settings?.linkStateTitles===true
      ?action.stateVisuals?.[0]?.title:null;
    if(!visual&&!sharedTitle)return action;
    return {...action,title:sharedTitle||visual?.title||action.title,
      icon:visual?.icon||action.icon};
  }
  // Delay is an internal Multi step, never a new right-panel action ID.
  // DeckForge data validation limits guard malformed saved entries.
  // These are not claims about another product's UI limits.
  function cleanCompositeEntry(value){
    if(!value||typeof value!=='object'||Array.isArray(value))return null;
    if(value.kind==='delay')return {kind:'delay',ms:Number.isFinite(value.ms)
      ?Math.max(0,Math.min(600000,Math.round(value.ms))):0};
    return cleanAction(value);
  }
  // Read legacy pauses without rewriting a profile merely by opening its editor.
  // Each row carries its own pre-delay; a legacy terminal pause stays intact.
  const multiMs=value=>Number.isFinite(value)?Math.max(0,Math.min(60000000,Math.round(value))):0;
  function multiRows(action){
    const rows=[],steps=Array.isArray(action?.children)?action.children:[];
    if(action?.settings?.rowDelays===true){
      for(const step of steps)if(step?.type)rows.push({step,ms:multiMs(step.settings?.multiBeforeMs)});
      return {rows,tail:multiMs(action.settings.multiTrailingMs)};
    }
    const configuredGap=Math.max(2,Math.min(200,Number(action?.settings?.nextActionMs)||100));
    const gap=Number.isInteger(configuredGap)?configuredGap:0;
    let before=0,previous=null;
    for(const step of steps){
      if(step?.kind==='delay')before+=multiMs(step.ms);
      else if(step?.type){
        if(previous&&previous.kind!=='delay')before+=gap;
        rows.push({step,ms:multiMs(before)});before=0;
      }
      previous=step;
    }
    return {rows,tail:multiMs(before)};
  }
  function setMultiRows(action,rows,tail=0){
    if(action?.type!=='multi'||!Array.isArray(rows)||rows.length>100)throw Error('Invalid multi rows');
    action.children=rows.map(({step,ms})=>{
      const entry=cleanAction(step);
      if(!entry)throw Error('Invalid multi step');
      entry.settings.multiBeforeMs=multiMs(ms);
      return entry;
    });
    action.settings={...action.settings,rowDelays:true,multiTrailingMs:multiMs(tail)};
    delete action.settings.nextActionMs;
  }
  const COMPOSITE_TYPES=['multi','multi-switch','random','logic'];
  function compositeModel(action){
    if(!action||!COMPOSITE_TYPES.includes(action.type))return null;
    const prepared=cleanAction(action);
    if(action.type==='multi')return {type:'multi',steps:prepared.children};
    if(action.type==='random')return {type:'random',choices:prepared.children};
    if(action.type==='multi-switch')return {type:'multi-switch',
      states:prepared.sequences||[prepared.children,[]]};
    return {type:'logic',slots:prepared.slots||{single:null,double:null,hold:null}};
  }
  function planComposite(action,options={}){
    const model=compositeModel(action);
    if(!model)return {kind:'invalid',message:'복합 액션이 아닙니다.'};
    let steps=[];
    if(model.type==='multi')steps=model.steps;
    if(model.type==='multi-switch'){
      const index=options.state===1?1:0;
      steps=model.states[index];
    }
    if(model.type==='random'){
      if(model.choices.length===0)return {kind:'invalid',message:'후보 동작이 없습니다.'};
      if(model.choices.some(choice=>choice.kind==='delay'))
        return {kind:'invalid',message:'무작위 동작은 지연 단계가 아닌 실제 동작만 선택할 수 있습니다.'};
      const random=Number(options.random);
      if(!Number.isFinite(random)||random<0||random>=1)
        return {kind:'invalid',message:'검증된 무작위 선택 값이 필요합니다.'};
      steps=[model.choices[Math.floor(random*model.choices.length)]];
    }
    if(model.type==='logic'){
      if(!['single','double','hold'].includes(options.gesture))
        return {kind:'invalid',message:'물리 키 누름 유형을 확인해야 합니다.'};
      steps=model.slots[options.gesture]?[model.slots[options.gesture]]:[];
    }
    // No nested Multi/other composites until original 7.6.1 permits them.
    if(steps.some(step=>step.kind!=='delay'&&COMPOSITE_TYPES.includes(step.type)))
      return {kind:'invalid',message:'복합 액션 중첩 지원 여부가 확인되지 않았습니다.'};
    return {kind:'composite',type:model.type,steps:copy(steps)};
  }
  function createMultiPauseGate(signal,{now=()=>Date.now(),setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id)}={}){
    let paused=false;
    const listeners=new Set();
    const notify=()=>{for(const fn of [...listeners])fn();};
    const check=()=>{if(signal?.aborted)throw Error('복합 동작이 취소되었습니다.');};
    const changed=ms=>new Promise(resolve=>{
      let timer,done=false;
      const finish=()=>{if(done)return;done=true;listeners.delete(finish);signal?.removeEventListener('abort',finish);if(timer!==undefined)clearTimer(timer);resolve();};
      listeners.add(finish);signal?.addEventListener('abort',finish,{once:true});
      if(ms!==undefined)timer=setTimer(finish,ms);
      if(signal?.aborted)finish();
    });
    const ready=async()=>{check();while(paused){await changed();check();}};
    const wait=async ms=>{
      let remaining=ms;
      while(remaining>0){
        await ready();check();if(paused)continue;
        const started=now();await changed(remaining);
        remaining=Math.max(0,remaining-Math.max(0,now()-started));check();
      }
      await ready();
    };
    return {get paused(){return paused;},pause(){if(!paused&&!signal?.aborted){paused=true;notify();}},resume(){if(paused&&!signal?.aborted){paused=false;notify();}},ready,wait};
  }
  async function runComposite(action,{execute,wait,signal,state=0,random,gesture,nextActionMs=0,onStep}={}){
    if(typeof execute!=='function'||typeof wait!=='function')throw new TypeError('execute and wait callbacks are required');
    const plan=planComposite(action,{state,random,gesture});
    if(plan.kind!=='composite')throw new Error(plan.message||'복합 동작 실행 불가');
    if(plan.type==='multi'&&action.settings?.rowDelays===true){
      for(let i=0;i<plan.steps.length;i++){
        const step=plan.steps[i];
        if(signal?.aborted)throw Error('복합 동작이 취소되었습니다.');
        if(step.kind==='delay')throw Error('잘못된 순차 동작 단계입니다.');
        onStep?.(i+1,plan.steps.length);
        const ms=multiMs(step.settings?.multiBeforeMs);
        if(ms)await wait(ms,signal);
        if(signal?.aborted)throw Error('복합 동작이 취소되었습니다.');
        await execute(step,signal);
      }
      const tail=multiMs(action.settings.multiTrailingMs);
      if(tail){if(signal?.aborted)throw Error('복합 동작이 취소되었습니다.');await wait(tail,signal);}
      if(signal?.aborted)throw Error('복합 동작이 취소되었습니다.');
      return plan.steps.length;
    }
    let progress=0;
    const total=plan.steps.filter(step=>step.kind!=='delay').length;
    const gap=Number.isInteger(nextActionMs)&&nextActionMs>=0&&nextActionMs<=1000?nextActionMs:0;
    for(let i=0;i<plan.steps.length;i++){
      const step=plan.steps[i],previous=plan.steps[i-1];
      if(signal?.aborted)throw new Error('복합 동작이 취소되었습니다.');
      // An explicit Delay step already represents a pause: don't silently
      // add the default next-action gap beside it.
      if(i>0&&gap>0&&step.kind!=='delay'&&previous.kind!=='delay')
        await wait(gap,signal);
      if(signal?.aborted)throw new Error('복합 동작이 취소되었습니다.');
      if(step.kind==='delay')await wait(step.ms,signal);
      else {onStep?.(++progress,total);await execute(step,signal);}
    }
    if(signal?.aborted)throw new Error('복합 동작이 취소되었습니다.');
    return plan.steps.length;
  }
  const CONTROL_MODES=['trigger','stack'];
  const ROTATION_KEYS=['left','right','holdLeft','holdRight'];
  function controlAction(binding,key){return binding&&!(binding.inactiveRotations||[]).includes(key)?binding[key]:null;}
  // Execution/SDK registration share the same explicit-action eligibility.
  // Legacy held assignments remain usable when heldEnabled was never enabled.
  function activeControlAction(binding,gesture){
    if(!binding)return null;
    const key=({'hold-left':'holdLeft','hold-right':'holdRight',up:'down'})[gesture]||gesture;
    if(key==='down')return binding.heldEnabled===true||binding.mode==='stack'?null:controlAction(binding,key);
    if(key==='left'||key==='right')return binding.mode==='stack'||binding.mode==='adjust'?null:controlAction(binding,key);
    if(key==='holdLeft'||key==='holdRight')return binding.heldEnabled===true&&binding.heldMode!=='trigger'?null:controlAction(binding,key);
    return null;
  }
  function assignControlAction(binding,key,action){
    binding[key]=action;
    binding.inactiveRotations=(binding.inactiveRotations||[]).filter(x=>x!==key);
  }
  function automaticControl(binding,held=false){
    const keys=held?['holdLeft','holdRight']:['left','right'];
    binding.inactiveRotations=[...new Set([...(binding.inactiveRotations||[]),...keys.filter(key=>binding[key])])];
    if(held){binding.heldMode='trigger';binding.heldAutoAssign=true;}
    else{binding.mode='trigger';binding.autoAssign=true;}
  }
  const ADJUST_TARGETS=['page','profile','volume','zoom','scroll','scroll-x','history','window','desktop','brightness'];
  function emptyBinding(){
    return {mode:'trigger',down:null,sideHold:null,left:null,right:null,holdLeft:null,holdRight:null,target:'page',heldEnabled:false,heldMode:'trigger',heldTarget:'profile',heldStep:1,heldReverseDirection:false,heldStack:['page','volume'],autoAssign:false,heldAutoAssign:true,inactiveRotations:[],
      stack:['page','volume'],stackIndex:0,step:1,reverseDirection:false};
  }
  function cleanBinding(value){
    const out=emptyBinding();
    if(!value||typeof value!=='object'||Array.isArray(value))return out;
    out.mode=CONTROL_MODES.includes(value.mode)?value.mode:'trigger';
    for(const key of ['down','sideHold','left','right','holdLeft','holdRight'])out[key]=cleanAction(value[key]);
    out.target=ADJUST_TARGETS.includes(value.target)?value.target:'page';
    out.autoAssign=value.autoAssign===true;
    out.heldAutoAssign=value.heldAutoAssign===true;
    out.heldEnabled=value.heldEnabled===true;
    out.heldMode=CONTROL_MODES.includes(value.heldMode)?value.heldMode:'trigger';
    out.inactiveRotations=Array.isArray(value.inactiveRotations)?[...new Set(value.inactiveRotations.filter(key=>ROTATION_KEYS.includes(key)))]:[];
    if(value.mode==='adjust')automaticControl(out);
    // Previous held-adjust mode ignored saved overrides only while enabled.
    if(value.heldMode==='adjust'||!CONTROL_MODES.includes(value.heldMode)){
      if(out.heldEnabled)automaticControl(out,true);
      else out.heldAutoAssign=true;
    }
    out.heldTarget=ADJUST_TARGETS.includes(value.heldTarget)?value.heldTarget:'profile';
    out.heldStep=[1,2,5,10].includes(value.heldStep)?value.heldStep:1;
    out.heldReverseDirection=value.heldReverseDirection===true;
    out.heldStack=Array.isArray(value.heldStack)?[...new Set(value.heldStack.filter(x=>ADJUST_TARGETS.includes(x)))].slice(0,3):['page','volume'];
    if(!out.heldStack.length)out.heldStack=['page','volume'];
    if(Array.isArray(value.stack)){
      out.stack=[...new Set(value.stack.filter(x=>ADJUST_TARGETS.includes(x)))].slice(0,3);
      if(!out.stack.length)out.stack=['page'];
    }
    out.stackIndex=Math.max(0,Math.min(out.stack.length-1,Number.isInteger(value.stackIndex)?value.stackIndex:0));
    out.step=[1,2,5,10].includes(value.step)?value.step:1;
    out.reverseDirection=value.reverseDirection===true;
    return out;
  }
  function emptyControls(pageCount){
    return {scopes:Array(5).fill('global'),global:Array.from({length:5},emptyBinding),
      pages:Array.from({length:pageCount},()=>Array.from({length:5},emptyBinding))};
  }
  function ensureControls(state){
    if(!state.controls)state.controls=emptyControls(state.pages.length);
    return state.controls;
  }
  function controlBinding(state,slot){
    if(slot<14||slot>18)return null;
    const controls=ensureControls(state),index=slot-14;
    return controls.scopes[index]==='page'
      ? controls.pages[state.page][index] : controls.global[index];
  }
  function changeControlScope(state,slot,scope){
    if(slot<14||slot>18||!['page','global'].includes(scope))return false;
    const controls=ensureControls(state),index=slot-14;
    if(controls.scopes[index]===scope)return true;
    if(scope==='page'){
      // Current page starts with the global binding; other pages retain
      // their own imported/previously edited entries.
      const local=controls.pages[state.page][index];
      if(!local?.down&&!local?.sideHold&&!local?.left&&!local?.right&&!local?.holdLeft&&!local?.holdRight&&local?.mode==='trigger')
        controls.pages[state.page][index]=cloneActionInstances(cleanBinding(controls.global[index]));
    }else{
      controls.global[index]=cloneActionInstances(cleanBinding(controls.pages[state.page][index]));
    }
    controls.scopes[index]=scope;
    return true;
  }
  // Side buttons have a closed navigation-only contract. Legacy assignments
  // remain stored but unsupported actions cannot be executed from these slots.
  const SIDE_NAV_LABELS=Object.freeze({
    first:'첫 페이지',previous:'이전 페이지',next:'다음 페이지',last:'마지막 페이지',goto:'선택 페이지',
    'profile-previous':'이전 프로필','profile-next':'다음 프로필','profile-select':'선택 프로필',
    'folder-target':'지정 폴더로 이동','folder-back':'상위 폴더로 이동','folder-root':'모든 폴더 나가기',
    home:'홈','pop-menu':'POP 메뉴',none:'동작 없음'
  });
  const INDICATOR_NAV_LABELS=Object.freeze(Object.fromEntries(
    ['none','first','previous','history-back','next','last','goto','profile-previous','profile-history','profile-next','profile-select','folder-back','folder-history','home','editor-open']
      .map(key=>[key,({'editor-open':'DeckForge 열기','history-back':'직전 페이지','profile-history':'직전 프로필','folder-history':'직전 덱폴더'})[key]||SIDE_NAV_LABELS[key]])));
  function indicatorConfig(action,gesture='down'){
    const raw=action?.settings?.[gesture==='hold'?'indicatorHold':'indicatorDown'];
    if(action?.type!=='indicator'||!raw||!Object.hasOwn(INDICATOR_NAV_LABELS,raw.navigation))return {navigation:'none'};
    return ['editor-open','history-back','profile-history','folder-history'].includes(raw.navigation)?{navigation:raw.navigation}:sideConfig({type:'side-nav',settings:raw});
  }
  const SIDE_HOLD_MS=650;
  function sideConfig(action){
    if(!action)return {navigation:'none'};
    const s=action.settings||{};
    if(action.type==='pop-menu')return {navigation:'pop-menu'};
    if(['previous','next'].includes(action.type))return {navigation:action.type};
    if(action.type==='goto')return {navigation:'goto',page:Number(s.page)};
    if(action.type==='profile')return s.profile==='previous'||s.profile==='next'
      ?{navigation:'profile-'+s.profile}:{navigation:'profile-select',profile:typeof s.profile==='string'?s.profile:''};
    if(action.type!=='side-nav'||s.navigation==='pop-menu'||!Object.hasOwn(SIDE_NAV_LABELS,s.navigation))return {navigation:'none'};
    const navigation=s.navigation;
    if(navigation==='goto')return {navigation,page:Number.isInteger(s.page)?s.page:-1};
    if(navigation==='profile-select')return {navigation,profile:typeof s.profile==='string'?s.profile:''};
    if(navigation==='folder-target'){
      const route=Array.isArray(s.route)&&s.route.length>=1&&s.route.length<=8&&s.route.every(x=>Array.isArray(x)&&x.length===2&&Number.isInteger(x[0])&&x[0]>=0&&x[0]<14&&Number.isInteger(x[1])&&x[1]>=0&&x[1]<10)?s.route.map(x=>x.slice()):[];
      return {navigation,rootPage:Number.isInteger(s.rootPage)?s.rootPage:-1,route};
    }
    return {navigation};
  }
  function makeSideAction(config){
    if(config.navigation==='pop-menu')return createAction('pop-menu');
    const action=createAction('side-nav');
    action.settings=sideConfig({type:'side-nav',settings:config});
    return action;
  }
  function sideActionConfig(binding,index,gesture='down'){
    if(gesture==='hold')return sideConfig(binding?.sideHold);
    if(!binding?.down)return {navigation:index===14?'first':'folder-back'};
    return sideConfig(binding.down);
  }
  function sideFolderTargets(state){
    const targets=[];
    function walk(row,rootPage,route,names){
      if(route.length>=8||targets.length>=1000)return;
      for(let slot=0;slot<14&&targets.length<1000;slot++){
        const folder=row?.[slot]||(!route.length?state.pinned?.[slot]:null);
        if(folder?.type!=='folder')continue;
        const name=(folder.title||'폴더')+' ('+(slot+1)+'번)';
        targets.push({rootPage,route:[...route,[slot,0]],label:['페이지 '+(rootPage+1),...names,name].join(' / ')});
        const pages=[folder.children,...(folder.pages||[])];
        pages.forEach((child,page)=>walk(child,rootPage,[...route,[slot,page]],[...names,name+' · '+(page+1)+'페이지']));
      }
    }
    state.pages.forEach((row,page)=>walk(row,page,[],[]));
    return targets;
  }
  function sideFolderNodes(state,config){
    const {rootPage,route}=config;
    if(!state.pages[rootPage]||!route?.length||route.length>8)return null;
    let row=state.pages[rootPage];const nodes=[];
    for(const [depth,[slot,page]] of route.entries()){
      const folder=row?.[slot]||(depth===0?state.pinned?.[slot]:null);
      if(folder?.type!=='folder'||page<0||page>(folder.pages?.length||0))return null;
      row=page===0?folder.children:folder.pages[page-1];
      if(!Array.isArray(row))return null;
      nodes.push({folder,slot,page});
    }
    return nodes;
  }
  function planSideNavigation(state,index,gesture='down'){
 if(index===13){if(gesture!=='hold')return null;const config=wideHoldConfig(state?.wideDisplay,state?.page);return config.navigation==='pop-menu'?{kind:'pop-menu'}:planNavigation(state,config);}
    if(index!==14&&index!==15)return null;
    return planNavigation(state,sideActionConfig(controlBinding(state,index),index,gesture));
  }
  function planIndicatorNavigation(state,index,gesture='down'){
    if(!Number.isInteger(index)||index<0||index>=13)return null;
    return planNavigation(state,sharedIndicatorConfig(state,visibleActions(state)[index],gesture));
  }
  // Dedicated, non-editable gesture contract for the page-number indicator.
  // Old indicatorDown/indicatorHold settings stay in profile data unchanged.
  const FIXED_INDICATOR_NAV=Object.freeze({
    single:Object.freeze({navigation:'home'}),
    double:Object.freeze({navigation:'history-back'}),
    hold:Object.freeze({navigation:'profile-history'})
  });
  function fixedIndicatorNavigation(gesture='single'){
    return FIXED_INDICATOR_NAV[gesture]||{navigation:'none'};
  }
  function planFixedIndicatorNavigation(state,index,gesture='single'){
    if(!Number.isInteger(index)||index<0||index>=13||
      visibleActions(state)?.[index]?.type!=='indicator')return null;
    return planNavigation(state,fixedIndicatorNavigation(gesture));
  }
  function planNavigation(state,config){
    const nav=config.navigation;
    const folder=activeFolder(state),page=folder?(folder.pageIndex||0):state.page,count=folder?folderPageCount(state):state.pages.length;
    if(nav==='none')return null;
    if(nav==='first'||nav==='previous'||nav==='next'||nav==='last'||nav==='goto'){
      const dest=nav==='first'?0:nav==='last'?count-1:nav==='previous'?Math.max(0,page-1):nav==='next'?Math.min(count-1,page+1):config.page;
      return Number.isInteger(dest)&&dest>=0&&dest<count?{kind:'page',page:dest}:{kind:'invalid',message:'대상 페이지가 존재하지 않습니다.'};
    }
    if(nav==='profile-previous'||nav==='profile-next')return {kind:'profile',profile:nav.slice(8)};
    if(nav==='profile-select')return state.profileNames?.some(x=>x.id===config.profile)?{kind:'profile',profile:config.profile}:{kind:'invalid',message:'대상 프로필이 존재하지 않습니다.'};
    if(nav==='folder-target')return sideFolderNodes(state,config)?{kind:nav,config}:{kind:'invalid',message:'대상 폴더가 존재하지 않습니다.'};
    return {kind:nav};
  }
  function applySideNavigation(state,outcome){
    if(!outcome||outcome.kind==='invalid')return false;
    if(outcome.kind==='page'){
      if(activeFolder(state))return changeFolderPage(state,outcome.page);
      if(!state.pages[outcome.page])return false;
      state.page=outcome.page;state.selected=null;return true;
    }
    if(outcome.kind==='profile'){
      const names=state.profileNames||[],pos=names.findIndex(x=>x.id===state.profileId);
      if(!names.length||pos<0)return false;
      const id=outcome.profile==='next'?names[(pos+1)%names.length].id:
        outcome.profile==='previous'?names[(pos-1+names.length)%names.length].id:outcome.profile;
      return switchProfile(state,id);
    }
    if(outcome.kind==='folder-back')return exitFolder(state);
    if(outcome.kind==='folder-root'||outcome.kind==='home'){
      state.folderPath=[];if(outcome.kind==='home')state.page=0;state.selected=null;return true;
    }
    if(outcome.kind==='folder-target'){
      // Validate every hop before mutating the active page or any folder.
      const nodes=sideFolderNodes(state,outcome.config);if(!nodes)return false;
      state.page=outcome.config.rootPage;
      for(const n of nodes)n.folder.pageIndex=n.page;
      state.folderPath=nodes.map(n=>n.slot);state.selected=null;return true;
    }
    return false;
  }
  // Runtime-only navigation history. Identity checks prevent returning to
  // unrelated pages or folders after deletion or replacement.
  function createPageVisitTracker(){
    let owner=null,profile=null,previousProfile=null,current=null,previous=null,lastFolder=null,previousFolder=null;
    function capture(state){
      const root=state.pages?.[state.page];
      if(!Array.isArray(root))return null;
      let row=root;const route=[],nodes=[];
      for(const [depth,slot] of (state.folderPath||[]).entries()){
        const folder=row[slot]||(depth===0?state.pinned?.[slot]:null);
        if(folder?.type!=='folder')return null;
        const page=folder.pageIndex||0;
        row=folderContents(folder);if(!Array.isArray(row))return null;
        route.push([slot,page]);nodes.push(folder);
      }
      return {rootPage:state.page,root,route,nodes,row};
    }
    const same=(a,b)=>!!a&&!!b&&a.rootPage===b.rootPage&&a.root===b.root&&a.row===b.row&&
      JSON.stringify(a.route)===JSON.stringify(b.route)&&a.nodes.length===b.nodes.length&&a.nodes.every((node,i)=>node===b.nodes[i]);
    const sameFolder=(a,b)=>!!a&&!!b&&a.root===b.root&&a.nodes.length===b.nodes.length&&a.nodes.every((node,i)=>node===b.nodes[i]);
    function observe(state){
      const next=capture(state);
      if(owner!==state||profile!==state.profileId){
        previousProfile=owner===state?profile:null;
        owner=state;profile=state.profileId;current=next;previous=null;
        lastFolder=next?.route.length?next:null;previousFolder=null;return;
      }
      if(!next){current=null;previous=null;lastFolder=null;previousFolder=null;return;}
      if(!same(current,next)){previous=current;current=next;}
      if(next.route.length){
        if(lastFolder&&!sameFolder(lastFolder,next))previousFolder=lastFolder;
        lastFolder=next;
      }
    }
    function restore(state,dest){
      if(!dest||state.pages?.[dest.rootPage]!==dest.root)return false;
      const nodes=dest.route.length?sideFolderNodes(state,{rootPage:dest.rootPage,route:dest.route}):[];
      if(!nodes||nodes.some((node,i)=>node.folder!==dest.nodes[i]))return false;
      const leaf=nodes[nodes.length-1];
      const row=leaf?(leaf.page===0?leaf.folder.children:leaf.folder.pages?.[leaf.page-1]):dest.root;
      if(row!==dest.row)return false;
      state.page=dest.rootPage;
      for(const node of nodes)node.folder.pageIndex=node.page;
      state.folderPath=dest.route.map(pair=>pair[0]);state.selected=null;
      observe(state);return true;
    }
    function returnPrevious(state,kind='history-back'){
      observe(state);
      if(kind==='profile-history'){
        if(!previousProfile||previousProfile===state.profileId||!switchProfile(state,previousProfile))return false;
        observe(state);return true;
      }
      if(kind==='folder-history'){
        const inside=!!current?.route.length,dest=inside?previousFolder:lastFolder;
        if(!dest||sameFolder(current,dest))return false;
        if(restore(state,dest))return true;
        if(inside)previousFolder=null;else lastFolder=null;
        return false;
      }
      if(!previous||!current||same(previous,current))return false;
      if(restore(state,previous))return true;
      previous=null;return false;
    }
    return {observe,returnPrevious};
  }
  function createSidePressTracker(){
    const pressed=new Map();
    return {has:index=>pressed.has(index),
      input(index,gesture,hasHold,context,now){
        if(gesture==='down'){
          if(pressed.has(index))return null;
          pressed.set(index,{hasHold,context,at:now,fired:false});
          return hasHold?'wait':'down';
        }
        const entry=pressed.get(index);if(!entry)return null;
        if(gesture==='up')pressed.delete(index);
        if(!entry.hasHold||entry.fired||entry.context!==context)return null;
        if(gesture==='timeout'){
          if(now-entry.at<SIDE_HOLD_MS)return null;
          entry.fired=true;return 'hold';
        }
        if(gesture==='up')return now-entry.at>=SIDE_HOLD_MS?'hold':'down';
        return null;
      },
      has(index){return pressed.has(index);},
      invalidate(){for(const entry of pressed.values())entry.fired=true;},
      clear(){pressed.clear();}
    };
  }
  const WIDE_CHOICES=['clock','datetime','stats','knobs'];
  const DEFAULT_WIDE=['clock','datetime','stats'];
  const WIDE_HOLD_NAVIGATIONS=Object.freeze(['none','first','goto','profile-select','profile-next','folder-root','home','pop-menu']);
function cleanWideHoldConfig(raw){
 if(raw?.navigation==='pop-menu')return {navigation:'pop-menu'};const config=sideConfig({type:'side-nav',settings:raw});
 return WIDE_HOLD_NAVIGATIONS.includes(config.navigation)?config:{navigation:'none'};
}
function wideHoldConfig(wideDisplay,page){
 const wide=cleanWideDisplay(wideDisplay);
 if(wide.holdScope!=='page')return wide.hold;
 const override=wide.holdByPage[String(page)];
 return override||wide.hold;
}
function isWideDisplayRelease(event){
 return !!event&&event.knob!==true&&(event.index===13||event.index===14)&&
  (event.pressed===false||(event.state!==undefined&&event.state!==null&&Number(event.state)===0));
}
function cleanWideDisplay(value){
    const selected=Array.isArray(value?.order)?value.order.filter(id=>WIDE_CHOICES.includes(id)):[];
    const order=[...new Set([...selected,...WIDE_CHOICES])];
    const enabled=Array.isArray(value?.enabled)?
      [...new Set(value.enabled.filter(id=>WIDE_CHOICES.includes(id)))]:[...DEFAULT_WIDE];
    if(!enabled.length)enabled.push('clock');
    const current=enabled.includes(value?.current)?value.current:order.find(id=>enabled.includes(id));
    const hold=cleanWideHoldConfig(value?.hold);
 const holdScope=value?.holdScope==='page'?'page':'global';
 const holdByPage={};
 if(value?.holdByPage&&typeof value.holdByPage==='object'&&!Array.isArray(value.holdByPage))for(const[key,config]of Object.entries(value.holdByPage)){if(!/^\d+$/.test(key))continue;holdByPage[key]=cleanWideHoldConfig(config);}
 return {order,enabled,current,hold,holdScope,holdByPage};
  }
  // Some layouts expose the right half of the double-width screen as slot 14.
  // Handle that slot only for the virtual wide-screen mode; leave all normal
  // physical key/action slot mapping unchanged.
  function isWideDisplayPress(event){
    // D200X input payload byte 0 is firmware state, not necessarily a
    // constant key kind. Only the reserved wide key index 13 (or its
    // unassigned right half 14) may advance this virtual display.
    const index=Number(event?.index);
    return (index===13||index===14) &&
      event?.knob!==true &&
      (event?.pressed===true||Number(event?.state)===1);
  }
  // Runtime-only lease. The editor owns the clock, page scope and owner validation.
  function createWideOverlayTracker(){
    let entry=null,serial=0;
    return {
      read(scope,ownerValid,now=Date.now()){
        return entry&&entry.scope===scope&&now<entry.expiresAt&&ownerValid(entry.owner)?entry:null;
      },
      offer(owner,scope,frame,durationMs,now=Date.now()){
        if(typeof owner!=='string'||!owner||typeof scope!=='string'||!frame||
          !Number.isInteger(durationMs)||durationMs<1000||durationMs>30000)return null;
        if(entry&&entry.scope===scope&&now<entry.expiresAt&&entry.owner!==owner)return null;
        entry={owner,scope,frame,expiresAt:now+durationMs,revision:++serial};return entry;
      },
      clear(owner){
        if(!entry||(owner!==undefined&&entry.owner!==owner))return false;
        entry=null;return true;
      }
    };
  }
  function cycleWideDisplay(state){
    const config=state.wideDisplay=cleanWideDisplay(state.wideDisplay);
    const modes=config.order.filter(id=>config.enabled.includes(id));
    config.current=modes[(modes.indexOf(config.current)+1)%modes.length];
    return config.current;
  }
  function blankPage(){return Array.from({length:19},()=>null);}
  function folderContents(action){
    if(!action||action.type!=='folder')return null;
    if(!Array.isArray(action.children))action.children=[];
    while(action.children.length<14)action.children.push(null);
    if(!Array.isArray(action.pages))action.pages=[];
    const current=Math.max(0,Math.min(action.pageIndex||0,action.pages.length));
    action.pageIndex=current;
    if(!current)return action.children;
    const page=action.pages[current-1];
    while(page.length<14)page.push(null);
    return page;
  }
  function folderPageCount(state){const folder=activeFolder(state);return folder?1+(folder.pages?.length||0):0;}
  function changeFolderPage(state,index){
    const folder=activeFolder(state);if(!folder)return false;
    const count=folderPageCount(state);
    folder.pageIndex=Math.max(0,Math.min(count-1,index));
    state.selected=null;return true;
  }
  // One index mapping for root/folder append, insert, move, duplicate and delete.
  // References denote the original destination, never the replacement at its old index.
  function editPageStructure(state,{op,index,to,folder=activeFolder(state),select=true}={}){
    if(!state||!Array.isArray(state.pages)||folder&&folder.type!=='folder')return false;
    const original=folder?[folder.children||[],...(folder.pages||[])]:state.pages;
    const count=original.length,current=folder?(folder.pageIndex||0):state.page;
    const indicatorTemplate=findIndicator(state),common=(state.indicatorCommon||indicatorTemplate)?indicatorCommon(state):null;
    if(!count)return false;
    const valid=i=>Number.isInteger(i)&&i>=0&&i<count;
    const order=Array.from({length:count},(_,i)=>({from:i}));
    let destination;
    if(op==='append'||op==='insert'||op==='duplicate'){
      if(count>=10)return false;
      if(op==='append'){destination=count;order.push({from:null});}
      else if(op==='insert'){
        if(!Number.isInteger(index)||index<0||index>count)return false;
        destination=index;order.splice(index,0,{from:null});
      }else{
        if(!valid(index))return false;
        destination=index+1;order.splice(destination,0,{from:index,duplicate:true});
      }
    }else if(op==='move'){
      if(!valid(index)||!valid(to)||index===to)return false;
      order.splice(to,0,order.splice(index,1)[0]);destination=to;
    }else if(op==='delete'){
      if(count<=1||!valid(index))return false;
      order.splice(index,1);destination=Math.min(index,count-2);
    }else return false;
    const destinations=new Map();
    order.forEach((entry,i)=>{if(entry.from!==null&&!entry.duplicate)destinations.set(entry.from,i);});
    const remap=value=>{
      const old=typeof value==='string'&&/^-?\d+$/.test(value)?Number(value):value;
      return valid(old)&&destinations.has(old)?destinations.get(old):-1;
    };
    const sameIndex=(value,mapped)=>Number.isInteger(value)?value===mapped:typeof value==='string'&&/^-?\d+$/.test(value)&&Number(value)===mapped;
    const update=(settings,key,mapped)=>sameIndex(settings[key],mapped)?settings:{...settings,[key]:mapped};
    // Absolute side-button routes must be repaired even when the edited folder
    // belongs to a different page (or is inherited from a pinned root slot).
    const absoluteRoute=settings=>{
      if(!folder)return update(settings,'rootPage',remap(settings.rootPage));
      if(!Number.isInteger(settings.rootPage)||!Array.isArray(settings.route))return settings;
      let row=state.pages[settings.rootPage];
      if(!row)return settings;
      for(const [depth,hop] of settings.route.entries()){
        if(!Array.isArray(hop)||hop.length!==2)break;
        const [slot,page]=hop,entry=row?.[slot]||(depth===0?state.pinned?.[slot]:null);
        if(entry?.type!=='folder')break;
        if(entry===folder){
          const mapped=remap(page);
          if(mapped<0)return update(settings,'rootPage',-1);
          if(mapped===page)return settings;
          const route=settings.route.map(x=>x.slice());route[depth][1]=mapped;
          return {...settings,route};
        }
        row=page===0?entry.children:entry.pages?.[page-1];
        if(!row)break;
      }
      return settings;
    };
    const mapArray=(list,fn)=>{
      if(!Array.isArray(list))return list;
      const result=list.map(fn);return result.some((x,i)=>x!==list[i])?result:list;
    };
    // Composite sub-actions share their containing deck's page namespace.
    // Do not traverse a nested folder for relative targets: it owns another list.
    const rewrite=(action,relative)=>{
      if(!action||typeof action!=='object'||action.kind==='delay')return action;
      let settings=action.settings||{};
      if(relative&&(action.type==='goto'||action.type==='side-nav'&&settings.navigation==='goto'))
        settings=update(settings,'page',remap(settings.page));
      if(action.type==='side-nav'&&settings.navigation==='folder-target')settings=absoluteRoute(settings);
      if(action.type==='indicator'&&relative){
        for(const [gesture,key] of [['down','indicatorDown'],['hold','indicatorHold']]){
          const config=indicatorConfig(action,gesture);
          if(config.navigation==='goto'){
            const mapped=remap(config.page);
            if(mapped!==config.page)settings={...settings,[key]:{...config,page:mapped}};
          }
        }
      }
      let next=settings!==action.settings&&action.settings?{...action,settings}:action;
      if(action.type==='folder')return next;
      const child=x=>rewrite(x,relative);
      const children=mapArray(action.children,child),sequences=mapArray(action.sequences,list=>mapArray(list,child));
      if(children!==action.children)next={...next,children};
      if(sequences!==action.sequences)next={...next,sequences};
      if(action.slots&&typeof action.slots==='object'){
        const slots={...action.slots};let changed=false;
        for(const key of ['single','double','hold'])if(Object.hasOwn(slots,key)){
          const value=child(slots[key]);if(value!==slots[key]){slots[key]=value;changed=true;}
        }
        if(changed)next={...next,slots};
      }
      return next;
    };
    const rows=order.map(entry=>{
      if(entry.from===null){const row=folder?Array(14).fill(null):blankPage();if(common?.autoAdd)placeIndicator(row,folder?null:state.pinned,indicatorTemplate);return row;}
      const row=mapArray(original[entry.from],action=>rewrite(action,true));
      // Duplicate action data, including nested folders; inherited pins stay shared.
      if(!entry.duplicate)return row;
      const duplicate=cloneActionInstances(row);if(common?.autoAdd)placeIndicator(duplicate,folder?null:state.pinned,indicatorTemplate);return duplicate;
    });
    const controls=state.controls;
    const rewriteBinding=binding=>{
      if(!binding)return binding;
      let next=binding;
      for(const key of ['down','sideHold','left','right','holdLeft','holdRight']){
        // Physical relative goto is context-dependent. Root edits preserve root
        // destinations; folder edits leave this shared numeric policy unchanged.
        const value=rewrite(binding[key],!folder);
        if(value!==binding[key])next={...next,[key]:value};
      }
      return next;
    };
    const emptyControlRow=()=>Array.from({length:5},emptyBinding);
    let nextControls=controls;
    if(controls||!folder){
      const source=controls||emptyControls(count);
      const global=mapArray(source.global,rewriteBinding);
      const pages=folder?mapArray(source.pages,row=>mapArray(row,rewriteBinding)):order.map(entry=>{
        if(entry.from===null)return emptyControlRow();
        const row=mapArray(source.pages?.[entry.from]||emptyControlRow(),rewriteBinding);
        return entry.duplicate?cloneActionInstances(row):row;
      });
      if(global!==source.global||pages!==source.pages||!controls)nextControls={...source,global,pages};
    }
    const pinned=folder?state.pinned:mapArray(state.pinned,action=>rewrite(action,true));
    if(folder){
      folder.children=rows[0];folder.pages=rows.slice(1);
      folder.pageIndex=select?destination:Math.max(0,remap(current));
    }else{
      state.pages=rows;
      state.page=select?destination:Math.max(0,remap(current));
      if(select)state.folderPath=[];
      state.pinned=pinned;
    }
    if(nextControls)state.controls=nextControls;
    if(common){
      if(!folder)for(const key of ['indicatorDown','indicatorHold'])if(common[key].navigation==='goto')common[key]={...common[key],page:remap(common[key].page)};
      state.indicatorCommon=common;
    }
    if(select)state.selected=null;
    return true;
  }
  function addFolderPage(state){
    const folder=activeFolder(state);return !!folder&&editPageStructure(state,{op:'append',folder});
  }
  function deleteFolderPage(state){
    const folder=activeFolder(state);return !!folder&&editPageStructure(state,{op:'delete',index:folder.pageIndex||0,folder});
  }
  function visibleActions(state){
    const actions=currentActions(state);
    if(!actions)return [];
    if((state.folderPath||[]).length)return actions;
    return actions.map((item,i)=>item||state.pinned?.[i]||null);
  }
  function indicatorRows(state,folder=activeFolder(state)){
    return folder?[folder.children||[],...(folder.pages||[])]:state.pages||[];
  }
  function findIndicator(state){
    const visit=rows=>{
      for(const row of rows)for(const item of (row||[]).slice(0,13)){
        if(item?.type==='indicator')return item;
        if(item?.type==='folder'){const found=visit([item.children,...(item.pages||[])]);if(found)return found;}
      }
      return null;
    };
    return state.pinned?.find(x=>x?.type==='indicator')||visit(state.pages||[]);
  }
  function indicatorCommon(state,item=null){
    const previous=state.indicatorCommon,source=item||findIndicator(state);
    const settings=previous||source?.settings||{};
    const pseudo={type:'indicator',settings};
    return {
      indicatorDown:indicatorConfig(pseudo,'down'),
      indicatorHold:indicatorConfig(pseudo,'hold'),
      indicatorNumberStyle:cleanTitleStyle(settings.indicatorNumberStyle,INDICATOR_NUMBER_STYLE),
      ...(settings.indicatorDownNumberStyle&&typeof settings.indicatorDownNumberStyle==='object'&&!Array.isArray(settings.indicatorDownNumberStyle)?{indicatorDownNumberStyle:cleanTitleStyle(settings.indicatorDownNumberStyle,cleanTitleStyle(settings.indicatorNumberStyle,INDICATOR_NUMBER_STYLE))}:{}),
      autoAdd:previous?previous.autoAdd===true:!!source
    };
  }
  function sharedIndicatorConfig(state,item,gesture='down'){
    if(item?.type!=='indicator')return {navigation:'none'};
    return indicatorConfig({type:'indicator',settings:indicatorCommon(state)},gesture);
  }
  function updateIndicatorCommon(state,item,patch){
    state.indicatorCommon=indicatorCommon({...state,indicatorCommon:{...indicatorCommon(state,item),...patch}});
    return state.indicatorCommon;
  }
  function placeIndicator(row,pins,template){
    if(row.slice(0,13).some(x=>x?.type==='indicator'))return 'existing';
    for(let i=0;i<13;i++)if(!row[i]&&!pins?.[i]){
      row[i]=copy(template||createAction('indicator'));return 'added';
    }
    return 'full';
  }
  function copyIndicatorDesign(target,source){
    // Retain the destination action/location and all non-appearance settings.
    target.title=source.title;
    target.titleStyle=copy(source.titleStyle||TITLE);
    if(source.icon)target.icon=copy(source.icon);else delete target.icon;
    target.settings??={};
    for(const key of ['keyPressIcons','keyBackgrounds','iconScales','iconPositions','indicatorDownTitle','indicatorDownTitleStyle']){
      if(source.settings?.[key]!==undefined)target.settings[key]=copy(source.settings[key]);else delete target.settings[key];
    }
  }
  // A bare page-number key must remain readable even with a dark chosen
  // foreground. Preserve saved colors, explicit visibility and artwork.
  function indicatorNumberDisplayStyle(style,background,hasArtwork=false){
    if(style?.visible===false||hasArtwork)return style;
    const rgb=value=>/^#[0-9a-fA-F]{6}$/.test(value||'')?[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)):null;
    const luminance=values=>values.map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4)
      .reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0);
    const contrast=(a,b)=>(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
    let base=rgb(background)||[8,9,12];
    if(style?.backgroundEnabled===true){
      const overlay=rgb(style.backgroundColor)||[0,0,0],alpha=Math.max(0,Math.min(100,style.backgroundOpacity??65))/100;
      base=base.map((v,i)=>v*(1-alpha)+overlay[i]*alpha);
    }
    const bg=luminance(base),foreground=luminance(rgb(style?.color)||[255,255,255]);
    if(contrast(bg,foreground)>=3)return style;
    const outline=style?.outlineWidth&&style.outlineWidth!=='none'&&rgb(style.outlineColor);
    if(outline&&contrast(bg,luminance(outline))>=3)return style;
    const outlineColor=contrast(bg,1)>=contrast(bg,0)?'#ffffff':'#000000';
    return {...(style||INDICATOR_NUMBER_STYLE),outlineColor,outlineWidth:'medium'};
  }
  function manageIndicators(state,op,item=null,folder=activeFolder(state)){
    const rows=indicatorRows(state,folder),pins=folder?null:state.pinned;
    const result={added:0,existing:0,full:0,removed:0};
    if(op==='add'){
      updateIndicatorCommon(state,item,{autoAdd:true});
      for(const row of rows)result[placeIndicator(row,pins,item)]++;
    }else if(op==='design'){
      result.updated=0;
      if(item?.type!=='indicator')return result;
      const design=copy(item);
      for(const row of rows)for(let i=0;i<13;i++)if(row[i]?.type==='indicator'){
        if(row[i]!==item)copyIndicatorDesign(row[i],design);
        result.updated++;
      }
    }else if(op==='remove'){
      updateIndicatorCommon(state,item,{autoAdd:false});
      for(const row of rows)for(let i=0;i<13;i++)if(row[i]?.type==='indicator'){row[i]=null;result.removed++;}
    }
    return result;
  }
  function migrateIndicators(state,value){
    const first=findIndicator(state);
    if(value?.indicatorCommon||first)state.indicatorCommon=indicatorCommon({...state,indicatorCommon:value?.indicatorCommon||null},first);
    // Legacy pins are materialized in the exact slots where they used to show.
    // Never overwrite a page-local item; don't manufacture additional indicators.
    for(let i=0;i<13;i++){
      const pin=state.pinned?.[i];
      if(pin?.type!=='indicator')continue;
      for(const row of state.pages)if(!row[i])row[i]=copy(pin);
      state.pinned[i]=null;
    }
  }
  function indicatorPinState(state,index){
    if(state.folderPath?.length||!Number.isInteger(index)||index<0||index>=13)return {checked:false,blocked:true};
    const local=state.pages?.[state.page]?.[index],pinned=state.pinned?.[index];
    const shared=pinned?.type==='indicator'&&(!local||local.type==='indicator'&&JSON.stringify(local)===JSON.stringify(pinned));
    return {checked:!!shared,blocked:!!pinned&&!shared};
  }
  function setIndicatorPinned(state,index,enabled){
    const info=indicatorPinState(state,index),row=state.pages?.[state.page];
    if(info.blocked||!row)return false;
    const item=row[index]||state.pinned?.[index];
    if(item?.type!=='indicator')return false;
    if(!Array.isArray(state.pinned))state.pinned=Array(14).fill(null);
    if(enabled){
      // Canonical shared indicator, never overwrite another occupied page slot.
      state.pinned[index]=copy(item);row[index]=null;
    }else if(info.checked){
      if(!row[index])row[index]=copy(item);
      state.pinned[index]=null;
    }
    return true;
  }
  function togglePinned(state,index){
    if((state.folderPath||[]).length||!Number.isInteger(index)||index<0||index>=14)return false;
    if(!Array.isArray(state.pinned))state.pinned=Array.from({length:14},()=>null);
    if(visibleActions(state)[index]?.type==='indicator')return false;
    if(state.pinned[index]){state.pinned[index]=null;return true;}
    const item=state.pages?.[state.page]?.[index];
    if(!item)return false;
    // Pinning currently retains the original local action as an override.
    // The newly created inherited action is a separate saved instance.
    state.pinned[index]=cloneActionInstances(cleanAction(item));
    return true;
  }
  function currentActions(state){
    let actions=state.pages?.[state.page];
    if(!actions)return null;
    for(const [depth,index] of (state.folderPath||[]).entries()){
      actions=folderContents(actions[index]||(depth===0?state.pinned?.[index]:null));
      if(!actions)return null;
    }
    return actions;
  }
  function activeFolder(state){
    let actions=state.pages?.[state.page],folder=null;
    for(const [depth,index] of (state.folderPath||[]).entries()){
      folder=actions?.[index]||(depth===0?state.pinned?.[index]:null);
      if(folder?.type!=='folder')return null;
      actions=folderContents(folder);
    }
    return folder;
  }
  function enterFolder(state,index){
    if(!Number.isInteger(index)||index<0||index>=14||(state.folderPath||[]).length>=8)return false;
    const action=visibleActions(state)?.[index];
    if(action?.type!=='folder')return false;
    state.folderPath=[...(state.folderPath||[]),index];state.selected=null;
    return true;
  }
  function exitFolder(state){
    if(!(state.folderPath||[]).length)return false;
    state.folderPath.pop();state.selected=null;return true;
  }

  function migrateState(value){
    const state={pages:[blankPage()],page:0,selected:null,controls:emptyControls(1),folderPath:[],pinned:Array.from({length:14},()=>null),wideDisplay:cleanWideDisplay(value?.wideDisplay)};
    // Legacy single-profile storage gains metadata but never loses its pages.
    if(!value||typeof value!=='object'||!Array.isArray(value.pages)||!value.pages.length){
      initProfiles(state,value);return normalizeInstanceIds(state);
    }

    state.pages=value.pages.slice(0,128).map(raw=>{
      const page=blankPage();
      if(Array.isArray(raw))for(let i=0;i<Math.min(19,raw.length);i++)
        page[i]=cleanAction(raw[i]);
      return page;
    });
    const index=Number(value.page);
    state.page=Number.isInteger(index)?Math.max(0,Math.min(state.pages.length-1,index)):0;
    state.selected=Number.isInteger(value.selected)&&value.selected>=0&&value.selected<19?value.selected:null;
    state.controls=emptyControls(state.pages.length);
    if(value.controls && typeof value.controls==='object'){
      const c=value.controls;
      state.controls.scopes=state.controls.scopes.map((_,i)=>c.scopes?.[i]==='page'?'page':'global');
      state.controls.global=state.controls.global.map((_,i)=>cleanBinding(c.global?.[i]));
      state.controls.pages=state.controls.pages.map((row,p)=>row.map((_,i)=>cleanBinding(c.pages?.[p]?.[i])));
    } else {
      // Old projects assigned a single action to each physical control on
      // each page. Keep these assignments instead of silently dropping them.
      for(let i=0;i<5;i++){
        const legacy=state.pages.map(row=>row[14+i]).filter(Boolean).map(legacyActionSignature);
        // A single assigned legacy knob remains global across otherwise empty pages.
        // Conflicting nonempty per-page assignments must remain page-specific.
        if(new Set(legacy).size>1)state.controls.scopes[i]='page';
        const source=state.pages.find(row=>row[14+i])?.[14+i]||null;
        state.controls.global[i].down=cleanAction(source);
        // Legacy knobs interpreted previous/next as bidirectional page rotation.
        // Migrate that behavior rather than silently removing it.
        if(i>=2&&['previous','next'].includes(source?.type)){
          state.controls.global[i].mode='adjust';
          state.controls.global[i].target='page';
        }
        for(let p=0;p<state.pages.length;p++){
          const local=state.controls.pages[p][i];
          local.down=cleanAction(state.pages[p][14+i]);
          if(i>=2&&['previous','next'].includes(local.down?.type)){
            local.mode='adjust';local.target='page';
          }
        }
      }
    }
    state.pinned=Array.from({length:14},(_,i)=>cleanAction(value.pinned?.[i]));
    migrateIndicators(state,value);
    state.folderPath=[];
    if(Array.isArray(value.folderPath)){
      for(const entry of value.folderPath.slice(0,8)){
        if(!Number.isInteger(entry)||entry<0||entry>=14||visibleActions(state)?.[entry]?.type!=='folder')break;
        state.folderPath.push(entry);
      }
    }
    normalizeSharedPopMenu(state,value);
    initProfiles(state,value);
    return normalizeInstanceIds(state);
  }
  // Only inactive profiles are stored as snapshots. The active one uses the
  // existing top-level pages/page/controls fields, avoiding doubled icon data.
  function profileSnapshot(state){
    return {pages:copy(state.pages),page:state.page,controls:copy(state.controls),
      folderPath:copy(state.folderPath||[]),pinned:copy(state.pinned||Array(14).fill(null)),wideDisplay:cleanWideDisplay(state.wideDisplay),...(state.indicatorCommon?{indicatorCommon:copy(state.indicatorCommon)}:{}),...(state.sharedPopMenu?{sharedPopMenu:copy(state.sharedPopMenu)}:{}),...(state.legacyPopMenuConflicts?.length?{legacyPopMenuConflicts:copy(state.legacyPopMenuConflicts)}:{})};
  }
  function initProfiles(state,value){
    const source=Array.isArray(value?.profileNames)?value.profileNames:null;
    state.profileNames=source?source.slice(0,50).filter(p=>p&&typeof p.id==='string'&&typeof p.name==='string')
      .map(p=>({id:p.id.slice(0,40),name:p.name.slice(0,80),
        appPath:typeof p.appPath==='string'&&p.appPath.length<=1024?p.appPath:'',
        smartEnabled:p.smartEnabled===true||(p.smartEnabled===undefined&&value?.smartProfilesEnabled===true&&!!p.appPath),
        ...(cleanFusionScope(p.fusionScope)?{fusionScope:cleanFusionScope(p.fusionScope)}:{})})):[];
    const seen=new Set();
    state.profileNames=state.profileNames.filter(p=>p.id&& !seen.has(p.id)&&seen.add(p.id));
    if(!state.profileNames.length)state.profileNames=[{id:'default',name:'기본 프로필'}];
    state.profileId=state.profileNames.some(p=>p.id===value?.profileId)?value.profileId:state.profileNames[0].id;
    const inactive=Array.isArray(value?.inactiveProfiles)?value.inactiveProfiles:[];
    state.inactiveProfiles=state.profileNames.filter(p=>p.id!==state.profileId).map(p=>{
      const source=inactive.find(s=>s?.id===p.id);
      const clean=migrateState(source&&Array.isArray(source.pages)?source:{pages:[blankPage()]});
      return {id:p.id,...profileSnapshot(clean)};
    });
    state.profileSeq=Math.max(state.profileNames.length,Number.isInteger(value?.profileSeq)?value.profileSeq:1);
    state.smartProfilesEnabled=value?.smartProfilesEnabled===true;
    initProfileTemplates(state,value);
  }
  function switchProfile(state,id){
    if(!state.profileNames?.some(p=>p.id===id))return false;
    if(state.profileId===id)return true;
    const next=state.inactiveProfiles.find(p=>p.id===id);
    if(!next)return false;
    const old={id:state.profileId,...profileSnapshot(state)};
    state.inactiveProfiles=state.inactiveProfiles.filter(p=>p.id!==id);
    state.inactiveProfiles.push(old);
    const clean=migrateState(next);
    state.pages=clean.pages;state.page=clean.page;state.controls=clean.controls;
    for(const key of ['sharedPopMenu','legacyPopMenuConflicts'])if(clean[key])state[key]=clean[key];else delete state[key];
    if(clean.indicatorCommon)state.indicatorCommon=clean.indicatorCommon;else delete state.indicatorCommon;
    state.folderPath=clean.folderPath;state.pinned=clean.pinned;state.wideDisplay=cleanWideDisplay(next.wideDisplay);state.selected=null;state.profileId=id;
    return true;
  }
  function createProfile(state,name,duplicate=false,sourceId=state.profileId){
    if((state.profileNames||[]).length>=50)return null;
    const label=String(name||'새 프로필').trim().slice(0,80)||'새 프로필';
    let id;
    do{id='profile-'+(++state.profileSeq);}while(state.profileNames.some(p=>p.id===id));
    state.profileNames.push({id,name:label,appPath:'',smartEnabled:false});
    const original=sourceId===state.profileId?profileSnapshot(state):state.inactiveProfiles.find(p=>p.id===sourceId);
    const source=duplicate&&original?cloneActionInstances(profileSnapshot(original)):profileSnapshot(migrateState(null));
    state.inactiveProfiles.push({id,...source});
    return id;
  }
  function renameProfile(state,id,name){
    const record=state.profileNames?.find(p=>p.id===id);
    if(!record||!String(name||'').trim())return false;
    record.name=String(name).trim().slice(0,80);return true;
  }
  function exportSingleProfile(state,id){
    const profile=state?.profileNames?.find(p=>p.id===id);
    if(!profile)throw Error('내보낼 프로필을 찾지 못했습니다.');
    const snapshot=id===state.profileId?profileSnapshot(state):
      state.inactiveProfiles?.find(p=>p.id===id);
    if(!snapshot||!Array.isArray(snapshot.pages)||!snapshot.pages.length)
      throw Error('프로필의 페이지 데이터를 찾지 못했습니다.');
    const data={
      format:'d200x-single-profile-v1',
      profile:{id:profile.id,name:profile.name,appPath:profile.appPath||'',
        smartEnabled:profile.smartEnabled===true,...(cleanFusionScope(profile.fusionScope)?{fusionScope:cleanFusionScope(profile.fusionScope)}:{})},
      snapshot:profileSnapshot(snapshot)
    };
    return data;
  }
  function importSingleProfile(state,payload,name,overwriteId=null){
    if(!state||!Array.isArray(state.profileNames)||!Array.isArray(state.inactiveProfiles))
      throw Error('현재 프로필 데이터를 확인할 수 없습니다.');
    if(payload?.format!=='d200x-single-profile-v1'||!payload.profile||typeof payload.profile!=='object')
      throw Error('지원하지 않는 프로필 JSON 형식입니다.');
    if(!payload.snapshot||!Array.isArray(payload.snapshot.pages)||!payload.snapshot.controls||!Array.isArray(payload.snapshot.pinned))
      throw Error('프로필 JSON의 페이지 또는 버튼 설정이 올바르지 않습니다.');
    if(payload.snapshot.pages.length<1||payload.snapshot.pages.length>128||
      payload.snapshot.pages.some(row=>!Array.isArray(row)||row.length>19))
      throw Error('프로필 페이지 수 또는 버튼 데이터가 올바르지 않습니다.');
    const label=templateName(name);
    const duplicate=state.profileNames.filter(p=>sameName(p.name,label));
    if(duplicate.length>1)throw Error('같은 이름의 프로필이 여러 개 있습니다. 먼저 이름을 구분하세요.');
    const existing=duplicate[0];
    if(existing&&existing.id!==overwriteId)throw Error('같은 이름의 프로필이 이미 있습니다.');
    if(overwriteId!==null&&existing?.id!==overwriteId)throw Error('덮어쓸 프로필이 변경되었습니다.');
    if(!existing&&state.profileNames.length>=50)throw Error('프로필은 최대 50개입니다.');
    const source=templateSnapshot(payload.snapshot);
    const clean=cloneActionInstances(profileSnapshot(migrateState(source)));
    const sourceProfile=payload.profile;
    const appPath=typeof sourceProfile.appPath==='string'?sourceProfile.appPath:'';
    if(appPath&&(appPath.length>1024||!/^([A-Za-z]:\\)/.test(appPath)||!appPath.toLowerCase().endsWith('.exe')))
      throw Error('가져올 프로필의 연결 프로그램 경로가 올바르지 않습니다.');
    const fusionScope=cleanFusionScope(sourceProfile.fusionScope);
    if(sourceProfile.fusionScope&&!fusionScope)throw Error('가져올 프로필의 Fusion 연결 정보가 올바르지 않습니다.');
    if(fusionScope&&state.profileNames.some(p=>p.id!==existing?.id&&p.fusionScope?.workspace===fusionScope.workspace&&
      (p.fusionScope?.tab||'')===(fusionScope.tab||'')))
      throw Error('같은 Fusion 작업영역 또는 탭에 이미 연결된 프로필이 있습니다.');
    const id=existing?.id||createProfile(state,label);
    if(!id)throw Error('새 프로필을 만들 수 없습니다.');
    const record=state.profileNames.find(p=>p.id===id);
    record.appPath=appPath;
    record.smartEnabled=sourceProfile.smartEnabled===true;
    if(fusionScope)record.fusionScope=fusionScope;else delete record.fusionScope;
    state.smartProfilesEnabled=state.profileNames.some(p=>p.smartEnabled);
    const snapshot={id,...clean,page:0,folderPath:[]};
    if(id===state.profileId){
      const {id:unused,...active}=snapshot;Object.assign(state,active);if(!active.indicatorCommon)delete state.indicatorCommon;for(const key of ['sharedPopMenu','legacyPopMenuConflicts'])if(!active[key])delete state[key];state.selected=null;
    }else{
      const index=state.inactiveProfiles.findIndex(p=>p.id===id);
      if(index<0)state.inactiveProfiles.push(snapshot);else state.inactiveProfiles[index]=snapshot;
    }
    return id;
  }
  // Independent, local whole-profile snapshots. Reuse never activates a profile.
  const TEMPLATE_LIMIT=50;
  function templateName(value){
    if(typeof value!=='string'||!value.trim()||value.trim().length>80||/[\x00-\x1f\x7f]/.test(value))throw Error('이름은 1~80자로 입력하세요.');
    return value.trim();
  }
  function sameName(a,b){return a.trim().toLowerCase()===b.trim().toLowerCase();}
  function templateSnapshot(value){
    if(!value||!Array.isArray(value.pages)||value.pages.length<1||value.pages.length>128||
      value.pages.some(row=>!Array.isArray(row)||row.length>19)||!value.controls||!Array.isArray(value.pinned))
      throw Error('템플릿 프로필 데이터가 올바르지 않습니다.');
    const snapshot=profileSnapshot(value);
    snapshot.page=0;snapshot.folderPath=[];
    return snapshot;
  }
  function initProfileTemplates(state,value){
    const list=value?.profileTemplates;
    if(list===undefined){state.profileTemplates=[];state.profileTemplateSeq=0;return;}
    if(!Array.isArray(list)||list.length>TEMPLATE_LIMIT)throw Error('템플릿 목록을 읽을 수 없습니다.');
    const ids=new Set(),names=new Set();
    state.profileTemplates=list.map(t=>{
      if(!t||typeof t.id!=='string'||!/^template-[1-9]\d{0,14}$/.test(t.id)||ids.has(t.id))throw Error('템플릿 식별자가 올바르지 않습니다.');
      const name=templateName(t.name),key=name.toLowerCase();
      if(names.has(key))throw Error('중복된 템플릿 이름입니다.');
      ids.add(t.id);names.add(key);
      return {id:t.id,name,snapshot:templateSnapshot(t.snapshot)};
    });
    const maximum=Math.max(0,...state.profileTemplates.map(t=>Number(t.id.slice(9))));
    state.profileTemplateSeq=Math.max(maximum,Number.isSafeInteger(value.profileTemplateSeq)&&value.profileTemplateSeq>=0?value.profileTemplateSeq:0);
  }
  function templateFork(state){
    return {...state,profileNames:state.profileNames.slice(),inactiveProfiles:state.inactiveProfiles.slice(),profileTemplates:(state.profileTemplates||[]).slice()};
  }
  function getTemplate(state,id){
    const t=state.profileTemplates?.find(x=>x.id===id);
    if(!t)throw Error('템플릿을 찾지 못했습니다.');
    return t;
  }
  function findProfileTemplate(state,name){
    const label=templateName(name),t=state.profileTemplates?.find(x=>sameName(x.name,label));
    if(!t)throw Error('해당 템플릿이 없습니다.');
    return t;
  }
  function saveProfileTemplate(state,sourceId,name){
    const label=templateName(name),list=state.profileTemplates||[];
    if(list.length>=TEMPLATE_LIMIT)throw Error('템플릿은 최대 50개입니다.');
    if(list.some(t=>sameName(t.name,label)))throw Error('같은 이름의 템플릿이 이미 있습니다.');
    const snapshot=templateSnapshot(exportSingleProfile(state,sourceId).snapshot),next=templateFork(state);
    const seq=(Number.isSafeInteger(state.profileTemplateSeq)?state.profileTemplateSeq:0)+1;
    if(!Number.isSafeInteger(seq)||seq>999999999999999)throw Error('템플릿 식별자 한도에 도달했습니다.');
    const id='template-'+seq;
    if(list.some(t=>t.id===id))throw Error('템플릿 식별자가 중복되었습니다.');
    const template={id,name:label,snapshot};
    next.profileTemplateSeq=seq;next.profileTemplates.push(template);
    return {next,template};
  }
  function renameProfileTemplate(state,id,name){
    const old=getTemplate(state,id),label=templateName(name);
    if(state.profileTemplates.some(t=>t.id!==id&&sameName(t.name,label)))throw Error('같은 이름의 템플릿이 이미 있습니다.');
    const next=templateFork(state);
    next.profileTemplates=next.profileTemplates.map(t=>t.id===id?{...old,name:label}:t);
    return next;
  }
  function deleteProfileTemplate(state,id){
    getTemplate(state,id);
    const next=templateFork(state);
    next.profileTemplates=next.profileTemplates.filter(t=>t.id!==id);
    return next;
  }
  function applyProfileTemplate(state,id,name){
    const template=getTemplate(state,id),label=templateName(name);
    if(state.profileNames.some(p=>sameName(p.name,label)))throw Error('같은 이름의 프로필이 이미 있습니다.');
    const clean=cloneActionInstances(profileSnapshot(migrateState(templateSnapshot(template.snapshot))));
    // Preserve explicit linked profile IDs as ordinary duplication does.
    const next=templateFork(state),createdProfileId=createProfile(next,label);
    if(!createdProfileId)throw Error('프로필은 최대 50개입니다.');
    next.inactiveProfiles[next.inactiveProfiles.findIndex(p=>p.id===createdProfileId)]={id:createdProfileId,...clean,page:0,folderPath:[]};
    return {next,createdProfileId,template};
  }
  function setProfileApp(state,id,appPath){
    const profile=state.profileNames?.find(p=>p.id===id);
    if(!profile||typeof appPath!=='string'||appPath.length>1024)return false;
    if(appPath&&(!/^[A-Za-z]:/.test(appPath)||appPath.charCodeAt(2)!==92||!appPath.toLowerCase().endsWith('.exe')))return false;
    profile.appPath=appPath;return true;
  }
  function cleanFusionScope(value){
    const valid=v=>typeof v==='string'&&/^[A-Za-z0-9._-]{1,180}$/.test(v);
    if(!value||!valid(value.workspace)||(value.tab!==undefined&&!valid(value.tab)))return null;
    return {workspace:value.workspace,...(value.tab?{tab:value.tab}:{})};
  }
  function setProfileFusionScope(state,id,scope){
    const profile=state.profileNames?.find(p=>p.id===id);
    if(!profile)return false;
    if(scope===null){delete profile.fusionScope;return true;}
    const clean=cleanFusionScope(scope);
    if(!clean||state.profileNames.some(p=>p.id!==id&&p.fusionScope?.workspace===clean.workspace&&
      (p.fusionScope?.tab||'')===(clean.tab||'')))return false;
    profile.fusionScope=clean;profile.smartEnabled=true;state.smartProfilesEnabled=true;return true;
  }
  function matchFusionProfile(state,fusion){
    if(!state?.smartProfilesEnabled||fusion?.status!=='ready'||!fusion.workspace)return null;
    const profiles=state.profileNames.filter(p=>p.smartEnabled&&p.fusionScope?.workspace===fusion.workspace);
    // A specific toolbar tab takes precedence over a workspace-wide rule.
    return profiles.find(p=>p.fusionScope.tab&&p.fusionScope.tab===fusion.tab)?.id||
      profiles.find(p=>!p.fusionScope.tab)?.id||null;
  }
  function createSmartProfileTracker(){
    let candidate=null,count=0,last=null,lastFusionPid=null;
    return {
      observe(state,context){
        if(!state?.smartProfilesEnabled||!context?.appPath||!Number.isInteger(context.pid))return null;
        const fusion=context.fusion;
        if(fusion?.status==='unavailable'||(fusion?.status==='ready'&&!fusion.workspace)||
          (!fusion&&context.pid===lastFusionPid)) {candidate=null;count=0;return null;}
        if(fusion?.status==='ready')lastFusionPid=context.pid;
        else lastFusionPid=null;
        const matched=matchFusionProfile(state,fusion)||matchForegroundProfile(state,context.appPath);
        const active=state.profileNames.find(p=>p.id===state.profileId);
        const fallback=state.profileNames.find(p=>p.id==='default')?.id||state.profileNames[0]?.id;
        const target=matched||(active?.smartEnabled?fallback:null);
        // The context signature ignores the active command: a command in
        // progress must not constantly reset the user's selected profile.
        const key=JSON.stringify([context.pid,context.appPath.toLowerCase(),fusion?.workspace||'',fusion?.tab||'',matched||'']);
        if(candidate!==key){candidate=key;count=1;return null;}
        if(++count<2||last===key)return null;
        last=key;
        return target&&target!==state.profileId?target:null;
      },
      reset(){candidate=null;count=0;last=null;lastFusionPid=null;}
    };
  }
  function matchForegroundProfile(state,appPath){
    if(!state?.smartProfilesEnabled||typeof appPath!=='string'||!appPath)return null;
    const normalized=appPath.replaceAll('/',String.fromCharCode(92)).toLowerCase();
    return state.profileNames.find(p=>p.smartEnabled&&!p.fusionScope&&p.appPath&&p.appPath.replaceAll('/',String.fromCharCode(92)).toLowerCase()===normalized)?.id||null;
  }
  function deleteProfile(state,id){
    if(!state.profileNames?.some(p=>p.id===id)||state.profileNames.length<=1)return false;
    if(state.profileId===id){
      const fallback=state.profileNames.find(p=>p.id!==id);
      if(!switchProfile(state,fallback.id))return false;
    }
    state.profileNames=state.profileNames.filter(p=>p.id!==id);
    state.inactiveProfiles=state.inactiveProfiles.filter(p=>p.id!==id);
    return true;
  }
  // Hardware indices: 0..13 screen keys; 15/16 physical buttons;
  // 17..19 rotary encoders. Editor stores them in slots 0..18.
  function previewHardwareEvent(slot,gesture='down'){
    if(!Number.isInteger(slot)||slot<0||slot>18)return null;
    const knob=slot>=16;
    const state=knob?({down:1,left:2,right:3,'hold-left':4,'hold-right':5})[gesture]:(gesture==='down'?1:null);
    if(!state)return null;
    return {kind:knob?2:1,index:slot<14?slot:slot+1,state,pressed:gesture==='down'};
  }
  function physicalSlot(event){
    if (!event) return null;
    const index=Number(event.index);
    if(!Number.isInteger(index))return null;
    if(index>=17&&index<=19)return index-1;
    if(Number(event.kind)!==1)return null;
    if(index>=0&&index<=13)return index;
    if(index===15)return 14;
    if(index===16)return 15;
    return null;
  }
  function hardwareGesture(event){
    if(!event)return null;
    const index=Number(event.index);
    if(index>=17&&index<=19){
      // 'pressed' is true only for the knob's down event; left/right
      // rotations carry state 2/3 and should execute on every tick.
      return ({0:'up',1:'down',2:'left',3:'right',4:'hold-left',5:'hold-right'})[Number(event.state)]||null;
    }
    if(Number(event.kind)!==1)return null;
    return event.pressed===true?'down':event.pressed===false?'up':null;
  }
  // Alias both wide halves ONLY for the unoccupied reserved folder-back key.
  function folderWideBackEvent(state,event){
    if(!(state?.folderPath||[]).length||currentActions(state)?.[13]||!isWideDisplayPress(event))return event;
    return {...event,index:13,kind:1,state:1,pressed:true};
  }
  function resolveHardwareEvent(state,event){
    if(!state||!Array.isArray(state.pages)||!Number.isInteger(state.page))return null;
    event=folderWideBackEvent(state,event);
    const index=physicalSlot(event),gesture=hardwareGesture(event);
    if(index===null||!gesture)return null;
    const knob=index>=16;
    const binding=index>=14?controlBinding(state,index):null;
    const action=index<14?visibleActions(state)?.[index]:knob?activeControlAction(binding,gesture):(binding?.down||null);
    return {index,gesture,knob,binding,
      action:action&&validId(action.type)?action:null};
  }
  // Runtime state belongs to a configured action location, not merely a slot.
  // Profile-global controls and pinned root keys deliberately share across pages.
  function runtimeActionKey(state,index,gesture='down'){
    const profile=state.profileId;
    if(index>=14){
      const scope=state.controls?.scopes?.[index-14]==='global'?'global':state.page;
      return JSON.stringify([profile,'control',scope,index,gesture]);
    }
    const path=state.folderPath||[];
    if(!path.length&&!state.pages?.[state.page]?.[index]&&state.pinned?.[index])
      return JSON.stringify([profile,'pinned',index,gesture]);
    let row=state.pages?.[state.page],route=[],root=state.page;
    for(const [depth,slot] of path.entries()){
      const local=row?.[slot],folder=local||(depth===0?state.pinned?.[slot]:null);
      if(folder?.type!=='folder')break;
      if(depth===0&&!local)root='pinned';
      const fp=folder.pageIndex||0;route.push([slot,fp]);
      row=fp===0?folder.children:folder.pages?.[fp-1];
    }
    return JSON.stringify([profile,'key',root,route,index,gesture]);
  }
  function resolveKeyPress(state,event){
    const resolved=resolveHardwareEvent(state,event);
    return resolved?.gesture==='down'&&resolved.action?{index:resolved.index,action:resolved.action}:null;
  }
  function planAdjustment(target,direction,step,page,pageCount,includeCount=false){
    const count=[1,2,5,10].includes(step)?step:1;
    if(target==='profile')return {kind:'profile',profile:direction<0?'previous':'next'};
    if(target==='page')return {kind:'page',page:Math.max(0,Math.min(pageCount-1,page+direction*count))};
    if(target==='scroll'||target==='scroll-x')return {kind:'scroll',axis:target==='scroll'?'vertical':'horizontal',direction,
      ...(includeCount||count!==1?{count}:{})};
    if(target==='history')return {kind:'edit-history',operation:direction<0?'undo':'redo',count};
    if(target==='window'||target==='desktop')return {kind:'windows-switch',target,direction,count};
    if(target==='brightness')return {kind:'device-brightness',direction,count};
    return {kind:'adjust',target,direction,...(includeCount||count!==1?{count}:{})};
  }
  function planHardwareEvent(state,event,activeStack=0){
    const resolved=resolveHardwareEvent(state,event);
    if(!resolved||resolved.gesture==='up')return null;
    const {index,gesture,knob,binding}=resolved;
    const folder=activeFolder(state);
    const page=folder?(folder.pageIndex||0):state.page;
    const pageCount=folder?folderPageCount(state):state.pages.length;
    if(index===14||index===15){
      const outcome=gesture==='down'?planSideNavigation(state,index):null;
      return outcome?{index,gesture,outcome}:null;
    }
    if(binding && knob){
      if(gesture==='hold-left'||gesture==='hold-right'){
        if(binding.heldEnabled===true){
          if(binding.heldMode==='trigger'){
            const action=resolved.action;
            if(action)return {index,gesture,outcome:planAction(action,page,pageCount)};
            if(!binding.heldAutoAssign)return null;
            const direction=(gesture==='hold-left'?-1:1)*(binding.heldReverseDirection?-1:1);
            return {index,gesture,outcome:planAdjustment(binding.heldTarget,direction,binding.heldStep,page,pageCount)};
          }
          const target=binding.heldMode==='stack'
            ?binding.heldStack[Math.abs(activeStack)%binding.heldStack.length]:binding.heldTarget;
          const direction=(gesture==='hold-left'?-1:1)*(binding.heldReverseDirection?-1:1);
          return {index,gesture,outcome:planAdjustment(target,direction,binding.heldStep,page,pageCount)};
        }
        const action=resolved.action;
        return action?{index,gesture,outcome:planAction(action,page,pageCount)}:null;
      }
      if(binding.heldEnabled===true&&gesture==='down')return null;
      if(binding.mode==='adjust'||binding.mode==='stack'){
        if(gesture==='down'){
          if(binding.mode==='stack')return {index,gesture,outcome:{kind:'stack-next',size:binding.stack.length}};
          if(resolved.action)return {index,gesture,outcome:planAction(resolved.action,page,pageCount)};
          return null;
        }
        if(gesture!=='left'&&gesture!=='right')return null;
        const target=binding.mode==='stack'
          ? binding.stack[Math.abs(activeStack)%binding.stack.length]:binding.target;
        if(!ADJUST_TARGETS.includes(target))return null;
        const direction=(gesture==='left'?-1:1)*(binding.reverseDirection?-1:1);
        const step=[1,2,5,10].includes(binding.step)?binding.step:1;
        return {index,gesture,outcome:planAdjustment(target,direction,step,page,pageCount)};
      }
      if(gesture==='left'||gesture==='right'){
        const action=resolved.action;
        if(action)return {index,gesture,outcome:planAction(action,page,pageCount)};
        if(binding.mode==='trigger'&&binding.autoAssign){
          const direction=(gesture==='left'?-1:1)*(binding.reverseDirection?-1:1);
          return {index,gesture,outcome:planAdjustment(binding.target,direction,binding.step,page,pageCount)};
        }
        return null;
      }
    }
    if(gesture!=='down')return null;
    // Reserve a back key in the last free folder slot. Legacy populated
    // slots never get overwritten. A physical side-key fallback follows.
    if((state.folderPath||[]).length && index===13 && !currentActions(state)?.[13])
      return {index,gesture,outcome:{kind:'folder-back'}};
    if(binding && !binding.down)return null;
    if(!resolved.action)return null;
    return {index,gesture,outcome:planAction(resolved.action,page,pageCount)};
  }
  function deletePage(state){return editPageStructure(state,{op:'delete',index:state?.page,folder:null});}
  function planAction(action,page,count){
    if(action?.type==='folder')return {kind:'folder-enter'};
    if(!action||!validId(action.type))return {kind:'unsupported',message:'알 수 없는 동작'};
    if(action.type==='sd-plugin')return {kind:'sd-plugin',pluginUUID:String(action.settings?.pluginUUID||''),actionUUID:String(action.settings?.actionUUID||'')};
    if(action.type==='ha-toggle')return {kind:'ha-toggle',entityId:String(action.settings?.entityId||'')};
    if(action.type==='system-mute')return {kind:'mute'};
    if(action.type==='sleep')return {kind:'device-sleep'};
    if(action.type==='indicator'||action.type==='press-empty')return {kind:'display-only'};
    if(action.type==='profile')return {kind:'profile',profile:action.settings?.profile||'next'};
    if(action.type==='gesture-test')return {kind:'gesture-test'};
    if(action.type==='pop-menu')return {kind:'pop-menu',knob:[1,2,3].includes(action.settings?.popKnob)?action.settings.popKnob:0};
    if(action.type==='multi')return {kind:'composite',type:'multi'};
    if(action.type==='multi-switch')return {kind:'composite',type:'multi-switch'};
    if(action.type==='random')return {kind:'composite',type:'random'};
    if(action.type==='logic')return {kind:'composite',type:'logic'};
    if(action.type==='brightness'){
      const mode=action.settings?.mode||'up';
      const fixed={max:100,high:75,medium:50,low:30,min:20};
      if(Object.hasOwn(fixed,mode))return {kind:'device-brightness-set',value:fixed[mode]};
      return {kind:'device-brightness',direction:mode==='down'?-1:1,count:5};
    }
    if(action.type==='media')return {kind:'media-control',operation:action.settings?.op||'playpause'};
    if(action.type==='timer')return {kind:'timer',seconds:timerSeconds(action.settings?.seconds)};
    if(action.type==='audio-play')return {kind:'audio-play',
      file:String(action.settings?.file||''),mode:action.settings?.mode||'play-stop',
      volume:Math.max(0,Math.min(100,Number(action.settings?.volume)||0)),
      fade:['none','in','out','in-out'].includes(action.settings?.fade)?action.settings.fade:'none',
      fadeDuration:[1,2,3,4,5].includes(Number(action.settings?.fadeDuration))?Number(action.settings.fadeDuration):2,
      output:typeof action.settings?.output==='string'?action.settings.output:'default'};
    if(action.type==='audio-stop')return {kind:'audio-stop'};
    if(action.type==='text')return {kind:'type-text',text:String(action.settings?.body||''),
      enter:action.settings?.enter===true,mode:action.settings?.mode==='typing'?'typing':'clipboard'};
    if(action.type==='hotkey')return {kind:'windows-hotkey',keys:String(action.settings?.keys||'')};
    if(action.type==='hotkey-switch')return {kind:'windows-hotkey-switch',
      first:String(action.settings?.first||''),second:String(action.settings?.second||'')};
    if(action.type==='terminal'||action.type==='terminal-admin')return {kind:'open-terminal',admin:action.type==='terminal-admin',foreground:action.settings?.foreground!==false,preventDuplicate:action.settings?.preventDuplicate!==false};
    if(action.type==='open')return {kind:'open-local-path',path:String(action.settings?.path||''),target:'auto',...(action.settings?.args?{args:String(action.settings.args)}:{})};
    if(action.type==='open-app'&&String(action.settings?.app||'').startsWith('shell:AppsFolder\\'))
      return {kind:'open-local-path',path:String(action.settings.app),target:'appid',foreground:action.settings?.foreground===true,preventDuplicate:action.settings?.preventDuplicate===true,hold:action.settings?.hold||'none'};
    if(action.type==='open-app')return {kind:'open-local-path',path:String(action.settings?.app||''),...(action.settings?.args?{args:String(action.settings.args)}:{}),target:'file',
      foreground:action.settings?.foreground===true,preventDuplicate:action.settings?.preventDuplicate===true,hold:action.settings?.hold||'none'};
    if(action.type==='close')return {kind:'close-local-app',path:String(action.settings?.path||''),force:action.settings?.force===true};
    if(action.type==='file-open'||action.type==='folder-shortcut')
      return {kind:'open-local-path',path:typeof action.settings?.path==='string'?action.settings.path:'',
        target:action.type==='file-open'?'file':'folder',
        ...(action.type==='folder-shortcut'?{...(action.settings?.alwaysNewWindow===true?{alwaysNewWindow:true}:{}),...(action.settings?.foreground===false?{foreground:false}:{})}:{})};
    const shortcutOptions={
      screenshot:['capture'],
      'clipboard-edit':['copy','paste','cut'],
      'window-state':['maximize','minimize'],
      'window-monitor':['left','right'],
      'explorer-open':['open'],
      'brush-size':['increase','decrease'],
      'timeline-step':['next','previous'],
      'timeline-zoom':['in','out']
    };
    if(Object.prototype.hasOwnProperty.call(shortcutOptions,action.type)){
      const options=shortcutOptions[action.type],requested=action.settings?.operation||action.settings?.direction;
      return {kind:'system-shortcut',target:action.type,operation:options.includes(requested)?requested:options[0]};
    }
    if(action.type==='system-volume'){
      const direction=action.settings?.direction==='down'?-1:1;
      return planAdjustment('volume',direction,Number(action.settings?.step),page,count,true);
    }
    if(action.type==='device-brightness')return {kind:'device-brightness',direction:action.settings?.direction==='down'?-1:1,
      count:[1,2,5,10].includes(Number(action.settings?.step))?Number(action.settings.step):5};
    if(action.type==='system-zoom'){
      if(action.settings?.operation==='reset')return {kind:'zoom-reset'};
      return planAdjustment('zoom',action.settings?.operation==='out'?-1:1,
        Number(action.settings?.step),page,count,true);
    }
    if(action.type==='window-switch'||action.type==='desktop-switch')
      return {kind:'windows-switch',target:action.type==='window-switch'?'window':'desktop',
        direction:action.settings?.direction==='previous'?-1:1,count:1};
    if(action.type==='edit-history'){
      const operation=action.settings?.operation==='redo'?'redo':'undo';
      return {kind:'edit-history',operation,count:[1,2,5,10].includes(Number(action.settings?.step))?Number(action.settings.step):1};
    }
    if(action.type==='system-scroll'){
      const axis=action.settings?.axis==='horizontal'?'horizontal':'vertical';
      const raw=action.settings?.direction;
      const direction=axis==='vertical'?(raw==='up'?-1:1):(raw==='left'?-1:1);
      return planAdjustment(axis==='vertical'?'scroll':'scroll-x',direction,Number(action.settings?.step),page,count,true);
    }
    if(action.type==='previous')return {kind:'page',page:Math.max(0,page-1)};
    if(action.type==='next')return {kind:'page',page:Math.min(count-1,page+1)};
    if(action.type==='goto'){
      const target=Number(action.settings?.page);
      if(!Number.isInteger(target)||target<0||target>=count)
        return {kind:'invalid',message:'대상 페이지가 존재하지 않습니다.'};
      return {kind:'page',page:target};
    }
    if(action.type==='website')return {kind:'website',
      url:action.settings?.url||'',mode:action.settings?.open||'default',browserPath:action.settings?.browserPath||''};
    return {kind:'unsupported',message:'이 동작의 실행 기능은 아직 구현되지 않았습니다.'};
  }
  return {titleMarqueeFrame,normalizeGitHubMonitorTargets,validateNativeSettingsSchema,validateNativeSettingsUI,nativeSettingVisible,validateNativeTitlePolicy,nativeTitle,nativeTitleSelection,nativeAdoptLegacyTitle,nativeSettingValue,nativeDynamicOptions,moveNativeSelection,isLegacyHaControl,applyLegacyHaTitle,isNativeHaSensor,isNativeForeground,sdkAvailability,nativeEffectiveSettings,nativeVisualOwner,nativeVisualDelta,pruneNativeVisuals,createNativeRenderGate,ACTION_IDS,D200X_ACTION_IDS,PLUGIN_ACTION_IDS,PRESS_ACTION_TYPES,POP_SLOT_TYPES,POP_MAX_PAGES,popAppKey,selectPopMenu,sharedPopAction,setSharedPopMenu,normalizeSharedPopMenu,activePopButtons,popProfileCatalog,createPopProfile,updatePopProfile,duplicatePopProfile,exportPopProfile,importPopProfile,assignPopProfiles,popProfileUseCount,deletePopProfile,materializePopProfileAction,selectLinkedPopMenu,migratePopProfiles,DEFAULTS,TITLE,INDICATOR_NUMBER_STYLE,INDICATOR_NAV_LABELS,indicatorConfig,indicatorCommon,sharedIndicatorConfig,updateIndicatorCommon,manageIndicators,indicatorNumberDisplayStyle,planIndicatorNavigation,fixedIndicatorNavigation,planFixedIndicatorNavigation,indicatorPinState,setIndicatorPinned,SIDE_NAV_LABELS,SIDE_HOLD_MS,sideConfig,makeSideAction,sideActionConfig,sideFolderTargets,planSideNavigation,applySideNavigation,cleanWideHoldConfig,wideHoldConfig,WIDE_HOLD_NAVIGATIONS,isWideDisplayRelease,createPageVisitTracker,createSidePressTracker,createAction,cleanAction,validInstanceId,normalizeInstanceIds,cloneActionInstances,walkSdkActions,removePluginReferences,sdkMountDescriptors,originalKnobFeedback,createSdkMountTracker,validSdkMount,nativeSettingsCommitMatches,createBitmapCache,cleanCompositeEntry,timerSeconds,formatTimerTime,displaySwitchAction,compositeModel,planComposite,runComposite,createMultiPauseGate,multiRows,setMultiRows,blankPage,cleanWideDisplay,createWideOverlayTracker,cycleWideDisplay,isWideDisplayPress,folderContents,folderPageCount,changeFolderPage,addFolderPage,deleteFolderPage,editPageStructure,currentActions,visibleActions,togglePinned,activeFolder,enterFolder,exitFolder,migrateState,profileSnapshot,switchProfile,createProfile,renameProfile,exportSingleProfile,importSingleProfile,findProfileTemplate,saveProfileTemplate,renameProfileTemplate,deleteProfileTemplate,applyProfileTemplate,setProfileApp,setProfileFusionScope,matchFusionProfile,createSmartProfileTracker,matchForegroundProfile,deleteProfile,previewHardwareEvent,physicalSlot,hardwareGesture,resolveHardwareEvent,runtimeActionKey,folderWideBackEvent,resolveKeyPress,planHardwareEvent,deletePage,planAction,emptyBinding,cleanBinding,controlAction,activeControlAction,assignControlAction,automaticControl,ensureControls,controlBinding,changeControlScope};
});
