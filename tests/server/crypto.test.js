'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { encrypt } = require('../../src/server/crypto');
const { frameLength } = require('../../src/server/format');

const PLAINTEXT = '<p>Top secret content with <em>HTML</em> &amp; 世界.</p>';
const PASSWORD = 'correct horse battery staple';

// Read the envelope independently of the producer, including its commitment.
function recover({ salt, nonce, ciphertext }, ikm) {
  const aad = Buffer.concat([ciphertext.subarray(0, 16), salt, nonce]);
  const key = crypto.hkdfSync('sha256', ikm, aad, 'hexo-blog-encrypt:v5:enc', 32);
  const commitment = crypto.hkdfSync('sha256', ikm, aad, 'hexo-blog-encrypt:v5:cmt', 32);
  assert.deepEqual(ciphertext.subarray(16, 48), Buffer.from(commitment));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAAD(Buffer.concat([aad, Buffer.from(commitment)]));
  decipher.setAuthTag(ciphertext.subarray(-16));
  const frame = Buffer.concat([decipher.update(ciphertext.subarray(48, -16)), decipher.final()]);
  const end = 4 + frame.readUInt32BE(0);
  assert.ok(end <= frame.length);
  assert.deepEqual(frame.subarray(end), Buffer.alloc(frame.length - end));
  return frame.toString('utf8', 4, end);
}

test('encrypt() defaults to scrypt and produces one authenticated padded frame', async () => {
  const out = await encrypt(PLAINTEXT, PASSWORD);
  assert.ok(Buffer.isBuffer(out.salt));
  assert.equal(out.salt.length, 32);
  assert.ok(Buffer.isBuffer(out.nonce));
  assert.equal(out.nonce.length, 12);
  assert.ok(Buffer.isBuffer(out.ciphertext));
  assert.equal(out.ciphertext.subarray(0, 16).toString('hex'), '48424535050301010f00080003000000');
  assert.equal(out.ciphertext.length, frameLength(Buffer.byteLength(PLAINTEXT)) + 64);
  const ikm = crypto.scryptSync(PASSWORD, out.salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 2 ** 20 });
  assert.equal(recover(out, ikm), PLAINTEXT);
});

test('encrypt() draws a fresh 32-byte salt when salt is undefined', async () => {
  const a = await encrypt(PLAINTEXT, PASSWORD, { salt: undefined });
  const b = await encrypt(PLAINTEXT, PASSWORD, { salt: undefined });
  assert.equal(a.salt.length, 32);
  assert.equal(b.salt.length, 32);
  assert.notDeepEqual(a.salt, b.salt);
});

test('encrypt() copies the supplied salt before yielding and always draws a fresh nonce', async () => {
  const salt = Buffer.alloc(32, 1);
  const original = Buffer.from(salt);
  const pending = encrypt(PLAINTEXT, PASSWORD, { salt });
  salt.fill(0);
  const a = await pending;
  const b = await encrypt(PLAINTEXT, PASSWORD, { salt: original });
  assert.deepEqual(a.salt, original);
  assert.deepEqual(b.salt, original);
  assert.notDeepEqual(a.nonce, b.nonce);
});

test('encrypt() rejects invalid salts through the returned Promise', async () => {
  for (const salt of [new Uint8Array(32), Buffer.alloc(31), 'not-a-buffer']) {
    const pending = encrypt(PLAINTEXT, PASSWORD, { salt });
    assert.ok(pending instanceof Promise);
    await assert.rejects(pending, /salt must be a 32-byte Buffer/);
  }
});

for (const [digest, id] of [['sha256', 1], ['sha512', 2]]) {
  test(`encrypt() honors explicit pbkdf2-${digest} costs and stringifies numeric passwords`, async () => {
    const kdf = { algorithm: `pbkdf2-${digest}`, iterations: 300000 };
    const out = await encrypt(PLAINTEXT, 12345, { kdf });
    assert.equal(out.ciphertext[5], id);
    assert.equal(out.ciphertext.readUInt32BE(8), kdf.iterations);
    const ikm = crypto.pbkdf2Sync('12345', out.salt, kdf.iterations, 32, digest);
    assert.equal(recover(out, ikm), PLAINTEXT);
  });
}

test('encrypt() rejects unknown KDFs and invalid costs instead of falling back', async () => {
  for (const [kdf, message] of [
    [{ algorithm: 'other' }, /unknown KDF/],
    [{ algorithm: 'pbkdf2-sha256', iterations: '300000' }, /kdf\.iterations/],
    [{ algorithm: 'scrypt', N: 32769, r: 8, p: 3 }, /invalid scrypt cost/],
  ]) {
    await assert.rejects(encrypt(PLAINTEXT, PASSWORD, { kdf }), message);
  }
});

for (const [name, opts] of [
  ['default scrypt', undefined],
  ['PBKDF2', { kdf: { algorithm: 'pbkdf2-sha256', iterations: 2000000 } }],
]) {
  test(`#252: event loop stays responsive during ${name}`, async () => {
    let timerFired = false;
    setTimeout(() => { timerFired = true; }, 0);
    const timerFiredBeforeKdf = await encrypt(PLAINTEXT, PASSWORD, opts).then(() => timerFired);
    assert.equal(timerFiredBeforeKdf, true, 'setTimeout(0) must fire before derivation finishes');
  });
}
