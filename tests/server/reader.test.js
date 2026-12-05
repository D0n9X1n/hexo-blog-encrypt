'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
globalThis.crypto ||= require('node:crypto').webcrypto;
const { tryDecryptWithPassword, tryDecryptWithKey } = require('../../src/browser/crypto');
const { parseWire } = require('../../src/browser/wire');
const f = require('../fixtures/v4-10000001.json');

const raw = {
  format: '4', iterations: String(f.iterations), saltHex: f.salt,
  nonceHex: f.nonce, ciphertextHex: f.ciphertext,
};

test('frozen v4 opens with a reusable non-extractable key and rejects bad credentials or tags', async (t) => {
  const { wire } = parseWire(raw);
  const imports = t.mock.method(Object.getPrototypeOf(globalThis.crypto.subtle), 'importKey');
  const { ok, plaintext, key } = await tryDecryptWithPassword({ wire, password: f.password });
  assert.equal(plaintext, f.plaintext);
  assert.equal(ok, true);
  assert.equal(key.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('raw', key));
  const { arguments: [, passwordBytes], result } = imports.mock.calls[0];
  assert.equal((await result).extractable, false);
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
