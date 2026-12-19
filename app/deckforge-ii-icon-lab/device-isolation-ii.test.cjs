'use strict';

const assert = require('node:assert/strict');
const {EventEmitter, once} = require('node:events');
const {createDeviceHostProxy} = require('./device-host-proxy-ii.cjs');
const {runDeviceWorker} = require('./device-worker-ii.cjs');

const policy = {idleSeconds: 60, detachSeconds: 30};
const nextPolicy = {idleSeconds: 300, detachSeconds: 1};

function fakeHost({send, log, displayPolicy}) {
  return {
    attach() {
      const status = {connected: true, enabled: true, paused: false};
      send('status', status);
      return status;
    },
    detach() {
      send('status', {connected: false, enabled: false});
      log('test-detached', displayPolicy);
    },
    sync(_images, _mode, _live, pageToken) {
      send('synced', {pageToken});
      return true;
    },
    adjust() {
      send('key', {index: 0, state: 1});
      send('key', {index: 0, state: 0});
      send('key', {index: 17, state: 2, knob: true});
    },
    wake() { return true; },
    sleep() {
      log('test-sleep-start');
      return new Promise(() => {});
    }
  };
}

function fixture() {
  const children = [];
  const events = [];
  const logs = [];
  const options = {
    displayPolicy: policy,
    send: (event, value) => events.push([event, value]),
    log: (event, value) => logs.push([event, value]),
    fork(_file, [generation]) {
      const child = new EventEmitter();
      child.messages = [];
      child.postMessage = message => child.messages.push(message);
      child.kill = () => child.emit('exit', 9);
      child.reply = value => {
        const {id} = child.messages.at(-1);
        child.emit('message', {type: 'reply', generation: Number(generation), id, value});
      };
      children.push(child);
      queueMicrotask(() => child.emit('spawn'));
      return child;
    }
  };
  return {options, children, events, logs};
}

function nodeTests() {
  const {test} = require('node:test');
  const tick = () => new Promise(resolve => setImmediate(resolve));

  test('preserves request order, event order and offline policy', async () => {
    const {options, children, events} = fixture();
    const host = createDeviceHostProxy(options);
    assert.equal(Object.keys(host).length, 15); // 14 device methods plus close.
    await host.setDisplayPolicy(nextPolicy);
    assert.deepEqual(host.displayPolicy(), nextPolicy);
    assert.equal(children.length, 0);
    const attached = host.attach();
    const pages = ['one', 'two'].map(token => host.sync([], 'blank', false, token));
    await tick();
    const [child] = children;
    assert.deepEqual(child.messages[0].displayPolicy, nextPolicy);
    child.reply({connected: true});
    await attached;
    for (const [index, token] of ['one', 'two'].entries()) {
      assert.equal(child.messages[index + 1].args[3], token);
      child.emit('message', {type: 'event', generation: 1, event: 'synced', value: {pageToken: token}});
      child.reply(true);
      assert.equal(await pages[index], true);
    }
    for (const state of [1, 0, 2]) child.emit('message', {type: 'event', generation: 1, event: 'key', value: {state}});
    assert.deepEqual(events, [
      ['synced', {pageToken: 'one'}], ['synced', {pageToken: 'two'}],
      ['key', {state: 1}], ['key', {state: 0}], ['key', {state: 2}]
    ]);
    const sleeping = host.sleep();
    const waking = host.wake();
    assert.equal(child.messages.at(-1).method, 'sleep');
    child.reply(true);
    assert.equal(await sleeping, true);
    assert.equal(child.messages.at(-1).method, 'wake');
    child.reply(true);
    assert.equal(await waking, true);
    const beforeClose = events.length;
    const origPost = child.postMessage;
    let eventsAtShutdown = -1;
    child.postMessage = message => {
      if (message.type === 'shutdown') eventsAtShutdown = events.length;
      return origPost(message);
    };
    const closed = host.close();
    assert.equal(child.messages.at(-1).type, 'shutdown');
    assert.equal(eventsAtShutdown, beforeClose, 'shutdown IPC must be sent before local disconnect status publish');
    child.emit('exit', 0);
    await closed;
  });

  test('rejects pending and excess requests, discards stale events, reconnects only on attach', async () => {
    const {options, children, events, logs} = fixture();
    const host = createDeviceHostProxy({...options, queueLimit: 1});
    const attaching = host.attach();
    await tick();
    const queued = host.sleep();
    const rejected = [assert.rejects(attaching, /종료/), assert.rejects(queued, /종료/)];
    await assert.rejects(host.sleep(), /대기열/);
    children[0].emit('exit', 37);
    await Promise.all(rejected);
    assert.equal(host.status().enabled, false);
    assert.equal(events.at(-1)[0], 'status');
    assert.equal(logs.at(-1)[1].code, 37);
    assert.equal(children.length, 1);

    const reattached = host.attach();
    await tick();
    const before = events.length;
    for (const child of children) child.emit('message', {type: 'event', generation: 1, event: 'key', value: {}});
    assert.equal(events.length, before);
    children[1].reply(true);
    await reattached;
    const closed = host.close();
    children[1].emit('exit', 0);
    await closed;
    await assert.rejects(host.attach(), /종료/);
  });

  test('expires unresponsive requests and releases the generation without auto restart', async () => {
    const {options, children, logs} = fixture();
    const host = createDeviceHostProxy({...options, timeoutMs: 30});
    await assert.rejects(host.attach(), /시간 초과/);
    assert.equal(children.length, 1);
    assert.match(logs.at(-1)[1].reason, /시간 초과/);
    assert.equal(host.status().connected, false);
  });
}

