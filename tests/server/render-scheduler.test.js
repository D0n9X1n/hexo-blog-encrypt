'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { scryptSync } = require('node:crypto');
const { scrypt } = require('../../src/browser/scrypt');
globalThis.crypto ||= require('node:crypto').webcrypto;

const password = Uint8Array.of(1), salt = Uint8Array.of(2);
const derive = () => scrypt(password, salt, 8192, 1, 1, 32); // Eight checkpoints.
const expected = scryptSync(password, salt, 32, { N: 8192, r: 1, p: 1 });

// Deterministic frame clock, real event-loop turns. Record registration,
// firing and cancellation independently, including a frame that fires inline.
function platform(t, fault, clockStep = fault === 'reject' ? 1 : 20) {
  const timer = globalThis.setTimeout, clear = globalThis.clearTimeout;
  const events = [], frames = new Map(), timers = new Set();
  let clock = 100, id = 0, peak = 0;
  const doc = { hidden: fault === 'hidden' };
  function install(name, value) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => { if (prior) Object.defineProperty(globalThis, name, prior); else delete globalThis[name]; });
  }
  install('document', doc);
  install('performance', { now: () => (clock += clockStep) });
  install('scheduler', { yield: async () => {
    events.push('native');
    if (fault === 'reject') throw Error('native failed');
    await new Promise(resolve => timer(resolve, 0));
  } });
  install('requestAnimationFrame', cb => {
    events.push('request');
    if (fault === 'register') throw Error('frame registration failed');
    const handle = ++id;
    frames.set(handle, cb); peak = Math.max(peak, frames.size);
    if (fault === 'hide mid-wait' && id === 1) doc.hidden = true;
    else if (fault === 'sync') { frames.delete(handle); cb(); }
    else if (fault !== 'stall' && fault !== 'cancel throws') timer(() => {
      if (!frames.delete(handle)) return;
      events.push('frame'); cb(clock);
    }, 0);
    return handle;
  });
  install('cancelAnimationFrame', handle => {
    events.push(frames.delete(handle) ? 'cancel' : 'cancel fired');
    if (fault === 'cancel throws') throw Error('cancel failed');
  });
  install('setTimeout', (fn, ms, ...args) => {
    if (ms > 0 && fault === 'timer setup') throw Error('timer registration failed');
    const handle = timer(() => {
      timers.delete(handle); events.push(ms > 0 ? 'watchdog' : 'timer');
      if (ms === 0) doc.hidden = false;
      fn(...args);
    }, ms > 0 ? 4 : 0);
    timers.add(handle); return handle;
  });
  install('clearTimeout', handle => {
    events.push(timers.delete(handle) ? 'clear' : 'clear fired'); clear(handle);
    if (fault === 'clear throws') throw Error('clear failed');
  });
  return { events, frames, timers, peak: () => peak };
}

for (const fault of ['normal', 'hidden', 'hide mid-wait', 'stall', 'sync', 'register', 'timer setup', 'cancel throws', 'clear throws']) {
  test(`render-aware checkpoints: ${fault}`, async t => {
    const { events, frames, timers } = platform(t, fault);
    assert.deepEqual(Buffer.from(await derive()), expected);
    assert.ok(events.includes('request'), events.join(','));
    assert.equal(frames.size, 0); assert.equal(timers.size, 0);
    assert.ok(!events.includes('cancel fired') && !events.includes('clear fired'), events.join(','));
    const count = name => events.filter(e => e === name).length;
    if (fault === 'normal' || fault === 'clear throws') {
      assert.ok(count('frame') >= 2); assert.equal(count('clear'), count('frame')); assert.equal(count('watchdog'), 0);
    } else if (fault === 'hidden') {
      assert.equal(events[0], 'timer'); assert.ok(count('frame') > 0);
    } else if (fault === 'hide mid-wait') {
      assert.ok(events.indexOf('cancel') > events.indexOf('watchdog'));
      assert.ok(events.indexOf('frame') > events.indexOf('timer'), events.join(','));
    } else {
      assert.equal(count('request'), 1); assert.ok(count('timer') >= 5, events.join(','));
      if (fault === 'stall' || fault === 'cancel throws') { assert.equal(count('watchdog'), 1); assert.equal(count('cancel'), 1); }
    }
  });
}

test('native rejection retires the scheduler for the rest of this job', async t => {
  const { events, frames, timers } = platform(t, 'reject');
  assert.deepEqual(Buffer.from(await derive()), expected);
  assert.deepEqual(events, ['request', 'frame', 'clear', 'native', ...Array(7).fill('timer')]);
  assert.equal(frames.size + timers.size, 0);
});

test('injected checkpoint propagates its error without consulting the platform', async t => {
  const { events } = platform(t);
  const err = Error('checkpoint rejected');
  let scratch;
  await assert.rejects(scrypt(password, salt, 8192, 1, 1, 32, (_, arrays) => {
    scratch = arrays; throw err;
  }), e => e === err);
  assert.ok(scratch.length === 5 && scratch.every(a => a.every(x => !x)));
  assert.deepEqual(events, []);
});

for (const fail of [false, true]) {
  test(`concurrent frame waits isolate ${fail ? 'one HMAC failure' : 'two successes'}`, async t => {
    const { events, frames, timers, peak } = platform(t);
    const subtle = Object.getPrototypeOf(globalThis.crypto.subtle), sign = subtle.sign;
    const error = Error('final HMAC failed');
    t.after(() => { subtle.sign = sign; });
    subtle.sign = function (alg, key, data) {
      if (fail && data.length === 128 * 2 + 4) throw error;
      return sign.call(this, alg, key, data);
    };
    const [a, b] = await Promise.allSettled([derive(), scrypt(password, salt, 8192, 2, 1, 32)]);
    assert.deepEqual(Buffer.from(a.value), expected);
    if (fail) assert.equal(b.reason, error);
    else assert.deepEqual(Buffer.from(b.value), scryptSync(password, salt, 32, { N: 8192, r: 2, p: 1 }));
    assert.equal(peak(), 2); assert.equal(frames.size + timers.size, 0);
    assert.ok(!events.includes('cancel fired') && !events.includes('clear fired'));
  });
}

for (const step of [11, 12]) {
  test(`after ${step} ms, use ${step === 11 ? 'a native task' : 'the next frame'}`, async t => {
    const { events, frames, timers } = platform(t, 'normal', step);
    assert.deepEqual(Buffer.from(await derive()), expected);
    const turns = events.filter(e => e === 'frame' || e === 'native' || e === 'timer' || e === 'watchdog');
    // Just before the deadline we still yield through the native scheduler;
    // at the deadline the next checkpoint must give the browser a frame.
    assert.deepEqual(turns, step === 11 ? Array(4).fill(['frame', 'native']).flat() : Array(8).fill('frame'));
    assert.equal(frames.size + timers.size, 0);
  });
}
