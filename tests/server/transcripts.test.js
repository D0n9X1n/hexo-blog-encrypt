'use strict';

globalThis.crypto ||= require('node:crypto').webcrypto;
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDecipheriv, createHmac } = require('node:crypto');
const { probe, openRaw } = require('../helpers/crypto-probe');
const { badFrames } = require('../helpers/bad-frames');
const { tryDecryptWithKey } = require('../../src/browser/crypto');
const { parseWire } = require('../../src/browser/wire');
const { deriveIKM, makeFrame, seal } = require('../../src/server/crypto');
const { headerFor } = require('../../src/server/format');
const vectors = require('../fixtures/sp1-vectors.json');

const bytes = hex => Buffer.from(hex, 'hex');
const text = hex => bytes(hex).toString('utf8');
const kdfs = [
  { algorithm: 'pbkdf2-sha256', iterations: 100000 },
  { algorithm: 'pbkdf2-sha512', iterations: 100000 },
  { algorithm: 'scrypt', N: 32768, r: 8, p: 3 },
];

function rawFor(v, kdf) {
  return {
    format: '5', iterations: String(kdf.N ?? kdf.iterations),
    saltHex: v.salt, nonceHex: v.nonce, ciphertextHex: v.envelope,
  };
}

for (const [index, v] of vectors.entries()) {
  const kdf = kdfs[index];
  const password = text(v.password);
  const plaintext = text(v.plain);

  test(`${kdf.algorithm}: Web Crypto reproduces the transcript and opens only with the right password`, async () => {
    assert.equal(Buffer.from(password, 'utf8').toString('hex'), v.password);
    assert.equal(Buffer.from(plaintext, 'utf8').toString('hex'), v.plain);
    const transcript = await probe(v);
    const expectedFields = Object.keys(v).filter(name => name !== 'password' && name !== 'prk');
    assert.deepEqual(Object.keys(transcript).sort(), expectedFields.sort());
    for (const [name, value] of Object.entries(transcript)) assert.equal(value, v[name], name);
    const raw = rawFor(v, kdf);
    const { ok, plaintext: opened } = await openRaw(raw, password);
    assert.deepEqual({ ok, plaintext: opened }, { ok: true, plaintext });
    assert.deepEqual(await openRaw(raw, 'wrong'), { ok: false });
  });

  test(`${kdf.algorithm}: Node produces the Python envelope and authenticates the full AAD`, async () => {
    const salt = bytes(v.salt), nonce = bytes(v.nonce);
    const frame = makeFrame(plaintext);
    const ikm = await deriveIKM(password, salt, kdf);
    const envelope = seal(frame, ikm, headerFor(kdf), salt, nonce);
    for (const [name, value] of Object.entries({
      frame, ikm, envelope, header: envelope.subarray(0, 16), commitment: envelope.subarray(16, 48),
      ciphertext: envelope.subarray(48, -16), tag: envelope.subarray(-16),
    })) assert.equal(value.toString('hex'), v[name], name);
    assert.equal(createHmac('sha256', bytes(v.aad)).update(ikm).digest('hex'), v.prk);

    function authenticate(aad) {
      const decipher = createDecipheriv('aes-256-gcm', bytes(v.encKey), nonce);
      decipher.setAAD(bytes(aad));
      decipher.setAuthTag(envelope.subarray(-16));
      return Buffer.concat([decipher.update(envelope.subarray(48, -16)), decipher.final()]);
    }
    assert.deepEqual(authenticate(v.auth), frame);
    assert.throws(() => authenticate(v.aad));
  });
}

test('v5 size limits abort before hex decoding or any Web Crypto work', async () => {
  const proto = Object.getPrototypeOf(globalThis.crypto.subtle);
  const originals = new Map();
  let cryptoCalls = 0, decodeCalls = 0;
  try {
    for (const name of ['importKey', 'deriveBits', 'deriveKey', 'sign', 'decrypt']) {
      const original = proto[name];
      originals.set(name, original);
      proto[name] = function (...args) {
        cryptoCalls++;
        return original.apply(this, args);
      };
    }
    const v = vectors[0];
    for (const length of [638, 34603138]) {
      const raw = { ...rawFor(v, kdfs[0]), ciphertextHex: v.envelope.slice(0, length).padEnd(length, '0') };
      assert.deepEqual(parseWire(raw, () => { decodeCalls++; throw Error('unexpected decode'); }), { ok: false });
      assert.deepEqual(await openRaw(raw, text(v.password)), { ok: false });
      assert.equal(decodeCalls, 0, `hex length ${length}`);
      assert.equal(cryptoCalls, 0, `hex length ${length}`);
    }
  } finally {
    for (const [name, original] of originals) proto[name] = original;
  }
});

async function cachedKey(v, raw) {
  const { ok, key } = await openRaw(raw, text(v.password));
  assert.equal(ok, true);
  const cached = structuredClone(key);
  assert.deepEqual(await tryDecryptWithKey({ wire: parseWire(raw).wire, key: cached }), {
    ok: true, plaintext: text(v.plain),
  });
  return cached;
}

async function assertRejected(raw, password, key, label) {
  const { ok, wire } = parseWire(raw);
  assert.equal(ok, true, label);
  assert.deepEqual(await openRaw(raw, password), { ok: false }, `password: ${label}`);
  assert.deepEqual(await tryDecryptWithKey({ wire, key }), { ok: false }, `cached: ${label}`);
}

test('both readers reject all five authenticated but invalid frames', async () => {
  const v = vectors[0];
  const key = await cachedKey(v, rawFor(v, kdfs[0]));
  const frames = badFrames(v);
  assert.equal(frames.length, 5);
  for (const [i, raw] of frames.entries()) await assertRejected(raw, text(v.password), key, `frame ${i}`);
});

for (const [i, v] of vectors.slice(0, 2).entries()) {
  test(`${kdfs[i].algorithm}: both readers reject a KDF flip at the same cost and single-byte mutations`, async () => {
    const raw = rawFor(v, kdfs[i]);
    const key = await cachedKey(v, raw);
    for (const [label, field, offset, mask] of [
      ['KDF', 'ciphertextHex', 5, 3], // 01 <-> 02; leave the decimal iteration count alone
      ['salt', 'saltHex', 0, 1], ['nonce', 'nonceHex', 0, 1],
      ['commitment', 'ciphertextHex', 16, 1], ['ciphertext', 'ciphertextHex', 48, 1],
      ['tag', 'ciphertextHex', v.envelope.length / 2 - 1, 1],
    ]) {
      const mutated = bytes(raw[field]);
      mutated[offset] ^= mask;
      await assertRejected({ ...raw, [field]: mutated.toString('hex') }, text(v.password), key, label);
    }
  });
}
