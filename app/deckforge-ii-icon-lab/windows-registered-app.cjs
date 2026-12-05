'use strict';
const path = require('node:path');
const { execFile } = require('node:child_process');

const APP_PREFIX = 'shell:AppsFolder\\';

function appId(value) {
  if (typeof value !== 'string' || !value.startsWith(APP_PREFIX)) throw Error('등록 앱 경로가 아닙니다.');
  const id = value.slice(APP_PREFIX.length);
  if (!id || id.length > 512 || id.trim() !== id || /[\x00-\x1f\x7f\\/:"<>|?*]/.test(id) || id === '.' || id === '..') {
    throw Error('잘못된 AppID');
  }
  return id;
}

function helperPath(directory = __dirname) {
  const parent = path.dirname(directory);
  const physical = path.basename(directory) === 'app.asar' ? directory + '.unpacked' : path.basename(parent) === 'app.asar' ? path.join(parent + '.unpacked', path.basename(directory)) : directory;
  return path.join(physical, 'ii-registered-helper.exe');
}

function nativeRequest(p, { exe = helperPath(), execute = execFile, onDiagnostic } = {}) {
  const argv = [p.mode, p.foreground ? '1' : '0', p.preventDuplicate ? '1' : '0', p.admin ? '1' : '0', String(process.pid)];
  return new Promise((resolve, reject) => {
    const child = execute(exe, argv, { shell: false, windowsHide: true, timeout: p.admin ? 120000 : 20000, maxBuffer: 65536, encoding: 'utf8' }, (error, stdout, stderr) => {
      const result=String(stdout||'').trim(),details=String(stderr||'').trim();
      if(p.mode==='terminal'){
        Promise.resolve().then(()=>onDiagnostic?.({admin:p.admin,foreground:p.foreground,preventDuplicate:p.preventDuplicate,result,details,error:error?String(error.message||error):null})).catch(()=>{}).then(()=>{
          if(error)reject(Error('터미널 제어 도우미 실행 실패: '+(error.killed?'시간 초과':String(error.code||'실행 오류'))));
          else resolve(result);
        });
      }else if(error)reject(Error(details||error.message));
      else resolve(result);
    });
    child.stdin.on('error', reject);
    child.stdin.end(Buffer.from(p.id || '', 'utf8').toString('base64') + '\n');
  });
}

function createRegisteredActions({ platform = process.platform, request = nativeRequest, diagnostic } = {}) {
  const pending = new Map();
  function queue(key, task) {
    const next = (pending.get(key) || Promise.resolve()).catch(() => {}).then(task);
    pending.set(key, next);
    const clear = () => { if (pending.get(key) === next) pending.delete(key); };
    next.then(clear, clear);
    return next;
  }
  function options(a) {
    for (const k of ['foreground', 'preventDuplicate']) {
      if (a[k] !== undefined && typeof a[k] !== 'boolean') throw Error('잘못된 실행 옵션');
    }
    return { foreground: a.foreground !== false, preventDuplicate: a.preventDuplicate !== false };
  }
  async function run(name, a) {
    if (platform !== 'win32') throw Error('Windows에서만 지원합니다.');
    if (!a || typeof a !== 'object') throw Error('잘못된 등록 앱 요청');
    let p, key, accepted;
    if (name === 'open-terminal') {
      // Omitted admin means normal, not elevated. Reject malformed explicit values.
      if (a.admin !== undefined && typeof a.admin !== 'boolean') throw Error('터미널 권한을 지정하세요.');
      const admin = a.admin === true;
      p = { mode: 'terminal', id: '', admin, ...options(a) };
      key = 'terminal:' + admin;
    } else if (name === 'open-application' && a.target === 'appid') {
      if (a.args != null && (typeof a.args !== 'string' || a.args.trim())) throw Error('등록 앱에 실행 인수를 지정할 수 없습니다.');
      p = { mode: 'open', id: appId(a.filePath), admin: false, ...options(a) };
      key = 'appid:' + p.id.toLowerCase();
    } else if (name === 'close-local-app') {
      if (typeof a.force !== 'boolean') throw Error('종료 유형을 지정하세요.');
      p = { mode: a.force ? 'force' : 'close', id: appId(a.filePath), admin: false, foreground: false, preventDuplicate: false };
      key = 'appid:' + p.id.toLowerCase();
    } else throw Error('지원하지 않는 등록 앱 액션');

    accepted = p.mode === 'close'
      ? ['CLOSE_REQUESTED']
      : p.mode === 'force'
      ? ['TERMINATED']
      : [...(p.foreground ? ['FOCUSED'] : ['LAUNCH_REQUESTED']), ...(!p.foreground && p.preventDuplicate ? ['PRESENT'] : [])];

    return queue(key, async () => {
      const result = await request(p,p.mode==='terminal'?{onDiagnostic:diagnostic}:undefined);
      if (!accepted.includes(result)) throw Error('등록 앱 실행/종료 결과 미확인: ' + result);
      return true;
    });
  }
  async function probe(filePath) {
    if (platform !== 'win32') throw Error('Windows에서만 지원합니다.');
    const id=appId(filePath);
    return queue('appid:'+id.toLowerCase(),async()=>{
      const result=await request({mode:'probe',id,admin:false,foreground:false,preventDuplicate:true});
      if(result==='PRESENT')return 'present';
      if(result==='MISSING')return 'missing';
      if(result==='IDENTITY_UNCONFIRMED')return 'unavailable';
      throw Error('등록 앱 실행 상태 미확인: '+result);
    });
  }
  return { run, probe };
}

function createAppActions({ program, registered = createRegisteredActions() } = {}) {
  if (!program || typeof program.run !== 'function') throw TypeError('EXE program actions required');
  return {
    has: name => ['open-application', 'close-local-app', 'open-terminal'].includes(name),
    run(name, a) {
      if (name === 'open-terminal' || (name === 'open-application' && a?.target === 'appid') || (name === 'close-local-app' && typeof a?.filePath === 'string' && a.filePath.startsWith(APP_PREFIX))) {
        return registered.run(name, a);
      }
      if (name === 'open-application' || name === 'close-local-app') {
        return program.run(name, a);
      }
      throw Error('지원하지 않는 프로그램 액션');
    }
  };
}

module.exports = { appId, helperPath, nativeRequest, createRegisteredActions, createAppActions };
