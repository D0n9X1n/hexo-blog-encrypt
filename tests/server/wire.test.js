'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseWire, validSize } = require('../../src/browser/wire');

test('validSize accepts even v5 hex lengths from 640 through 34603136 inclusive', () => {
  assert.equal(validSize(638), false);
  assert.equal(validSize(640), true);
  assert.equal(validSize(641), false);
  assert.equal(validSize(34603136), true);
  assert.equal(validSize(34603138), false);
});

const v4 = {
  format: '4',
  ciphertextHex: '0123456789aBCdEf'.repeat(2),
  saltHex: 'aB'.repeat(32),
  nonceHex: 'cD'.repeat(12),
};

function assertRejected(raw, label) {
  let decodeCalls = 0;
  const result = parseWire(raw, () => { decodeCalls++; });
  assert.deepEqual(result, { ok: false }, label);
  assert.equal(decodeCalls, 0, label);
}

test('parseWire dispatches on format without reading an unsupported payload', () => {
  let reads = 0;
  assert.deepEqual(parseWire({
    format: '3',
    get ciphertextHex() { reads++; throw Error('must not read'); },
  }), { ok: false });
  assert.equal(reads, 0);
  for (const raw of [null, undefined, '4', 4, { ...v4, format: 4 }]) assertRejected(raw);
});

test('parseWire decodes a mixed-case v4 tag-only payload and defaults absent iterations', () => {
  assert.deepEqual(parseWire({ ...v4, ciphertextHex: `\n  ${v4.ciphertextHex}\n` }), {
    ok: true,
    wire: {
      version: '4',
      kdf: { algorithm: 'pbkdf2-sha256', iterations: 250000 },
      kdfKey: 'pbkdf2-sha256:250000',
      saltHex: 'ab'.repeat(32),
      salt: new Uint8Array(32).fill(0xab),
      nonce: new Uint8Array(12).fill(0xcd),
      blob: Uint8Array.from(Buffer.from(v4.ciphertextHex, 'hex')),
    },
  });
});

test('v4 accepts decimal counts including leading zeros and the signed integer maximum', () => {
  for (const [iterations, expected] of [['0001', 1], ['2147483647', 2147483647]]) {
    const { ok, wire } = parseWire({ ...v4, iterations });
    assert.equal(ok, true);
    assert.deepEqual(wire.kdf, { algorithm: 'pbkdf2-sha256', iterations: expected });
    assert.equal(wire.kdfKey, `pbkdf2-sha256:${expected}`);
  }
});

test('v4 rejects malformed ciphertext, salt and nonce before any hex decoding', () => {
  for (const field of ['ciphertextHex', 'saltHex', 'nonceHex']) {
    const hex = v4[field];
    for (const value of [undefined, 123, '', hex.slice(2), hex + 'a', hex.slice(1) + 'g']) {
      assertRejected({ ...v4, [field]: value }, `${field}: ${value}`);
    }
  }
});

test('v4 rejects malformed or out-of-range iterations before any hex decoding', () => {
  for (const iterations of ['', null, 0, 1, '0', '-1', '+1', '1.5', '1e2', '1x', '1\n', '2147483648']) {
    assertRejected({ ...v4, iterations }, `iterations: ${JSON.stringify(iterations)}`);
  }
});

test('v5 rejects short, oversized and unsupported bodies without decoding', () => {
  for (const length of [638, 34603138, 640]) {
    assertRejected({ ...v4, format: '5', ciphertextHex: 'a'.repeat(length), iterations: '1' }, `length: ${length}`);
  }
});
