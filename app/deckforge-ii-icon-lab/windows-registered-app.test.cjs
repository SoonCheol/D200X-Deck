'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { appId, createRegisteredActions, createAppActions, nativeRequest } = require('./windows-registered-app.cjs');
const filePath = 'shell:AppsFolder\\Example_abc!App';
const open = { filePath, target: 'appid' };
function fixture(request) {
  const calls = [];
  const { run } = createRegisteredActions({
    platform: 'win32',
    request: request || (async p => {
      calls.push(p);
      return p.mode === 'close' ? 'CLOSE_REQUESTED' : p.mode === 'force' ? 'TERMINATED' : p.foreground ? 'FOCUSED' : 'LAUNCH_REQUESTED';
    })
  });
  return { run, calls };
}
test('registered ID is preserved', () => assert.equal(appId(filePath), 'Example_abc!App'));
test('reject shell traversal, URL and control characters', () => {
  for (const id of ['', '..', 'A\\B', 'https://a', 'A\0B', ' A', 'A/../B']) assert.throws(() => appId('shell:AppsFolder\\' + id));
});
test('default app activation and duplicate options', async () => {
  const { run, calls } = fixture();
  assert.equal(await run('open-application', open), true);
  assert.deepEqual(calls, [{ mode: 'open', id: 'Example_abc!App', admin: false, foreground: true, preventDuplicate: true }]);
});
test('explicit options preserved', async () => {
  const { run, calls } = fixture();
  await run('open-application', { ...open, foreground: false, preventDuplicate: false });
  assert.equal(calls[0].foreground, false);
  assert.equal(calls[0].preventDuplicate, false);
});
test('no free-form app arguments', async () => {
  const { run, calls } = fixture();
  await assert.rejects(run('open-application', { ...open, args: '--test' }));
  assert.equal(calls.length, 0);
});
test('normal and elevated terminals separate', async () => {
  const { run, calls } = fixture();
  for (const admin of [false, true]) await run('open-terminal', { admin });
  assert.deepEqual(calls.map(p => [p.mode, p.admin, p.id]), [['terminal', false, ''], ['terminal', true, '']]);
});
test('invalid privileges and options fail before native call', async () => {
  const { run, calls } = fixture();
  await assert.rejects(run('open-terminal', { admin: 'true' }));
  await assert.rejects(run('open-terminal', { admin: false, foreground: 'true' }));
  assert.equal(calls.length, 0);
});
test('graceful and force separated', async () => {
  const { run, calls } = fixture();
  for (const force of [false, true]) await run('close-local-app', { filePath, force });
  assert.deepEqual(calls.map(p => p.mode), ['close', 'force']);
});
test('no retry on uncertain or refused target', async () => {
  let n = 0;
  const { run } = fixture(async () => { n++; return 'IDENTITY_UNCONFIRMED'; });
  await assert.rejects(run('open-application', open), /IDENTITY_UNCONFIRMED/);
  assert.equal(n, 1);
});
test('native denial never changes graceful close to force', async () => {
  const { run } = fixture(async p => { assert.equal(p.mode, 'close'); return 'CLOSE_DENIED'; });
  await assert.rejects(run('close-local-app', { filePath, force: false }), /CLOSE_DENIED/);
});
test('duplicate responses match foreground option', async () => {
  for (const foreground of [true, false]) {
    const { run } = fixture(async () => foreground ? 'FOCUSED' : 'PRESENT');
    assert.equal(await run('open-application', { ...open, foreground }), true);
    if (foreground) assert.equal(await run('open-application', { ...open, foreground, preventDuplicate: false }), true);
    else await assert.rejects(run('open-application', { ...open, foreground, preventDuplicate: false }));
  }
});
test('registered identity serialized across case and close', async () => {
  let active = 0, max = 0;
  const { run } = fixture(async p => {
    active++; max = Math.max(max, active);
    await new Promise(r => setTimeout(r, 5));
    active--; return p.mode === 'close' ? 'CLOSE_REQUESTED' : 'FOCUSED';
  });
  await Promise.all([run('open-application', open), run('close-local-app', { filePath: 'shell:AppsFolder\\example_ABC!app', force: false })]);
  assert.equal(max, 1);
});
test('non-Windows rejected', async () => {
  await assert.rejects(createRegisteredActions({ platform: 'linux' }).run('open-application', open), /Windows/);
});
test('combined router preserves EXE and registered routes', async () => {
  const calls = [];
  const app = createAppActions({
    program: { run: (n, a) => calls.push(['exe', n, a]) },
    registered: { run: (n, a) => calls.push(['registered', n, a]) }
  });
  app.run('open-application', { target: 'file' });
  app.run('open-application', open);
  app.run('close-local-app', { filePath });
  app.run('close-local-app', { filePath: 'C:\\test.exe' });
  app.run('open-terminal', { admin: true });
  assert.deepEqual(calls.map(c => c[0]), ['exe', 'registered', 'registered', 'exe', 'registered']);
  assert.equal(app.has('open-local-path'), false);
});
test('native protocol is shell-free and preserves Unicode ID', async () => {
  let payload;
  const p = { mode: 'open', id: '한글.App!App', admin: false, foreground: true, preventDuplicate: true };
  const result = await nativeRequest(p, {
    exe: 'probe.exe',
    execute: (file, args, opts, cb) => {
      assert.equal(file, 'probe.exe');
      assert.equal(opts.shell, false);
      assert.deepEqual(args.slice(0, 4), ['open', '1', '1', '0']);
      return { stdin: { on() {}, end(s) { payload = s; cb(null, 'LAUNCH_REQUESTED\n', ''); } } };
    }
  });
  assert.equal(result, 'LAUNCH_REQUESTED');
  assert.equal(Buffer.from(payload.trim(), 'base64').toString('utf8'), p.id);
});

