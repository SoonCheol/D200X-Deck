'use strict';
const fs=require('node:fs');
const domain=id=>String(id).split('.')[0];
const category=id=>['light','switch','fan','input_boolean'].includes(domain(id))?'switch':['sensor','binary_sensor'].includes(domain(id))?'sensor':'other';
const valid=id=>typeof id==='string'&&/^[a-z0-9_]+\.[a-z0-9_]+$/.test(id);
function origin(value){const u=new URL(String(value).trim());if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('HA 서버 주소만 입력하세요.');return u.origin;}
function createHA({file,secure,fetcher=globalThis.fetch,notify=()=>{}}){
 let config=null,states=new Map(),timer=null,epoch=0,online=false,pending=null,queue=Promise.resolve();
 try{const x=JSON.parse(fs.readFileSync(file,'utf8'));config={url:origin(x.url),token:secure.decryptString(Buffer.from(x.token,'base64'))};}catch{}
 function publish(){notify({online,entities:[...states.values()]});}
 function stop(){epoch++;clearInterval(timer);timer=null;pending=null;online=false;states.clear();publish();}
 async function request(c,endpoint,body){if(!c?.token)throw Error('HA 연결 설정이 필요합니다.');const res=await fetcher(c.url+endpoint,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+c.token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(7000)});if(!res.ok)throw Error('HA HTTP '+res.status);return res.json();}
 function refresh(){if(pending)return pending;if(!config)return Promise.resolve();const g=epoch,c=config;const work=(async()=>{try{const rows=await request(c,'/api/states');if(!Array.isArray(rows))throw Error('HA 상태 응답 오류');if(g!==epoch)return;const next=new Map(rows.filter(x=>valid(x?.entity_id)).map(x=>[x.entity_id,{entity_id:x.entity_id,name:String(x.attributes?.friendly_name||x.entity_id),state:String(x.state),unit:String(x.attributes?.unit_of_measurement||''),category:category(x.entity_id)}]));const changed=!online||JSON.stringify([...states])!==JSON.stringify([...next]);states=next;online=true;if(changed)publish();}catch(e){if(g===epoch){const changed=online||states.size;online=false;states.clear();if(changed)publish();}throw e;}})();pending=work;work.finally(()=>{if(pending===work)pending=null;}).catch(()=>{});return work;}
 function start(){if(config&&!timer){void refresh().catch(()=>{});timer=setInterval(()=>void refresh().catch(()=>{}),3000);}}
 function info(){return {url:config?.url||'',configured:!!config,online};}
 async function save(value){const url=origin(value.url),token=String(value.token||'').trim()||(url===config?.url?config.token:'');if(!token)throw Error('장기 액세스 토큰을 입력하세요.');if(!secure.isEncryptionAvailable())throw Error('인증정보 암호화 사용 불가');const c={url,token};await request(c,'/api/');const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify({url,token:secure.encryptString(token).toString('base64')}));fs.renameSync(temp,file);stop();config=c;start();await refresh();return info();}
 async function services(){const rows=await request(config,'/api/services');return rows.map(x=>({domain:x.domain,services:Object.keys(x.services||{})}));}
 async function execute(type,s){const c=config;if(!c||!online)throw Error('HA 연결을 확인하세요.');const id=s.entityId;if(!valid(id)||!states.has(id))throw Error('HA 기기를 선택하세요.');const e=states.get(id);
 if(type==='ha-sensor'){if(e.category!=='sensor')throw Error('센서를 선택하세요.');return e;}
 if(type==='ha-toggle'){if(e.category!=='switch'||!['on','off'].includes(e.state))throw Error('스위치 상태 확인 불가');const target=e.state==='on'?'off':'on';if(s.only==='on'&&target!=='on'||s.only==='off'&&target!=='off')return e;const linked=Array.isArray(s.linked)?s.linked:[];for(const l of linked)if(!valid(l.id)||l.id===id||states.get(l.id)?.category!=='switch')throw Error('연동 기기를 확인하세요.');await request(c,'/api/services/'+domain(id)+'/turn_'+target,{entity_id:id});for(const l of linked){if(c!==config)throw Error('HA 연결 변경됨');const v=l.reverse?(target==='on'?'off':'on'):target;await request(c,'/api/services/'+domain(l.id)+'/turn_'+v,{entity_id:l.id});}}
 else if(type==='ha-other'){if(e.category!=='other')throw Error('기타 기기를 선택하세요.');const service=String(s.service||'');if(!/^[a-z0-9_]+$/.test(service)||!(await services()).some(x=>x.domain===domain(id)&&x.services.includes(service)))throw Error('지원하지 않는 HA 서비스');if(c!==config)throw Error('HA 연결 변경됨');await request(c,'/api/services/'+domain(id)+'/'+service,{entity_id:id});}else throw Error('알 수 없는 HA 액션');await refresh();return states.get(id)||null;}
 return {info,save,start,stop,entities:()=>[...states.values()],services,run:(type,s)=>{const result=queue.then(()=>execute(type,s));queue=result.catch(()=>{});return result;}};
}
module.exports={createHA,origin,category};
