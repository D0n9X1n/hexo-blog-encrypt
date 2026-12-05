'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pbkdf2Sync } = require('node:crypto');

globalThis.crypto ||= require('node:crypto').webcrypto;
const proto = Object.getPrototypeOf(globalThis.crypto.subtle);
const cases = require('../fixtures/rfc7914.json');
const { hmacKey, blocks, mix, scrypt } = require('../../src/browser/scrypt');

test('HMAC expansion matches PBKDF2-SHA256 with one iteration for 1025 bytes', async () => {
  const salt = Uint8Array.of(0xff, 0, 0x80, 1);
  for (const password of ['', '\0', ' pa\0ss-é-密 ']) {
    const bytes = Buffer.from(password);
    const expected = pbkdf2Sync(password, salt, 1, 1025, 'sha256');
    const result = await blocks(await hmacKey(bytes), salt, 1025);
    assert.deepEqual(Buffer.from(result), expected);
    assert.deepEqual(bytes, Buffer.from(password));
    assert.deepEqual(salt, Uint8Array.of(0xff, 0, 0x80, 1));
  }
});

test('hmacKey returns a non-extractable key for empty and non-empty passwords', async () => {
  for (const password of ['', 'secret-pw']) {
    const key = await hmacKey(Buffer.from(password));
    assert.equal(key.extractable, false);
    await assert.rejects(globalThis.crypto.subtle.exportKey('raw', key));
  }
});

test('a trailing zero on a short HMAC key is equivalent to RFC 2104 key padding', async () => {
  const sign = async password => globalThis.crypto.subtle.sign(
    'HMAC', await hmacKey(Buffer.from(password)), Uint8Array.of(1, 2, 3)
  );
  assert.deepEqual(await sign('short'), await sign('short\0'));
});

test('a failed second HMAC block wipes the message and the first digest', async () => {
  const original = proto.sign;
  const key = await hmacKey(Uint8Array.of(1));
  let message, digest;
  try {
    proto.sign = async function (algorithm, key, data) {
      if (digest) throw new Error('injected sign failure');
      message = data;
      digest = new Uint8Array(await original.call(this, algorithm, key, data));
      assert.ok(message.some(x => x !== 0) && digest.some(x => x !== 0));
      return digest.buffer;
    };
    await assert.rejects(blocks(key, Uint8Array.of(2), 33), /injected sign failure/);
    assert.ok(message.every(x => x === 0));
    assert.ok(digest.every(x => x === 0));
  } finally {
    proto.sign = original;
  }
});

test('BlockMix matches RFC 7914 section 9 without modifying its input words', () => {
  const input = Buffer.from(
    'f7ce0b653d2d72a4108cf5abe912ffdd777616dbbb27a70e8204f3ae2d0f6fad' +
    '89f68f4811d1e87bcc3bd7400a9ffd29094f0184639574f39ae5a1315217bcd7' +
    '894991447213bb226c25b54da86370fbcd984380374666bb8ffcb5bf40c254b06' +
    '7d27c51ce4ad5fed829c90b505a571b7f4d1cad6a523cda770e67bceaaf7e89', 'hex');
  const expected =
    'a41f859c6608cc993b81cacb020cef05044b2181a2fd337dfd7b1c6396682f29' +
    'b4393168e3c9e6bcfe6bc5b7a06d96bae424cc102c91745c24ad673dc7618f81' +
    '20edc975323881a80540f64c162dcd3c21077cfe5f8d5fe2b1a4168f953678b7' +
    '7d3b3d803b60e4ab920996e59b4d53b65d2a225877d5edf5842cb9f14eefe425';
  const src = Uint32Array.from({ length: 32 }, (_, i) => input.readUInt32LE(4 * i));
  const before = src.slice();
  const dst = new Uint32Array(32);
  mix(src, dst, new Uint32Array(16), new Uint32Array(16));
  const output = Buffer.alloc(input.length);
  dst.forEach((word, i) => output.writeUInt32LE(word, i * 4));
  assert.equal(output.toString('hex'), expected);
  assert.deepEqual(src, before);
});

test('scrypt matches the first three RFC 7914 section 12 vectors', async () => {
  for (const [P, S, N, r, p, expected] of cases) {
    const result = await scrypt(Buffer.from(P), Buffer.from(S), N, r, p, 64);
    assert.equal(Buffer.from(result).toString('hex'), expected);
  }
});

test('scrypt yields to an independent timer every 2048 steps by default', async () => {
  const original = globalThis.setTimeout;
  let slices = 0, beats = 0, done = false;
  try {
    globalThis.setTimeout = (callback, ms, ...args) => {
      if (ms === 0) {
        slices++;
        original(() => { if (!done) beats++; }, 0);
      }
      return original(callback, ms, ...args);
    };
    await scrypt(Buffer.from('pleaseletmein'), Buffer.from('SodiumChloride'), 16384, 8, 1, 64);
    done = true;
    assert.deepEqual([slices, beats], [16, 16]);
  } finally {
    globalThis.setTimeout = original;
  }
});

for (const fail of [false, true]) {
  test(`scrypt yields across lanes and wipes all scratch on ${fail ? 'rejection' : 'success'}`, async () => {
    const password = Uint8Array.of(1), salt = Uint8Array.of(2);
    const steps = [];
    let refs = [];
    const checkpoint = async (step, owned) => {
      steps.push(step);
      if (refs.length) refs.forEach((a, i) => assert.equal(a, owned[i]));
      refs = owned.slice();
      assert.deepEqual(refs.map(a => a.length), [128 * 4, 512 * 32, 2 * 32, 16, 16]);
      assert.ok(refs.some(a => a.some(x => x !== 0)));
      if (fail && step === 4096) throw new Error('injected checkpoint failure');
    };
    const result = scrypt(password, salt, 512, 1, 4, 64, checkpoint);
    if (fail) await assert.rejects(result, /injected checkpoint failure/);
    else await result;
    assert.deepEqual(steps, [2048, 4096]);
    assert.ok(refs.length === 5 && refs.every(a => a.every(x => x === 0)));
    assert.deepEqual(password, Uint8Array.of(1));
    assert.deepEqual(salt, Uint8Array.of(2));
  });
}
