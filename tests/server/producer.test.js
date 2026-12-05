'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { deriveIKM, makeFrame } = require('../../src/server/crypto');
const { readHeader } = require('../../src/server/format');
const vectors = require('../fixtures/sp1-vectors.json');

for (const v of vectors) {
  const kdf = readHeader(Buffer.from(v.header, 'hex'));
  test(`producer matches the ${kdf.algorithm} IKM and frame vector`, async () => {
    const password = Buffer.from(v.password, 'hex').toString('utf8');
    const salt = Buffer.from(v.salt, 'hex');
    assert.deepEqual(await deriveIKM(password, salt, kdf), Buffer.from(v.ikm, 'hex'));
    const plain = Buffer.from(v.plain, 'hex').toString('utf8');
    assert.equal(makeFrame(plain).toString('hex'), v.frame);
  });
}

test('makeFrame prefixes the UTF-8 byte length and zero-pads across the 256-byte boundary', () => {
  for (const [text, size] of [['', 256], ['a'.repeat(252), 256], ['a'.repeat(250) + '界', 272]]) {
    const bytes = Buffer.from(text, 'utf8');
    const frame = makeFrame(text);
    assert.equal(frame.length, size);
    assert.equal(frame.readUInt32BE(0), bytes.length);
    assert.deepEqual(frame.subarray(4, 4 + bytes.length), bytes);
    assert.deepEqual(frame.subarray(4 + bytes.length), Buffer.alloc(size - 4 - bytes.length));
  }
});

test('deriveIKM treats a numeric password as its decimal string', async () => {
  const kdf = { algorithm: 'pbkdf2-sha256', iterations: 100000 };
  const salt = Buffer.alloc(32);
  assert.deepEqual(await deriveIKM(12345, salt, kdf), await deriveIKM('12345', salt, kdf));
});

test('deriveIKM rejects an out-of-policy PBKDF2 cost', async () => {
  const kdf = { algorithm: 'pbkdf2-sha256', iterations: 1 };
  await assert.rejects(deriveIKM('test', Buffer.alloc(32), kdf), /kdf\.iterations/);
});
