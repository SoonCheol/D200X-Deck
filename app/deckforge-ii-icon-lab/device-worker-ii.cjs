'use strict';

const fs = require('node:fs');

const METHODS = new Set([
  'attach', 'detach', 'sync', 'setPaused', 'traceProbeAction', 'lockProbeStart',
  'lockProbeUnlock', 'brightness', 'adjust', 'sleep', 'wake', 'setDisplayPolicy'
]);

function runDeviceWorker(port, generation, createHost) {
  const post = message => port.postMessage({...message, generation});
  let host;
  let stopping = false;

  port.on('message', async ({data: request}) => {
    if (request?.generation !== generation || stopping) return;
    if (request.type === 'shutdown') {
      stopping = true;
      try {
        host?.detach();
      } catch (error) {
        post({type: 'log', event: 'usb-worker-detach-error', value: {message: String(error.message || error)}});
        process.exitCode = 1;
      }
      process.exit(process.exitCode || 0);
    }
    if (request.type !== 'request') return;

    try {
      if (!host) {
        if (request.method !== 'attach') throw Error('D200X 미연결');
        host = createHost({
          send: (event, value) => post({type: 'event', event, value}),
          log: (event, value) => post({type: 'log', event, value}),
          displayPolicy: request.displayPolicy,
          lockRecoveryFile: request.lockRecoveryFile
        });
      }
      if (!METHODS.has(request.method)) throw Error('지원하지 않는 장치 요청');
      const value = await host[request.method](...request.args);
      post({type: 'reply', id: request.id, value});
    } catch (error) {
      post({type: 'reply', id: request.id, error: String(error.message || error)});
    }
  });
}

if (require.main === module) {
  runDeviceWorker(process.parentPort, Number(process.argv.at(-1)), ({lockRecoveryFile, ...options}) => {
    const lockRecovery = {
      pending: () => fs.existsSync(lockRecoveryFile),
      set: value => {
        if (value) fs.writeFileSync(lockRecoveryFile, 'LOCKSCREEN diagnostic recovery');
        else fs.rmSync(lockRecoveryFile, {force: true});
      }
    };
    return require('./device-host.cjs').createDeviceHost({...options, lockRecovery});
  });
}

module.exports = {runDeviceWorker};

