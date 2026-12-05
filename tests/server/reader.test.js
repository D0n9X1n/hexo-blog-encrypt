'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
globalThis.crypto ||= require('node:crypto').webcrypto;
const proto = Object.getPrototypeOf(globalThis.crypto.subtle);
const { tryDecryptWithPassword, tryDecryptWithKey, ikm } = require('../../src/browser/crypto');
const vectors = require('../fixtures/sp1-vectors.json');
const { parseWire } = require('../../src/browser/wire');
const f = require('../fixtures/v4-10000001.json');

const raw = {
  format: '4', iterations: String(f.iterations), saltHex: f.salt,
  nonceHex: f.nonce, ciphertextHex: f.ciphertext,
};

// Forward to the real Web Crypto implementation; inspect both the requested
// extractability and the key it actually returned.
async function observeKeys(expected, run) {
  const { importKey, deriveKey } = proto;
  const seen = new Set();
  const flags = [];
  let passwordBytes;
  try {
    for (const [name, original] of [['importKey', importKey], ['deriveKey', deriveKey]]) {
      proto[name] = async function (...args) {
        const key = await original.apply(this, args);
        seen.add(`${name}:${key.algorithm.name}`);
        flags.push(args[3], key.extractable);
        if (key.algorithm.name === 'PBKDF2') passwordBytes = args[1];
        return key;
      };
    }
    await run();
    for (const call of expected) assert.ok(seen.has(call), call);
    for (const flag of flags) assert.equal(flag, false);
    return passwordBytes;
  } finally {
    proto.importKey = importKey;
    proto.deriveKey = deriveKey;
  }
}

test('frozen v4 opens with a reusable non-extractable key and rejects bad credentials or tags', async () => {
  const { wire } = parseWire(raw);
  let key;
  const passwordBytes = await observeKeys(['importKey:PBKDF2', 'deriveKey:AES-GCM'], async () => {
    const result = await tryDecryptWithPassword({ wire, password: f.password });
    assert.equal(result.plaintext, f.plaintext);
    assert.equal(result.ok, true);
    key = result.key;
  });
  assert.equal(key.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('raw', key));
  assert.deepEqual(passwordBytes, new Uint8Array(Buffer.byteLength(f.password)));
  assert.deepEqual(await tryDecryptWithKey({ wire, key }), { ok: true, plaintext: f.plaintext });
  assert.deepEqual(await tryDecryptWithPassword({ wire, password: 'wrong' }), { ok: false });
  wire.blob[wire.blob.length - 1] ^= 1;
  assert.deepEqual(await tryDecryptWithKey({ wire, key }), { ok: false });
});

test('authenticated v4 UTF-8 accepts the replacement character but rejects a malformed byte', async () => {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  for (const [bytes, expected] of [
    [[0xef, 0xbf, 0xbd], { ok: true, plaintext: '�' }],
    [[0xff], { ok: false }],
  ]) {
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const blob = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, Uint8Array.from(bytes));
    const { wire } = parseWire({
      ...raw,
      nonceHex: Buffer.from(nonce).toString('hex'),
      ciphertextHex: Buffer.from(blob).toString('hex'),
    });
    assert.deepEqual(await tryDecryptWithKey({ wire, key }), expected);
  }
});

function vectorWire(v, overrides) {
  const { ok, wire } = parseWire({
    format: '5', iterations: v.header.slice(10, 12) === '03' ? '32768' : '100000',
    saltHex: v.salt, nonceHex: v.nonce, ciphertextHex: v.envelope, ...overrides,
  });
  assert.equal(ok, true);
  return wire;
}

for (const v of vectors) {
  const wire = vectorWire(v);
  test(`v5 ${wire.kdf.algorithm} opens the transcript by password and by cloned HKDF key`, async () => {
    const password = Buffer.from(v.password, 'hex').toString();
    const expected = { ok: true, plaintext: Buffer.from(v.plain, 'hex').toString() };
    await observeKeys([
      wire.kdf.algorithm === 'scrypt' ? 'importKey:HMAC' : 'importKey:PBKDF2',
      'importKey:HKDF', 'deriveKey:AES-GCM',
    ], async () => {
      const { key, ...result } = await tryDecryptWithPassword({ wire, password });
      assert.deepEqual(result, expected);
      assert.equal(key.algorithm.name, 'HKDF');
      assert.equal(key.extractable, false);
      await assert.rejects(crypto.subtle.exportKey('raw', key));
      const cached = structuredClone(key);
      await assert.rejects(crypto.subtle.exportKey('raw', cached));
      assert.deepEqual(await tryDecryptWithKey({ wire, key: cached }), expected);
    });
    const bytes = await ikm(wire, Buffer.from(v.password, 'hex'));
    assert.equal(Buffer.from(bytes).toString('hex'), v.ikm);
  });
}

test('v5 rejects stale commitments before GCM and altered ciphertext or tags at GCM on both paths', async () => {
  const v = vectors[0];
  const password = Buffer.from(v.password, 'hex').toString();
  const result = await tryDecryptWithPassword({ wire: vectorWire(v), password });
  assert.equal(result.ok, true);
  const key = structuredClone(result.key);
  const { decrypt } = proto;
  let calls = 0;
  try {
    proto.decrypt = function (...args) {
      calls++;
      return decrypt.apply(this, args);
    };
    for (const [field, hex, offset, expectedCalls] of [
      ['ciphertextHex', v.envelope, 16, 0], ['ciphertextHex', v.envelope, 47, 0],
      ['nonceHex', v.nonce, 0, 0], ['saltHex', v.salt, 0, 0],
      ['ciphertextHex', v.envelope, 11, 0], // 100000 -> 100001 (valid PBKDF2 cost)
      ['ciphertextHex', v.envelope, 48, 1], ['ciphertextHex', v.envelope, v.envelope.length / 2 - 1, 1],
    ]) {
      const mutated = Buffer.from(hex, 'hex');
      mutated[offset] ^= 1;
      const wire = vectorWire(v, {
        [field]: mutated.toString('hex'), iterations: offset === 11 ? '100001' : '100000',
      });
      for (const open of [() => tryDecryptWithPassword({ wire, password }), () => tryDecryptWithKey({ wire, key })]) {
        calls = 0;
        assert.deepEqual(await open(), { ok: false });
        assert.equal(calls, expectedCalls, `${field} byte ${offset}`);
      }
    }
  } finally {
    proto.decrypt = decrypt;
  }
});
