'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createGitHub,phaseName,progressOf}=require('./github-host.cjs');
test('manual refresh bypasses cache, shares in-flight, retains automatic intervals and rate limit',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ii-gh-test-'));
 let now=10000,calls=0,status='completed',id=123,hold=null,limited=false,opened=[];
 const secure={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()};
 const gh=createGitHub({file:path.join(dir,'token.json'),secure,clock:()=>now,openUrl:async url=>opened.push(url),fetcher:async url=>{
  if(url.endsWith('/user'))return {ok:true,json:async()=>({login:'ci'})};
  if(url.includes('/jobs?'))return {ok:true,json:async()=>({total_count:0,jobs:[]})};
  calls++;if(hold)await hold;
  if(limited)return {ok:false,status:429,headers:{get:k=>k==='retry-after'?'60':null}};
  return {ok:true,json:async()=>({workflow_runs:[{id,run_number:id,status,conclusion:'success'}]})};
 }});
 const t={repository:'ci/demo',workflow:'42',branch:'main'};
 try{
  await gh.save({token:'test'});assert.equal((await gh.poll(t)).id,123);
  id=124;assert.equal((await gh.poll(t)).id,123);assert.equal(calls,1);
  let release;hold=new Promise(r=>release=r);
  const pending=gh.poll({...t,force:true}),automatic=gh.poll(t),repeat=gh.poll({...t,force:true});
  assert.equal(calls,2);release();await Promise.all([pending,automatic,repeat]);hold=null;
  assert.equal((await gh.poll(t)).id,124);assert.equal(calls,2);
  await gh.open(t);assert.deepEqual(opened,['https://github.com/ci/demo/actions/runs/124']);
  now+=14999;await gh.poll(t);assert.equal(calls,2);now++;status='in_progress';await gh.poll(t);assert.equal(calls,3);
  now+=4999;await gh.poll(t);assert.equal(calls,3);now++;await gh.poll(t);assert.equal(calls,4);
  limited=true;assert.equal((await gh.poll({...t,force:true})).status,'GitHub HTTP 429');assert.equal(calls,5);
  assert.equal((await gh.poll({...t,force:true})).status,'API 한도');assert.equal(calls,5);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('UI refresh current target, next target, hold open; manual loading and sharing',async()=>{
 const t1={repository:'ci/a',workflow:'1',branch:'main',label:'Repository A'},t2={repository:'ci/b',workflow:'2',branch:'main',label:'Repository B'};
 const item={type:'github-multi',settings:{targets:[t1,t2]}},state={profileId:'p',page:0};
 const calls=[],opened=[],redraws=[];let release;const wait=new Promise(r=>release=r);
 const window={addEventListener(){},IISettings:{updateGitHub(){}},deckBridge:{githubPoll:async t=>{calls.push(t);if(t.force)await wait;return {status:'빌드 성공',kind:'success',number:77,id:77};},githubInfo:async()=>({configured:false}),githubOpen:async t=>opened.push(t)}};
 const ctx={window,state,DeckCore:{visibleActions:()=>[item]},renderGrid:s=>redraws.push(s)};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'github-ui.js'),'utf8'),ctx);
 const gh=window.IIGitHub,a=gh.run(item,0),b=gh.run(item,0);
 assert.equal(gh.visual(item,0).ghDisplay.status,'조회 중');await Promise.resolve();assert.equal(calls.length,1);assert.equal(calls[0].force,true);
 release();await Promise.all([a,b]);assert.equal(gh.visual(item,0).ghDisplay.number,'#77');
 assert.equal(gh.visual(item,0).title,'Repository A');assert(gh.canStep(item));
 gh.step(item,0,1);assert.equal(gh.visual(item,0).title,'Repository B');assert.equal(gh.visual(item,0).ghDisplay.number,'');
 await gh.run(item,0,'open');assert.equal(opened[0].repository,'ci/b');
 const captured=gh.captureTarget(item,0);gh.step(item,0,1);assert.equal(gh.visual(item,0).title,'Repository A');assert.equal(gh.visual(item,0).ghDisplay.number,'#77');
 await gh.run(item,0,'open',captured);assert.equal(opened[1].repository,'ci/b');assert.ok(redraws.length>=3);
 assert.equal(gh.canStep({type:'github-multi',settings:{targets:[t1]}}),false);
});

