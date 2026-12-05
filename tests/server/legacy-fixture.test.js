'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pbkdf2Sync, createDecipheriv } = require('node:crypto');

test('native crypto decrypts the frozen v4 fixture at 10000001 iterations', () => {
  const f = require('../fixtures/v4-10000001.json');
  assert.equal(f.iterations, 10000001);
  assert.equal(f.producer, '1e1ae52');
  assert.equal(f.ciphertext.length, 2 * (Buffer.byteLength(f.plaintext) + 16));

  const key = pbkdf2Sync(f.password, Buffer.from(f.salt, 'hex'), f.iterations, 32, 'sha256');
  const ciphertext = Buffer.from(f.ciphertext, 'hex');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(f.nonce, 'hex'));
  decipher.setAuthTag(ciphertext.subarray(-16));
  const recovered = Buffer.concat([decipher.update(ciphertext.subarray(0, -16)), decipher.final()]);
  assert.equal(recovered.toString('utf8'), f.plaintext);
});
