'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkKdf, headerFor, readHeader, frameLength, unframe } = require('../../src/server/format');
const vectors = require('../fixtures/sp1-vectors.json');

const pb = (iterations, algorithm = 'pbkdf2-sha256') => ({ algorithm, iterations });
const sc = (N, r, p) => ({ algorithm: 'scrypt', N, r, p });

test('canonical KDF headers round-trip byte-for-byte against the v5 vectors', () => {
  for (const v of vectors) {
    const h = Buffer.from(v.header, 'hex');
    assert.equal(Buffer.from(headerFor(readHeader(h))).toString('hex'), v.header);
  }
});

test('KDF costs must be bounded integers within the memory and work limits', () => {
  for (const k of [
    pb(100000), pb(10000000, 'pbkdf2-sha512'), sc(32768, 1, 1), sc(32768, 32, 1),
    sc(8192, 8, 16), sc(262144, 2, 1), sc(65536, 16, 1),
  ]) {
    assert.equal(checkKdf(k), k);
    assert.deepEqual(readHeader(headerFor(k)), k);
  }
  for (const k of [
    pb(99999), pb(10000001), pb(100000.5), pb('100000'), pb(600000, ''), pb(600000, 'unknown'),
    sc(8191, 8, 1), sc(8193, 8, 1), sc(524288, 8, 1), sc(8192.5, 8, 1), sc('8192', 8, 1),
    sc(8192, 0, 1), sc(8192, 33, 1), sc(8192, 1.5, 1), sc(8192, '8', 1),
    sc(8192, 8, 0), sc(8192, 8, 17), sc(8192, 8, 1.5), sc(8192, 8, '1'),
    sc(65536, 1, 1), sc(65536, 17, 1), sc(32768, 32, 2), sc(32768, 8, 5),
  ]) {
    assert.throws(() => checkKdf(k), JSON.stringify(k));
  }
});

test('headers reject invalid lengths, identifiers, flags, log costs and reserved bytes', () => {
  assert.throws(() => readHeader(new Uint8Array(15)), /header length/);
  for (const [k, mutations] of [
    [pb(600000), [
      [0, 0], [1, 0], [2, 0], [3, 0], [4, 4], [5, 0], [5, 4], [6, 0], [6, 2],
      [7, 0], [7, 2], [7, 3], [12, 1], [13, 1], [14, 1], [15, 1],
    ]],
    [sc(32768, 8, 3), [[8, 12], [8, 19], [8, 255], [13, 1], [14, 1], [15, 1]]],
  ]) {
    for (const [offset, value] of mutations) {
      const h = headerFor(k);
      h[offset] = value;
      assert.throws(() => readHeader(h), `${k.algorithm} byte ${offset}: ${value}`);
    }
  }
});

test('canonical sizes, length prefix, padding and UTF-8', () => {
  assert.deepEqual([0, 252, 253, 2 ** 24].map(n => frameLength(n)), [256, 256, 272, 17301504]);
  for (const n of [-1, 0.5, 2 ** 24 + 1]) assert.throws(() => frameLength(n), /plaintext length/);

  const frame = (size, n) => {
    const f = Buffer.alloc(size + 1).subarray(1);
    f.writeUInt32BE(n);
    return f;
  };
  assert.equal(unframe(frame(256, 0)), '');
  assert.equal(unframe(frame(256, 252)), '\0'.repeat(252));
  const f = frame(272, 253);
  f.fill(65, 4, 257);
  assert.equal(unframe(f), 'A'.repeat(253));
  const bom = frame(256, 6);
  bom.write('\uFEFF界', 4);
  assert.equal(unframe(bom), '\uFEFF界');

  for (const bad of [Buffer.alloc(3), frame(256, 2 ** 24 + 1), frame(256, 253), frame(272, 0)]) {
    assert.throws(() => unframe(bad));
  }
  const pad = frame(256, 0);
  pad[255] = 1;
  assert.throws(() => unframe(pad), /padding/);
  const utf = frame(256, 1);
  utf[4] = 255;
  assert.throws(() => unframe(utf), TypeError);
});