test('foreground launch must be verified, not merely requested', async()=>{const {run}=fixture(async()=> 'LAUNCH_REQUESTED');await assert.rejects(run('open-application',open),/LAUNCH_REQUESTED/);});
if(process.env.DF_II_REGISTERED_STAGE){
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const stage=process.env.DF_II_REGISTERED_STAGE,generated=fs.readFileSync(path.join(stage,'editor','lab-windows-actions.cjs'),'utf8');
 test('staged terminal handler uses independent registered router',async()=>{
  const start=generated.indexOf("ipcMain.handle('d200x:open-terminal'"),end=generated.indexOf("\n});",start)+4;
  assert.ok(start>=0&&end>start);
  const calls=[],window={webContents:{}};let handler;
  vm.runInNewContext(generated.slice(start,end),{window,ipcMain:{handle:(_n,f)=>handler=f},iiApp:{run:async(n,a)=>{calls.push([n,a]);return true;}}});
  for(const admin of [false,true])await handler({sender:window.webContents},{admin});
  assert.deepEqual(calls,[['open-terminal',{admin:false}],['open-terminal',{admin:true}]]);
 });
 test('no legacy program runtime in staged actions',()=>{
  assert.ok(!/runAppFocus|runCloseControl|appFocusSpec|focusOrLaunch|queueAppLaunch|app-focus\.cjs|app-control\.ps1/.test(generated));
  for(const f of ['app-focus.cjs','app-focus-helper.cs','app-control.ps1','build-app-focus-helper.cjs'])assert.equal(fs.existsSync(path.join(stage,'editor',f)),false,f);
  assert.equal(require(path.join(stage,'windows-registered-app.cjs')).helperPath(),path.join(stage,'ii-registered-helper.exe'));
 });
}

