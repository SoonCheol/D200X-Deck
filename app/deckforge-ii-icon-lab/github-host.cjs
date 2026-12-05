'use strict';
const {createCredentialStore}=require('./credentials.cjs');
const segment=x=>typeof x==='string'&&/^[A-Za-z0-9_.~-]{1,128}$/.test(x)&&x!=='.'&&x!=='..';
function target(v){const parts=String(v?.repository||'').trim().split('/'),workflow=String(v?.workflow||'').trim(),branch=String(v?.branch||'');if(parts.length!==2||!parts.every(segment)||!segment(workflow)||branch.length>256||/[\x00-\x1f\x7f]/.test(branch))throw Error('저장소와 빌드 종류를 확인하세요.');return {repository:parts.join('/'),workflow,branch};}
const repoPath=repo=>'/repos/'+repo.split('/').map(encodeURIComponent).join('/');
function summarize(run){if(!run)return {status:'빌드 없음',kind:'neutral',id:null,number:null};let status='상태 확인',kind='neutral';if(run.status==='completed'){if(run.conclusion==='success'){status='빌드 성공';kind='success';}else if(['failure','timed_out','startup_failure'].includes(run.conclusion)){status='빌드 실패';kind='failure';}else if(run.conclusion==='cancelled')status='빌드 취소';else if(run.conclusion==='skipped')status='빌드 생략';else if(run.conclusion==='action_required'){status='확인 필요';kind='queued';}}else if(run.status==='in_progress'){status='빌드 중';kind='running';}else if(['queued','requested','waiting','pending'].includes(run.status)){status='대기 중';kind='queued';}return {status,kind,id:Number.isSafeInteger(run.id)&&run.id>0?run.id:null,number:Number.isSafeInteger(run.run_number)&&run.run_number>0?run.run_number:null};}
// Build-number refresh test 2: #160 to #161 succeeded on the multi action. Compare equal display labels before attributing differences to action type; cause remains unknown.
// Names are hints, not GitHub-defined categories. Never infer time remaining.
function phaseName(name){
 const s=String(name||'').toLowerCase();
 if(/^post\b|complete job|cleanup|clean up|정리/.test(s))return '마무리';
 if(/publish|deploy|release|배포|릴리스/.test(s))return '배포';
 if(/upload.artifact|아티팩트.*업로드/.test(s))return '파일 업로드';
 if(/verify|validate|test|lint|check|audit|검증|시험|테스트/.test(s)&&!/checkout|check out/.test(s))return '검증 중';
 if(/installer|setup\.exe|msi|nsis|설치 파일/.test(s))return '설치파일 생성';
 if(/packag|archive|bundle|패키징|압축/.test(s))return '패키징';
 if(/install|dependency|dependencies|download|setup|set up|checkout|check out|prepare|stage|환경|준비/.test(s))return '환경 준비';
 if(/compile|build|컴파일|빌드/.test(s))return '빌드 중';
 return '작업 진행';
}
function progressOf(jobs){
 if(!Array.isArray(jobs)||!jobs.length)return null;
 let done=0,total=0,known=true;const running=[];
 for(const job of jobs){
  if(!job||!Array.isArray(job.steps)){known=false;continue;}
  if(!job.steps.length&&job.status!=='completed')known=false;
  let active=0;
  for(const step of job.steps){
   if(!step||typeof step.status!=='string'){known=false;continue;}
   total++;if(step.status==='completed')done++;
   if(step.status==='in_progress'){running.push(String(step.name||job.name||'').slice(0,160));active++;}
  }
  if(!active&&job.status==='in_progress')running.push(String(job.name||'').slice(0,160));
 }
 const phase=running.length>1?'병렬 작업':running.length===1?phaseName(running[0]):'빌드 중';
 return {phase,detail:running.join(' / ').slice(0,500),done:known&&total>0?done:null,total:known&&total>0?total:null};
}
function createGitHub({file,secure,fetcher=globalThis.fetch,openUrl,clock=Date.now}){
 const vault=createCredentialStore(file,secure);let token='',login='',online=false,generation=0,blockedUntil=0;const cache=new Map(),pending=new Map();try{token=vault.read().token||'';}catch{}
 const info=()=>({configured:!!token,online,login});
 async function request(path,credential=token){if(!credential)throw Error('GitHub 토큰 등록 필요');const res=await fetcher('https://api.github.com'+path,{headers:{Authorization:'Bearer '+credential,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'DeckForge-II'},redirect:'error',signal:AbortSignal.timeout(10000)});if(!res.ok){if(res.status===429||res.status===403&&res.headers?.get('x-ratelimit-remaining')==='0'){const reset=Number(res.headers?.get('x-ratelimit-reset'))*1000,retry=Number(res.headers?.get('retry-after'))*1000;blockedUntil=Math.max(clock()+60000,Number.isFinite(reset)?reset:0,clock()+(Number.isFinite(retry)?retry:0));}throw Error(res.status===401?'인증 실패':res.status===403?'권한 또는 API 한도 확인':res.status===404?'저장소 또는 Actions 권한 확인':'GitHub HTTP '+res.status);}return res.json();}
 async function verify(credential=token){const row=await request('/user',credential);if(typeof row?.login!=='string'||!row.login)throw Error('GitHub 계정 응답 오류');return row.login;}
 async function check(){try{login=await verify();online=true;}catch(e){online=false;throw e;}return info();}
 async function save(value){const next=String(value?.token||'').trim()||token;if(!next)throw Error('GitHub 토큰을 입력하세요.');const name=await verify(next);vault.write({url:'https://api.github.com',token:next});token=next;login=name;online=true;generation++;blockedUntil=0;cache.clear();pending.clear();return info();}
 async function list(path,field,map){const rows=[];for(let page=1;page<=20;page++){const data=await request(path+'?per_page=100&page='+page);const items=field?data[field]:data;if(!Array.isArray(items))throw Error('목록 응답 오류');for(const row of items){const x=map(row);if(x)rows.push(x);}if(items.length<100)return {items:rows,truncated:false};}return {items:rows,truncated:true};}
 async function catalog(repository=''){if(!repository){const result=await list('/user/repos',null,x=>typeof x.full_name==='string'&&x.full_name.split('/').length===2&&x.full_name.split('/').every(segment)?{value:x.full_name,label:x.full_name}:null);return {repositories:result.items.sort((a,b)=>a.label.localeCompare(b.label)),truncated:result.truncated};}const parts=String(repository).split('/');if(parts.length!==2||!parts.every(segment))throw Error('저장소 이름 확인');const base=repoPath(repository);const [branches,workflows]=await Promise.all([list(base+'/branches',null,x=>typeof x.name==='string'?{value:x.name,label:x.name}:null),list(base+'/actions/workflows','workflows',x=>Number.isSafeInteger(x.id)&&x.id>0?{value:String(x.id),label:String(x.name||x.path||x.id)}:null)]);return {branches:branches.items,workflows:workflows.items,truncated:branches.truncated||workflows.truncated};}
 async function readProgress(t,run,credential,gen){
  const id=run.id,attempt=run.run_attempt;
  if(!Number.isSafeInteger(id)||id<1)return null;
  const root=repoPath(t.repository)+'/actions/runs/'+id;
  const endpoint=Number.isSafeInteger(attempt)&&attempt>0?root+'/attempts/'+attempt+'/jobs':root+'/jobs';
  const jobs=[],ids=new Set();let total=null;
  for(let page=1;page<=20;page++){
   if(gen!==generation||blockedUntil>clock())return null;
   const data=await request(endpoint+'?per_page=100&page='+page,credential);
   if(!Number.isSafeInteger(data?.total_count)||data.total_count<0||!Array.isArray(data.jobs))return null;
   if(total!==null&&total!==data.total_count)return null;
   total=data.total_count;
   for(const job of data.jobs){if(!Number.isSafeInteger(job?.id)||ids.has(job.id))return null;ids.add(job.id);jobs.push(job);}
   if(jobs.length===total)return progressOf(jobs);
   if(jobs.length>total||data.jobs.length<100)return null;
  }
  return null;
 }
 async function poll(v){const t=target(v),k=JSON.stringify(t),now=clock(),old=cache.get(k);if(!token)return {status:'토큰 등록',kind:'neutral',id:null,number:null};if(blockedUntil>now)return {status:'API 한도',kind:'failure',id:null,number:null};if(pending.has(k))return pending.get(k);if(v?.force!==true&&old&&now<old.next)return old.value;const gen=generation,credential=token;
 const task=(async()=>{let value;try{const q=new URLSearchParams({per_page:'1',...(t.branch?{branch:t.branch}:{})});const result=await request(repoPath(t.repository)+'/actions/workflows/'+encodeURIComponent(t.workflow)+'/runs?'+q,credential);if(!Array.isArray(result.workflow_runs))throw Error('빌드 응답 오류');const run=result.workflow_runs[0];value=summarize(run);if(gen===generation)online=true;
 if(value.kind==='running'&&value.id&&gen===generation){
  try{const progress=await readProgress(t,run,credential,gen);if(progress)value={...value,progress};}catch{/* Optional detail failure must not replace the confirmed run status. */}
 }}catch(e){value={status:String(e.message||e).slice(0,40),kind:'failure',id:null,number:null};if(gen===generation&&value.status==='인증 실패')online=false;}if(gen!==generation)return {status:'설정 변경',kind:'neutral',id:null,number:null};cache.set(k,{value,next:clock()+(['running','queued'].includes(value.kind)?5000:15000)});if(cache.size>256)cache.delete(cache.keys().next().value);return value;})();pending.set(k,task);task.finally(()=>{if(pending.get(k)===task)pending.delete(k);}).catch(()=>{});return task;}
 async function open(v){const t=target(v),value=await poll(t);if(!value.id)throw Error('열 수 있는 빌드 기록이 없습니다.');await openUrl('https://github.com/'+t.repository.split('/').map(encodeURIComponent).join('/')+'/actions/runs/'+value.id);return true;}
 return {info,check,save,catalog,poll,open};
}
module.exports={createGitHub,target,summarize,phaseName,progressOf};
