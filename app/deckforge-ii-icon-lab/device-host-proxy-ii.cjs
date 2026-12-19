'use strict';

const path = require('node:path');
const {validateDisplayPolicy} = require('./device-policy-ii.cjs');

const DEVICE_WORKER_SERVICE = 'DeckForge II USB/HID';
const EVENTS = new Set(['status', 'key', 'synced', 'error-message']);
const DISCONNECTED = {connected: false, message: '연결 버튼을 누르세요.', enabled: false, paused: false};

function createDeviceHostProxy({
  fork, send, log, displayPolicy, lockRecoveryFile,
  timeoutMs = 15000, shutdownMs = 3000, queueLimit = 32
}) {
  let policy = validateDisplayPolicy(displayPolicy);
  let status = DISCONNECTED;
  let current = null;
  let generation = 0;
  let nextId = 0;
  let closed = false;

  function publish(value) {
    status = value;
    send('status', value);
  }

  function rejectPending(worker, error) {
    for (const request of [worker.active, ...worker.queue]) {
      if (!request) continue;
      clearTimeout(request.timer);
      request.reject(error);
    }
    worker.active = null;
    worker.queue.length = 0;
  }

  function abort(worker, reason) {
    if (worker.stopping) return;
    worker.stopping = true;
    worker.reason = reason;
    rejectPending(worker, Error(reason));
    publish({...DISCONNECTED, message: '장치 통신 종료 · 수동으로 다시 연결하세요.'});
    worker.child.kill();
  }

  function pump(worker) {
    if (worker.stopping || !worker.spawned || worker.active || !worker.queue.length) return;
    const request = worker.active = worker.queue.shift();
    try {
      worker.child.postMessage(request.message);
    } catch (error) {
      abort(worker, String(error.message || error));
    }
  }

  function start() {
    const id = ++generation;
    const child = fork(path.join(__dirname, 'device-worker-ii.cjs'), [String(id)], {serviceName: DEVICE_WORKER_SERVICE});
    const worker = {id, child, queue: [], active: null, spawned: false, stopping: false, expected: false};
    current = worker;
    worker.exited = new Promise(resolve => child.once('exit', code => {
      clearTimeout(worker.shutdownTimer);
      const active = current === worker;
      if (active) current = null;
      const reason = worker.reason || (worker.expected && code === 0 ? 'shutdown' : 'unexpected-exit');
      rejectPending(worker, Error('장치 통신 프로세스 종료: ' + reason));
      log('usb-worker-exit', {generation: id, code, reason, expected: worker.expected && code === 0});
      if (active && !worker.expected && !worker.stopping) {
        publish({...DISCONNECTED, message: '장치 통신 종료 · 수동으로 다시 연결하세요.'});
      }
      resolve();
    }));
    child.once('spawn', () => {
      worker.spawned = true;
      if (worker.expected) requestShutdown(worker);
      else pump(worker);
    });
    child.on('error', (type, location) => {
      worker.reason ||= String(type || 'worker-error');
      log('usb-worker-error', {generation: id, reason: worker.reason, location});
    });
    child.on('message', message => {
      if (current !== worker || message?.generation !== id) return;
      if (message.type === 'log') {
        log(message.event, message.value);
        return;
      }
      if (worker.stopping) return;
      if (message.type === 'event' && EVENTS.has(message.event)) {
        if (message.event === 'status') publish(message.value);
        else send(message.event, message.value);
      }
      const request = worker.active;
      if (message.type !== 'reply' || !request || request.message.id !== message.id) return;
      clearTimeout(request.timer);
      worker.active = null;
      if (message.error !== undefined) request.reject(Error(message.error));
      else request.resolve(message.value);
      pump(worker);
    });
    return worker;
  }

  function request(method, args = []) {
    const worker = current;
    if (closed || !worker || worker.stopping) return Promise.reject(Error('D200X 미연결'));
    if (worker.queue.length >= queueLimit) return Promise.reject(Error('장치 요청 대기열이 가득 찼습니다.'));
    return new Promise((resolve, reject) => {
      const message = {type: 'request', generation: worker.id, id: ++nextId, method, args};
      if (method === 'attach') Object.assign(message, {displayPolicy: policy, lockRecoveryFile});
      const entry = {message, resolve, reject};
      entry.timer = setTimeout(() => {
        const reason = '장치 요청 응답 시간 초과: ' + method;
        if (worker.active === entry || !worker.spawned) {
          abort(worker, reason);
        } else {
          const index = worker.queue.indexOf(entry);
          if (index !== -1) worker.queue.splice(index, 1);
          reject(Error(reason));
        }
      }, timeoutMs);
      worker.queue.push(entry);
      pump(worker);
    });
  }

  async function attach() {
    if (closed || current?.stopping) throw Error('장치 통신 종료 중');
    if (!current) {
      try {
        start();
      } catch (error) {
        log('usb-worker-error', {generation, reason: String(error.message || error)});
        throw error;
      }
    }
    return request('attach');
  }

  function requestShutdown(worker) {
    if (!worker.spawned) return;
    try {
      worker.child.postMessage({type: 'shutdown', generation: worker.id});
    } catch (error) {
      worker.reason = String(error.message || error);
      worker.child.kill();
    }
  }

  function close() {
    closed = true;
    const worker = current;
    if (!worker) return Promise.resolve();
    if (worker.stopping) return worker.expected ? worker.closed : Promise.resolve();

    worker.expected = worker.stopping = true;
    worker.closed = Promise.race([worker.exited, new Promise(resolve => {
      worker.shutdownTimer = setTimeout(() => {
        worker.reason = 'shutdown-timeout';
        log('usb-worker-error', {generation: worker.id, reason: worker.reason});
        worker.child.kill();
        resolve();
      }, shutdownMs);
    })]);
    // Dispatch shutdown before local logging/renderer IPC so Windows session-end
    // gives the worker maximum time to write the saved sleep timer before exit.
    requestShutdown(worker);
    rejectPending(worker, Error('장치 통신 종료 중'));
    publish({...DISCONNECTED, message: '연결 해제'});
    return worker.closed;
  }

  return {
    attach,
    detach: () => current ? request('detach') : undefined,
    sync: (...args) => current ? request('sync', args) : false,
    status: () => ({...status}),
    setPaused: value => request('setPaused', [value]),
    traceProbeAction: name => {
      if (current && !current.stopping) void request('traceProbeAction', [name]).catch(error => {
        log('usb-probe-trace-error', {message: error.message});
      });
    },
    lockProbeStart: (...args) => request('lockProbeStart', args),
    lockProbeUnlock: () => request('lockProbeUnlock'),
    brightness: value => request('brightness', [value]),
    adjust: (...args) => request('adjust', args),
    sleep: () => request('sleep'),
    wake: () => request('wake'),
    displayPolicy: () => ({...policy}),
    async setDisplayPolicy(value) {
      const next = validateDisplayPolicy(value);
      if (current && !current.stopping && !closed) await request('setDisplayPolicy', [next]);
      policy = next;
      return {...policy};
    },
    close
  };
}

module.exports = {createDeviceHostProxy, DEVICE_WORKER_SERVICE};