test('step counts use array entries not step numbers; parallel jobs and missing steps',()=>{
 const job=(id,status,steps)=>({id,status,steps});
 const step=(number,name,status)=>({number,name,status});
 const a=job(1,'in_progress',[step(1,'Set up job','completed'),step(25,'Verify real SDK and editor','completed'),step(33,'Build isolated II beta installer','in_progress'),step(71,'Complete job','queued')]);
 assert.deepEqual(progressOf([a]),{phase:'설치파일 생성',detail:'Build isolated II beta installer',done:2,total:4});
 assert.equal(phaseName('Package portable Windows app'),'패키징');
 assert.equal(phaseName('Deploy container'),'배포');
 assert.equal(phaseName('未知の処理'),'작업 진행');
 const b=job(2,'in_progress',[step(1,'Run tests','in_progress')]);
 assert.equal(progressOf([a,b]).phase,'병렬 작업');
 assert.equal(progressOf([a,b]).total,5);
 assert.equal(progressOf([a,job(3,'queued',[])]).total,null);
 assert.equal(progressOf([]),null);
});
test('run attempt detail only while active; optional detail failure preserves status',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ii-gh-progress-'));
 const secure={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()};
 const urls=[];let status='in_progress',bad=false,attempt=2;
 const gh=createGitHub({file:path.join(dir,'token.json'),secure,fetcher:async url=>{
  urls.push(url);if(url.endsWith('/user'))return {ok:true,json:async()=>({login:'ci'})};
  if(url.includes('/jobs?')){if(bad)return {ok:false,status:404};return {ok:true,json:async()=>({total_count:1,jobs:[{id:10,status:'in_progress',steps:[{name:'Set up job',status:'completed',number:1},{name:'Run tests',status:'in_progress',number:20}]}]})};}
  return {ok:true,json:async()=>({workflow_runs:[{id:123,run_number:99,run_attempt:attempt,status,conclusion:'success'}]})};
 }});
 const t={repository:'ci/demo',workflow:'42',branch:'main',force:true};
 try{
  await gh.save({token:'test'});const v=await gh.poll(t);assert.equal(v.progress.total,2);assert.equal(v.progress.done,1);assert.equal(v.progress.phase,'검증 중');assert(urls.at(-1).includes('/runs/123/attempts/2/jobs?'));
  bad=true;const missing=await gh.poll(t);assert.equal(missing.status,'빌드 중');assert.equal(missing.progress,undefined);
  status='completed';const count=urls.filter(x=>x.includes('/jobs?')).length;assert.equal((await gh.poll(t)).kind,'success');assert.equal(urls.filter(x=>x.includes('/jobs?')).length,count);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('multi settings shows initial row, top add, auto catalog and preserves draft during refresh',async()=>{
 class Node{
  constructor(tag){this.tagName=tag;this.children=[];this.className='';this.value='';this.textContent='';this.disabled=false;this.isConnected=true;this.classList={add:(...x)=>{this.className+=' '+x.join(' ');},remove(){}};}
  append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);}}
  before(n){n.parent=this.parent;this.parent.children.splice(this.parent.children.indexOf(this),0,n);}
  replaceChildren(...nodes){this.children=[];this.append(...nodes);}
  add(n){this.append(n);}
  get options(){return this.children;}
  setAttribute(){} addEventListener(){} focus(){}
  querySelectorAll(selector){const cls=selector.slice(1);return this.children.flatMap(n=>[...(n.className?.split(' ').includes(cls)?[n]:[]),...(n.querySelectorAll?.(selector)||[])]);}
 }
 const doc={createElement:t=>new Node(t),createTextNode:t=>Object.assign(new Node('#text'),{textContent:t})};
 const Option=function(label,value){return Object.assign(new Node('option'),{textContent:label,value});};
 const root=new Node('root'),draft={type:'github-multi',settings:{targets:[],marqueeSpeed:2000}};
 const calls=[];let release;const pending=new Promise(r=>release=r);
 const window={addEventListener(){},deckBridge:{githubCatalog:async repo=>{calls.push(repo);if(!repo){await pending;return {repositories:[{label:'ci/a',value:'ci/a'}]};}return {branches:[{label:'main',value:'main'}],workflows:[{label:'Build',value:'1'}]};}}};
 const ctx={window,state:{profileId:'p',page:0,selected:0},document:doc,Option,createInspectorCommand:(label,fn)=>Object.assign(new Node('button'),{textContent:label,onclick:fn})};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'github-ui.js'),'utf8'),ctx);
 window.IIGitHub.fields(root,draft);
 const get=cls=>root.querySelectorAll('.'+cls),section=get('ii-github-fields')[0],add=get('ii-github-add')[0],list=get('ii-github-list')[0];
 assert.equal(get('ii-github-target').length,1);assert(section.children.indexOf(add)<section.children.indexOf(list));assert.deepEqual(calls,['']);
 const first=get('ii-github-inputs')[0],repo=first.children[0].children[1],label=first.children[3].children[1].children[0];
 assert.equal(first.children[1].children[1].disabled,true);label.value='사용자 이름';label.oninput();
 release();await new Promise(r=>setImmediate(r));
 assert.equal(get('ii-github-inputs')[0],first);assert.equal(repo.options[1].value,'ci/a');assert.equal(draft.settings.targets[0].label,'사용자 이름');
 repo.value='ci/a';repo.onchange();await new Promise(r=>setImmediate(r));
 assert.equal(first.children[1].children[1].disabled,false);assert.equal(first.children[2].children[1].options[1].value,'1');
 add.onclick();assert.equal(get('ii-github-target').length,2);assert.equal(draft.settings.targets[0].repository,'ci/a');
 get('ii-github-remove')[1].onclick();get('ii-github-remove')[0].onclick();assert.equal(get('ii-github-target').length,1);assert.equal(draft.settings.targets[0].repository,'');
 assert.equal(get('ii-github-gesture-hint').length,0);assert.equal(draft.settings.marqueeSpeed,2000);
 const options=get('ii-github-options')[0],check=options.children[0].children[0],speed=options.children[1];
 assert.equal(check.checked,true);assert.equal(check.disabled,false);assert.equal(speed.disabled,false);
 window.iiMultiMarqueeBlocked=()=>true;add.onclick();assert.equal(check.checked,false);assert.equal(check.disabled,true);assert.equal(speed.disabled,true);assert.notEqual(draft.settings.marquee,false);
 window.iiMultiMarqueeBlocked=()=>false;add.onclick();assert.equal(check.checked,true);assert.equal(check.disabled,false);assert.equal(speed.disabled,false);assert.equal(draft.settings.marqueeSpeed,2000);
});
