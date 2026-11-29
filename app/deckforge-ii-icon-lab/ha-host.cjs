'use strict';
const {createCredentialStore}=require('./credentials.cjs');
const WebSocket=require('ws');
const normalize=x=>({entity_id:x.entity_id,name:String(x.attributes?.friendly_name||x.entity_id),state:String(x.state),unit:String(x.attributes?.unit_of_measurement||''),category:category(x.entity_id)});
const domain=id=>String(id).split('.')[0];
const category=id=>['light','switch','fan','input_boolean'].includes(domain(id))?'switch':['sensor','binary_sensor'].includes(domain(id))?'sensor':'other';
const valid=id=>typeof id==='string'&&/^[a-z0-9_]+\.[a-z0-9_]+$/.test(id);
function origin(value){const u=new URL(String(value).trim());if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('HA 서버 주소만 입력하세요.');return u.origin;}
function createHA({file,secure,fetcher=globalThis.fetch,notify=()=>{},Socket=WebSocket}){
 let config=null,states=new Map(),timer=null,epoch=0,online=false,pending=null,queue=Promise.resolve(),socket=null,live=false,heartbeat=null,watchdog=null,retryAt=0,version=0;
 const vault=createCredentialStore(file,secure);try{const x=vault.read();config={url:origin(x.url),token:x.token};}catch{}
 function publish(){notify({configured:!!config,online,live,entities:[...states.values()]});}
 function stop(){epoch++;clearInterval(timer);clearInterval(heartbeat);clearTimeout(watchdog);timer=heartbeat=watchdog=null;pending=null;const old=socket;socket=null;live=false;online=false;retryAt=0;old?.terminate();states.clear();publish();}
 async function request(c,endpoint,body){if(!c?.token)throw Error('HA 연결 설정이 필요합니다.');const res=await fetcher(c.url+endpoint,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+c.token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(7000)});if(!res.ok)throw Error('HA HTTP '+res.status);return res.json();}
 function refresh(){if(pending)return pending;if(!config)return Promise.resolve();const g=epoch,c=config;const work=(async()=>{try{const rows=await request(c,'/api/states');if(!Array.isArray(rows))throw Error('HA 상태 응답 오류');if(g!==epoch||live)return;const next=new Map(rows.filter(x=>valid(x?.entity_id)).map(x=>[x.entity_id,{entity_id:x.entity_id,name:String(x.attributes?.friendly_name||x.entity_id),state:String(x.state),unit:String(x.attributes?.unit_of_measurement||''),category:category(x.entity_id)}]));const changed=!online||JSON.stringify([...states])!==JSON.stringify([...next]);states=next;online=true;if(changed)publish();}catch(e){if(g===epoch&&!live){const changed=online||states.size;online=false;states.clear();if(changed)publish();}throw e;}})();pending=work;work.finally(()=>{if(pending===work)pending=null;}).catch(()=>{});return work;}
 function connect(){
  if(!config||socket||Date.now()<retryAt)return;
  const c=config,g=epoch,ws=new Socket(c.url.replace(/^http/,'ws')+'/api/websocket',{handshakeTimeout:5000,followRedirects:false});
  socket=ws;let phase='auth',buffer=[],pong=true;
  const current=()=>socket===ws&&g===epoch;
  const send=value=>{if(current()&&ws.readyState===1)ws.send(JSON.stringify(value));};
  const apply=d=>{const id=d?.entity_id;if(!valid(id))return false;const before=states.get(id);if(d.new_state&&valid(d.new_state.entity_id)&&d.new_state.entity_id===id){const next=normalize(d.new_state);if(JSON.stringify(before)===JSON.stringify(next))return false;states.set(id,next);}else if(d.new_state===null){if(!states.delete(id))return false;}else return false;version++;return true;};
  watchdog=setTimeout(()=>{if(current()&&!live)ws.terminate();},8000);
  ws.on('error',()=>{if(current())ws.terminate();});
  ws.on('close',()=>{if(!current())return;socket=null;live=false;online=false;states.clear();clearInterval(heartbeat);clearTimeout(watchdog);heartbeat=watchdog=null;retryAt=Date.now()+5000;publish();void refresh().catch(()=>{});});
  ws.on('pong',()=>{pong=true;});
  ws.on('message',raw=>{if(!current())return;let m;try{m=JSON.parse(String(raw));}catch{return;}
   if(m.type==='auth_required'&&phase==='auth'){phase='auth-sent';send({type:'auth',access_token:c.token});}
   else if(m.type==='auth_invalid')ws.terminate();
   else if(m.type==='auth_ok'&&phase==='auth-sent'){phase='subscribe';send({id:1,type:'subscribe_events',event_type:'state_changed'});}
   else if(m.type==='result'&&m.id===1&&phase==='subscribe'){if(!m.success){ws.terminate();return;}phase='snapshot';send({id:2,type:'get_states'});}
   else if(m.type==='event'&&m.id===1){if(phase==='snapshot'){buffer.push(m.event?.data);if(buffer.length>10000)ws.terminate();}else if(live&&apply(m.event?.data))publish();}
   else if(m.type==='result'&&m.id===2&&phase==='snapshot'){if(!m.success||!Array.isArray(m.result)){ws.terminate();return;}states=new Map(m.result.filter(x=>valid(x?.entity_id)).map(x=>[x.entity_id,normalize(x)]));for(const d of buffer)apply(d);buffer=[];phase='live';live=true;online=true;version++;clearTimeout(watchdog);watchdog=null;publish();heartbeat=setInterval(()=>{if(!current())return;if(!pong){ws.terminate();return;}pong=false;ws.ping();},15000);}
  });
 }
 function start(){if(config&&!timer){void refresh().catch(()=>{});connect();timer=setInterval(()=>{if(!live){void refresh().catch(()=>{});connect();}},3000);}}
 function info(){return {url:config?.url||'',configured:!!config,online,live};}
 async function save(value){const url=origin(value.url),token=String(value.token||'').trim()||(url===config?.url?config.token:'');if(!token)throw Error('장기 액세스 토큰을 입력하세요.');if(!secure.isEncryptionAvailable())throw Error('인증정보 암호화 사용 불가');const c={url,token};await request(c,'/api/');vault.write(c);stop();config=c;start();await refresh();return info();}
 async function services(){const rows=await request(config,'/api/services');return rows.map(x=>({domain:x.domain,services:Object.keys(x.services||{})}));}
 async function execute(type,s){const c=config;if(!c||!online)throw Error('HA 연결을 확인하세요.');const id=s.entityId;if(!valid(id)||!states.has(id))throw Error('HA 기기를 선택하세요.');const e=states.get(id);
 if(type==='ha-sensor'){if(e.category!=='sensor')throw Error('센서를 선택하세요.');return e;}
 if(type==='ha-toggle'){if(e.category!=='switch'||!['on','off'].includes(e.state))throw Error('스위치 상태 확인 불가');const target=e.state==='on'?'off':'on';if(s.only==='on'&&target!=='on'||s.only==='off'&&target!=='off')return e;const linked=Array.isArray(s.linked)?s.linked:[];for(const l of linked)if(!valid(l.id)||l.id===id||states.get(l.id)?.category!=='switch')throw Error('연동 기기를 확인하세요.');await request(c,'/api/services/'+domain(id)+'/turn_'+target,{entity_id:id});for(const l of linked){if(c!==config)throw Error('HA 연결 변경됨');const v=l.reverse?(target==='on'?'off':'on'):target;await request(c,'/api/services/'+domain(l.id)+'/turn_'+v,{entity_id:l.id});}}
 else if(type==='ha-other'){if(e.category!=='other')throw Error('기타 기기를 선택하세요.');const service=String(s.service||'');if(!/^[a-z0-9_]+$/.test(service)||!(await services()).some(x=>x.domain===domain(id)&&x.services.includes(service)))throw Error('지원하지 않는 HA 서비스');if(c!==config)throw Error('HA 연결 변경됨');await request(c,'/api/services/'+domain(id)+'/'+service,{entity_id:id});}else throw Error('알 수 없는 HA 액션');if(!live)await refresh();return states.get(id)||null;}
 return {info,save,start,stop,refresh,entities:()=>[...states.values()],services,run:(type,s)=>{const result=queue.then(()=>execute(type,s));queue=result.catch(()=>{});return result;}};
}
module.exports={createHA,origin,category};
