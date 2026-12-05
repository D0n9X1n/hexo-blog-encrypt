'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { deriveIKM, makeFrame, seal } = require('../../src/server/crypto');
const { readHeader } = require('../../src/server/format');
const vectors = require('../fixtures/sp1-vectors.json');

for (const v of vectors) {
  const header = Buffer.from(v.header, 'hex');
  const kdf = readHeader(header);
  test(`producer matches the ${kdf.algorithm} IKM and frame vector`, async () => {
    const password = Buffer.from(v.password, 'hex').toString('utf8');
    const salt = Buffer.from(v.salt, 'hex');
    assert.deepEqual(await deriveIKM(password, salt, kdf), Buffer.from(v.ikm, 'hex'));
    const plain = Buffer.from(v.plain, 'hex').toString('utf8');
    assert.equal(makeFrame(plain).toString('hex'), v.frame);
  });

  test(`seal authenticates the full ${kdf.algorithm} transcript`, () => {
    const salt = Buffer.from(v.salt, 'hex');
    const nonce = Buffer.from(v.nonce, 'hex');
    const ikm = Buffer.from(v.ikm, 'hex');
    const frame = Buffer.from(v.frame, 'hex');
    const envelope = seal(frame, ikm, header, salt, nonce);
    assert.deepEqual(envelope, Buffer.from(v.envelope, 'hex'));

    const aad = Buffer.from(v.aad, 'hex');
    const key = Buffer.from(crypto.hkdfSync('sha256', ikm, aad, 'hexo-blog-encrypt:v5:enc', 32));
    const commitment = Buffer.from(crypto.hkdfSync('sha256', ikm, aad, 'hexo-blog-encrypt:v5:cmt', 32));
    assert.equal(key.toString('hex'), v.encKey);
    assert.equal(commitment.toString('hex'), v.commitment);

    function open(auth) {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
      decipher.setAAD(auth);
      decipher.setAuthTag(envelope.subarray(-16));
      return Buffer.concat([decipher.update(envelope.subarray(48, -16)), decipher.final()]);
    }
    assert.deepEqual(open(Buffer.from(v.auth, 'hex')), frame);
    assert.throws(() => open(aad));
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