test('read-only registered probe preserves Fusion setup status contract',async()=>{
 const calls=[],r=createRegisteredActions({platform:'win32',request:async p=>{calls.push(p);return ['PRESENT','MISSING','IDENTITY_UNCONFIRMED'][calls.length-1];}});
 for(const expected of ['present','missing','unavailable'])assert.equal(await r.probe('shell:AppsFolder\\AutodeskInc.Fusion360'),expected);
 assert.ok(calls.every(p=>p.mode==='probe'&&p.id==='AutodeskInc.Fusion360'&&!p.foreground));
 await assert.rejects(r.probe('shell:AppsFolder\\..'));
 assert.equal(calls.length,3);
});
test('probe and launch for same AppID share serialized queue',async()=>{
 let active=0;const calls=[];
 const r=createRegisteredActions({platform:'win32',request:async p=>{
  assert.equal(active++,0);calls.push(p.mode);
  await new Promise(resolve=>setTimeout(resolve,5));active--;
  return p.mode==='probe'?'MISSING':'LAUNCH_REQUESTED';
 }});
 await Promise.all([r.probe(filePath),r.run('open-application',{...open,foreground:false})]);
 assert.deepEqual(calls,['probe','open']);
});
if(process.env.DF_II_REGISTERED_STAGE){
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const stage=process.env.DF_II_REGISTERED_STAGE;
 test('Fusion setup uses independent probe and launch without legacy loader',async()=>{
  const source=fs.readFileSync(path.join(stage,'fusion-host.cjs'),'utf8'),calls=[];
  // Evaluate just the two production adapter expressions, using the exact staged source.
  const i=source.indexOf('probe:id=>registered.probe('),j=source.indexOf(',sleep:',i);
  assert.ok(i>=0&&j>i);
  const registered={probe:async p=>{calls.push(['probe',p]);return 'missing';},run:async(n,a)=>{calls.push(['run',n,JSON.parse(JSON.stringify(a))]);return true;}};
  const deps=vm.runInNewContext('({'+source.slice(i,j)+'})',{registered});
  assert.equal(await deps.probe('AutodeskInc.Fusion360'),'missing');
  await deps.launch('AutodeskInc.Fusion360');
  assert.deepEqual(calls,[['probe','shell:AppsFolder\\AutodeskInc.Fusion360'],['run','open-application',{filePath:'shell:AppsFolder\\AutodeskInc.Fusion360',target:'appid',foreground:false,preventDuplicate:true}]]);
 });
 test('all staged first-party runtime sources are free of removed app-focus dependency',()=>{
  const bad=[];
  function scan(dir){
   for(const item of fs.readdirSync(dir,{withFileTypes:true})){
    const full=path.join(dir,item.name);
    if(item.isDirectory()){if(!['vendor','node_modules'].includes(item.name))scan(full);continue;}
    if(!item.isFile()||!/\.(?:cjs|mjs|js|cs|ps1|json|html)$/i.test(item.name)||item.name==='prepare-actions.cjs'||/\.min\.js$/.test(item.name))continue;
    if(/app-focus(?:-helper|\.cjs)|app-control\.ps1|\brunAppFocus\b/.test(fs.readFileSync(full,'utf8')))bad.push(path.relative(stage,full));
   }
  }
  scan(stage);assert.deepEqual(bad,[]);
 });
}

test('omitted terminal elevation defaults only to normal',async()=>{
 const {run,calls}=fixture();await run('open-terminal',{});await run('open-terminal',{admin:true});await assert.rejects(run('open-terminal',{admin:null}));
 assert.deepEqual(calls.map(p=>p.admin),[false,true]);
});

test('terminal native trace records success and refusal without exposing diagnostic dump',async()=>{
 const traces=[];
 let outcome='FOCUSED';
 const execute=(file,argv,opts,cb)=>({stdin:{on(){},end(){cb(null,outcome+'\n','II_TERMINAL RESTORE_BEGIN pid=123\n');}}});
 const registered=createRegisteredActions({platform:'win32',diagnostic:info=>traces.push(info),request:(p,opts)=>nativeRequest(p,{...opts,exe:'helper.exe',execute})});
 assert.equal(await registered.run('open-terminal',{admin:true}),true);
 outcome='FOCUS_DENIED';
 await assert.rejects(registered.run('open-terminal',{admin:false}),e=>e.message.includes('FOCUS_DENIED')&&!e.message.includes('RESTORE_BEGIN'));
 assert.deepEqual(traces.map(t=>[t.admin,t.result]),[[true,'FOCUSED'],[false,'FOCUS_DENIED']]);
 assert.ok(traces.every(t=>t.details.includes('pid=123')));
});
