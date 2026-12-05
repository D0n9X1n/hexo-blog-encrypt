'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

test('v5 transcripts have the specified authenticated bytes and pinned envelopes for all three KDFs', () => {
  const vectors = require('../fixtures/sp1-vectors.json');
  assert.deepEqual(vectors.map(v => v.header.slice(10, 12)), ['01', '02', '03']);
  for (const v of vectors) {
    for (const [field, hex] of Object.entries(v)) {
      assert.match(hex, /^(?:[0-9a-f]{2})+$/, field);
    }
    assert.equal(v.aad, v.header + v.salt + v.nonce);
    assert.equal(v.auth, v.aad + v.commitment);
    assert.equal(v.auth.length, 184);
    assert.equal(v.envelope, v.header + v.commitment + v.ciphertext + v.tag);
  }
  assert.deepEqual(vectors.map(v => createHash('sha256').update(Buffer.from(v.envelope, 'hex')).digest('hex')), [
    '66ce176ddba150ddbad9450b372d67976486901d7e5f4279cc10dbb0a7ae8101',
    '2a122d802efffdf4e76b51e13e39d9056c56d17931b905ba9871b23e9ca0a731',
    'd0955e7c5b9478504eaaecea5a6d169f7f8c87833ea1885b3b8ad52b7b85ae6e',
  ]);
});
