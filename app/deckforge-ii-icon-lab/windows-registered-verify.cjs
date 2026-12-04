'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
if (process.platform !== 'win32') throw Error('Windows compiler required');
const compiler = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ii-registered-'));
try {
  const exe = path.join(dir, 'ii-registered-helper.exe');
  execFileSync(compiler, ['/nologo', '/platform:x64', '/target:exe', '/optimize+', '/codepage:65001', '/out:' + exe, path.join(__dirname, 'windows-registered-native.cs')], { stdio: 'inherit' });
  const result = execFileSync(exe, ['--self-test'], { encoding: 'utf8', timeout: 5000 });
  if (result.trim() !== 'II_REGISTERED_HELPER_SELFTEST_OK') throw Error('Registered helper self-test failed');
  console.log(result.trim());
  const bad = require('node:child_process').spawnSync(exe, ['open', '1', '1', '0', String(process.pid)], { input: Buffer.from('..').toString('base64') + '\n', encoding: 'utf8', timeout: 5000 });
  if (bad.status !== 1 || !/Invalid AppID/.test(bad.stderr)) throw Error('Native invalid identity check failed');
  console.log('II_REGISTERED_INVALID_ID_REJECTED');
  const probe=require('node:child_process').spawnSync(exe,['probe','0','1','0',String(process.pid)],{input:Buffer.from('DeckForge.Nonexistent_'+require('node:crypto').randomUUID()).toString('base64')+'\n',encoding:'utf8',timeout:10000});
  if(probe.status!==0||probe.stdout.trim()!=='IDENTITY_UNCONFIRMED')throw Error('Native read-only probe failed: '+probe.stdout+' '+probe.stderr);
  console.log('II_REGISTERED_PROBE_OK: unresolved classic identity is not reported missing');
  if (process.argv[2]) {
    const stage = path.resolve(process.argv[2]);
    if (!fs.statSync(stage).isDirectory() || !fs.statSync(path.join(stage, 'windows-registered-app.cjs')).isFile()) throw Error('Registered app module stage missing');
    fs.copyFileSync(exe, path.join(stage, 'ii-registered-helper.exe'));
    console.log('II_REGISTERED_NATIVE_STAGE_OK: x64 verified helper staged with module');
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