async function electronTest() {
  const {app, utilityProcess} = require('electron');
  const Module = require('node:module');
  await app.whenReady();
  // Both the production host entry and proxy must be safe to import in the main process.
  const load = Module._load;
  Module._load = function(specifier, ...args) {
    assert.notEqual(specifier, 'node-hid', 'main attempted to load native HID');
    return load.call(this, specifier, ...args);
  };
  try {
    require('./device-host.cjs');

    const worker = utilityProcess.fork(require.resolve('./device-worker-ii.cjs'), ['77']);
    await once(worker, 'spawn');
    const startupReply = once(worker, 'message');
    worker.postMessage({type: 'request', generation: 77, id: 1, method: 'sleep', args: []});
    assert.deepEqual((await startupReply)[0], {type: 'reply', generation: 77, id: 1, error: 'D200X 미연결'});
    const exited = once(worker, 'exit');
    worker.postMessage({type: 'shutdown', generation: 77});
    assert.deepEqual(await exited, [0]);

    const signals = new EventEmitter();
    const events = [];
    const logs = [];
    const children = [];
    const host = createDeviceHostProxy({
      displayPolicy: policy,
      send: (event, value) => events.push([event, value]),
      log(event, value) { logs.push([event, value]); signals.emit(event, value); },
      fork(_file, [generation], options) {
        const child = utilityProcess.fork(__filename, ['--utility-fixture', generation], options);
        children.push(child);
        return child;
      }
    });
    await host.setDisplayPolicy(nextPolicy);
    assert.equal(children.length, 0);
    await host.attach();
    assert.notEqual(children[0].pid, process.pid);
    await Promise.all(['one', 'two'].map(token => host.sync([], 'blank', false, token)));
    await host.adjust(1, 1);
    assert.equal(await host.wake(), true);
    assert.deepEqual(events.filter(([kind]) => kind === 'synced').map(([, value]) => value.pageToken), ['one', 'two']);
    assert.deepEqual(events.filter(([kind]) => kind === 'key').map(([, value]) => value.state), [1, 0, 2]);

    const enteredSleep = once(signals, 'test-sleep-start');
    const sleeping = assert.rejects(host.sleep(), /종료/);
    const queued = assert.rejects(host.sync([], 'blank', false, 'queued'), /종료/);
    await enteredSleep;
    const crash = once(signals, 'usb-worker-exit');
    assert.equal(children[0].kill(), true);
    const [failure] = await crash;
    await Promise.all([sleeping, queued]);
    assert.equal(typeof failure.code, 'number');
    assert.equal(failure.expected, false);
    assert.equal(logs.some(([event]) => event === 'test-detached'), false);
    console.log('II_HID_FORCED_EXIT', JSON.stringify({...failure, detachCompleted: false}));
    assert.equal(host.status().connected, false);
    assert.equal(children.length, 1);
    await host.attach();
    assert.equal(children.length, 2);

    const graceful = once(signals, 'usb-worker-exit');
    await host.close();
    const [normalExit] = await graceful;
    assert.equal(normalExit.code, 0);
    assert.equal(normalExit.expected, true);
    const detached = logs.findIndex(([event, value]) => event === 'test-detached' && value.detachSeconds === nextPolicy.detachSeconds);
    const exitedNormally = logs.findIndex(([event, value]) => event === 'usb-worker-exit' && value === normalExit);
    assert(detached >= 0 && detached < exitedNormally, 'detach must finish before normal exit');
    console.log('II_HID_NORMAL_EXIT', JSON.stringify({...normalExit, detachCompleted: true, detachSeconds: logs[detached][1].detachSeconds}));
    assert.equal(Object.keys(require.cache).some(filename => /[\\/]node-hid[\\/]/i.test(filename)), false);
    console.log('II_HID_ISOLATION_OK: real utilityProcess, forced exit, pending cleanup, order, manual reconnect, clean exit, no main HID');
  } finally {
    Module._load = load;
  }
}

if (process.argv.includes('--utility-fixture')) {
  runDeviceWorker(process.parentPort, Number(process.argv.at(-1)), fakeHost);
} else if (process.versions.electron) {
  const {app} = require('electron');
  const timeout = setTimeout(() => { console.error('utilityProcess test timed out'); app.exit(1); }, 25000);
  electronTest().then(() => { clearTimeout(timeout); app.exit(0); }, error => {
    clearTimeout(timeout);
    console.error(error);
    app.exit(1);
  });
} else {
  nodeTests();
}

