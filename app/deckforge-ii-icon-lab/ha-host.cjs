'use strict';
const {createCredentialStore}=require('./credentials.cjs');
const WebSocket=require('ws');
const normalize=x=>({entity_id:x.entity_id,name:String(x.attributes?.friendly_name||x.entity_id),state:String(x.state),unit:String(x.attributes?.unit_of_measurement||''),deviceClass:String(x.attributes?.device_class||''),category:category(x.entity_id)});
const domain=id=>String(id).split('.')[0];
const category=id=>['light','switch','fan','input_boolean'].includes(domain(id))?'switch':['sensor','binary_sensor'].includes(domain(id))?'sensor':'other';
const valid=id=>typeof id==='string'&&/^[a-z0-9_]+\.[a-z0-9_]+$/.test(id);
function origin(value){const u=new URL(String(value).trim());if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('HA 서버 주소만 입력하세요.');return u.origin;}
const WS_RETRY_DELAYS_MS=[1500,3000,5000];
function createHA({file,secure,fetcher=globalThis.fetch,notify=()=>{},log=()=>{},Socket=WebSocket}){
 let config=null,states=new Map(),entityDevices=new Map(),deviceNames=new Map(),timer=null,epoch=0,online=false,pending=null,queue=Promise.resolve(),socket=null,live=false,heartbeat=null,watchdog=null,retryAt=0,wsRetryAttempt=0,needsFreshState=false,version=0;
 function nextWsRetryDelay(){const delay=WS_RETRY_DELAYS_MS[Math.min(wsRetryAttempt,WS_RETRY_DELAYS_MS.length-1)];wsRetryAttempt=Math.min(wsRetryAttempt+1,WS_RETRY_DELAYS_MS.length-1);return delay;}
 const vault=createCredentialStore(file,secure);try{const x=vault.read();config={url:origin(x.url),token:x.token};}catch{}
 function diagnostic(event,fields={}){try{log('ha-'+event,fields);}catch{}}
 function publish(){notify({configured:!!config,online,live,entities:[...states.values()]});}
 function decorate(value){const {deviceId:oldId,deviceName:oldName,...plain}=value;const deviceId=entityDevices.get(value.entity_id);return deviceId?{...plain,deviceId,deviceName:deviceNames.get(deviceId)||plain.name}:plain;}
 function decorateStates(){states=new Map([...states].map(([id,value])=>[id,decorate(value)]));publish();}
 function stop(){epoch++;clearInterval(timer);clearInterval(heartbeat);clearTimeout(watchdog);timer=heartbeat=watchdog=null;pending=null;const old=socket;socket=null;live=false;online=false;retryAt=0;wsRetryAttempt=0;needsFreshState=false;if(old)diagnostic('ws-stop');old?.terminate();states.clear();entityDevices.clear();deviceNames.clear();publish();}
 async function request(c,endpoint,body){if(!c?.token)throw Error('HA 연결 설정이 필요합니다.');const res=await fetcher(c.url+endpoint,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+c.token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(7000)});if(!res.ok)throw Error('HA HTTP '+res.status);return res.json();}
 function refresh(){
  if(pending)return pending;if(!config)return Promise.resolve();
  const g=epoch,c=config,v=version;
  const work=(async()=>{
   try{
    const rows=await request(c,'/api/states');if(!Array.isArray(rows))throw Error('HA 상태 응답 오류');
    if(g!==epoch)return;
    if(v!==version){diagnostic('http-reconcile-skipped',{reason:'newer-ws-state',live});return;}
    const next=new Map(rows.filter(x=>valid(x?.entity_id)).map(x=>[x.entity_id,decorate(normalize(x))]));
    let changes=0;for(const [id,value] of next)if(JSON.stringify(states.get(id))!==JSON.stringify(value))changes++;
    for(const id of states.keys())if(!next.has(id))changes++;
    const changed=!online||changes>0;states=next;online=true;needsFreshState=false;
    if(changed){diagnostic('http-reconcile',{live,changes,count:states.size});publish();}
   }catch(e){
    if(g===epoch){diagnostic('http-error',{live});if(!live){const changed=online||states.size;online=false;states.clear();if(changed)publish();}}
    throw e;
   }
  })();pending=work;work.finally(()=>{if(pending===work)pending=null;}).catch(()=>{});return work;
 }
 function connect(){
  if(!config||socket||Date.now()<retryAt)return;
  const c=config,g=epoch;let ws;
  diagnostic('ws-connect');
  try{ws=new Socket(c.url.replace(/^http/,'ws')+'/api/websocket',{handshakeTimeout:5000,followRedirects:false});}
  catch{retryAt=Date.now()+nextWsRetryDelay();diagnostic('ws-error',{phase:'connect'});return;}
  socket=ws;let phase='auth',buffer=[],pong=true;
  const current=()=>socket===ws&&g===epoch;
  const send=value=>{if(current()&&ws.readyState===1)ws.send(JSON.stringify(value));};
  const apply=d=>{
   const id=d?.entity_id;if(!valid(id))return false;
   const before=states.get(id);
   if(d.new_state&&valid(d.new_state.entity_id)&&d.new_state.entity_id===id){const next=decorate(normalize(d.new_state));version++;if(JSON.stringify(before)===JSON.stringify(next))return false;states.set(id,next);}
   else if(d.new_state===null){version++;if(!states.delete(id))return false;}else return false;
   return true;
  };
  watchdog=setTimeout(()=>{if(current()&&!live){diagnostic('ws-timeout',{phase});ws.terminate();}},8000);
  ws.on('open',()=>{if(current())diagnostic('ws-open');});
  ws.on('error',()=>{if(current()){diagnostic('ws-error',{phase});ws.terminate();}});
  ws.on('close',code=>{if(!current())return;diagnostic('ws-close',{code,phase});socket=null;live=false;clearInterval(heartbeat);clearTimeout(watchdog);heartbeat=watchdog=null;retryAt=Date.now()+nextWsRetryDelay();publish();void refresh().catch(()=>{});});
  ws.on('pong',()=>{pong=true;});
  ws.on('message',raw=>{if(!current())return;let m;try{m=JSON.parse(String(raw));}catch{diagnostic('ws-invalid-message');return;}
   if(m.type==='auth_required'&&phase==='auth'){phase='auth-sent';diagnostic('ws-auth-request');send({type:'auth',access_token:c.token});}
   else if(m.type==='auth_invalid'){diagnostic('ws-auth-invalid');ws.terminate();}
   else if(m.type==='auth_ok'&&phase==='auth-sent'){diagnostic('ws-auth-ok');phase='subscribe';send({id:1,type:'subscribe_events',event_type:'state_changed'});}
   else if(m.type==='result'&&m.id===1&&phase==='subscribe'){diagnostic('ws-subscribe',{success:!!m.success});if(!m.success){ws.terminate();return;}phase='snapshot';send({id:2,type:'get_states'});}
   else if(m.type==='result'&&m.id===3&&phase==='live'){
    const rows=Array.isArray(m.result?.entities)?m.result.entities:Array.isArray(m.result)?m.result:[];
    entityDevices=new Map(rows.map(x=>[x.entity_id||x.ei,x.device_id||x.di]).filter(([id,device])=>valid(id)&&typeof device==='string'&&device));
    diagnostic('ws-entity-registry',{count:entityDevices.size,success:!!m.success});decorateStates();
   }
   else if(m.type==='result'&&m.id===4&&phase==='live'){
    const rows=Array.isArray(m.result)?m.result:Array.isArray(m.result?.devices)?m.result.devices:[];
    deviceNames=new Map(rows.map(x=>[x.id,String(x.name_by_user||x.name||[x.manufacturer,x.model].filter(Boolean).join(' ')||x.id||'')]).filter(([id,name])=>typeof id==='string'&&id&&name));
    diagnostic('ws-device-registry',{count:deviceNames.size,success:!!m.success});decorateStates();
   }
   else if(m.type==='event'&&m.id===1){
    const d=m.event?.data;
    if(phase==='snapshot'){buffer.push(d);version++;if(buffer.length>10000)ws.terminate();}
    else if(live){const changed=apply(d);if(valid(d?.entity_id))diagnostic('ws-event',{entity:d.entity_id,changed});if(changed)publish();}
   }
   else if(m.type==='result'&&m.id===2&&phase==='snapshot'){
    if(!m.success||!Array.isArray(m.result)){diagnostic('ws-snapshot-error');ws.terminate();return;}
    states=new Map(m.result.filter(x=>valid(x?.entity_id)).map(x=>[x.entity_id,decorate(normalize(x))]));
    for(const d of buffer)apply(d);buffer=[];phase='live';live=true;online=true;needsFreshState=false;wsRetryAttempt=0;version++;clearTimeout(watchdog);watchdog=null;
    diagnostic('ws-live',{count:states.size});publish();
    send({id:3,type:'config/entity_registry/list_for_display'});
    send({id:4,type:'config/device_registry/list'});
    heartbeat=setInterval(()=>{if(!current())return;if(!pong){diagnostic('ws-heartbeat-timeout');ws.terminate();return;}pong=false;ws.ping();},15000);
   }
  });
 }
 function start(){if(config&&!timer){void refresh().catch(()=>{});connect();timer=setInterval(()=>{void refresh().catch(()=>{});if(!live)connect();},3000);}}
 function resume(){
  if(!config)return;
  diagnostic('resume');epoch++;clearInterval(timer);clearInterval(heartbeat);clearTimeout(watchdog);timer=heartbeat=watchdog=null;pending=null;
  const old=socket;socket=null;live=false;retryAt=0;wsRetryAttempt=0;needsFreshState=true;old?.terminate();publish();start();
 }
 function info(){return {url:config?.url||'',configured:!!config,online,live};}
 async function save(value){const url=origin(value.url),token=String(value.token||'').trim()||(url===config?.url?config.token:'');if(!token)throw Error('장기 액세스 토큰을 입력하세요.');if(!secure.isEncryptionAvailable())throw Error('인증정보 암호화 사용 불가');const c={url,token};await request(c,'/api/');vault.write(c);stop();config=c;start();await refresh();return info();}
 async function services(){const rows=await request(config,'/api/services');return rows.map(x=>({domain:x.domain,services:Object.keys(x.services||{})}));}
 async function execute(type,s){const c=config;if(!c)throw Error('HA 연결을 확인하세요.');
 if(!online||needsFreshState&&!live){try{await refresh();}catch{}if(c!==config)throw Error('HA 연결 변경됨');if(!online||needsFreshState&&!live)throw Error('HA 연결을 확인하세요.');}
 if(type==='ha-temp-humidity'){
  const deviceId=String(s.deviceId||'');if(!deviceId||![...states.values()].some(x=>x.deviceId===deviceId))throw Error('HA 기기를 선택하세요.');
  const pick=(field,kind,enabled)=>{if(!enabled)return null;const entityId=s[field],value=valid(entityId)?states.get(entityId):null;if(!value||value.deviceId!==deviceId||value.deviceClass!==kind)throw Error(kind==='temperature'?'온도 센서를 확인하세요.':'습도 센서를 확인하세요.');return value;};
  const temperature=pick('temperatureEntityId','temperature',s.showTemperature!==false),humidity=pick('humidityEntityId','humidity',s.showHumidity!==false);
  return {deviceId,temperature,humidity,state:'온습도 조회 완료'};
 }
 const id=s.entityId;if(!valid(id)||!states.has(id))throw Error('HA 기기를 선택하세요.');const e=states.get(id);
 if(type==='ha-sensor'){if(e.category!=='sensor')throw Error('센서를 선택하세요.');return e;}
 if(type==='ha-toggle'){if(e.category!=='switch'||!['on','off'].includes(e.state))throw Error('스위치 상태 확인 불가');const target=e.state==='on'?'off':'on';if(s.only==='on'&&target!=='on'||s.only==='off'&&target!=='off')return e;const linked=Array.isArray(s.linked)?s.linked:[];for(const l of linked)if(!valid(l.id)||l.id===id||states.get(l.id)?.category!=='switch')throw Error('연동 기기를 확인하세요.');await request(c,'/api/services/'+domain(id)+'/turn_'+target,{entity_id:id});for(const l of linked){if(c!==config)throw Error('HA 연결 변경됨');const v=l.reverse?(target==='on'?'off':'on'):target;await request(c,'/api/services/'+domain(l.id)+'/turn_'+v,{entity_id:l.id});}}
 else if(type==='ha-other'){if(e.category!=='other')throw Error('기타 기기를 선택하세요.');const service=String(s.service||'');if(!/^[a-z0-9_]+$/.test(service)||!(await services()).some(x=>x.domain===domain(id)&&x.services.includes(service)))throw Error('지원하지 않는 HA 서비스');if(c!==config)throw Error('HA 연결 변경됨');await request(c,'/api/services/'+domain(id)+'/'+service,{entity_id:id});}else throw Error('알 수 없는 HA 액션');if(!live)await refresh();return states.get(id)||null;}
 return {info,save,start,stop,resume,refresh,entities:()=>[...states.values()],services,run:(type,s)=>{const result=queue.then(()=>execute(type,s));queue=result.catch(()=>{});return result;}};
}
module.exports={createHA,origin,category};
