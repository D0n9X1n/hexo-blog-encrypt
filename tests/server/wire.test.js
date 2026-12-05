'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseWire, validSize } = require('../../src/browser/wire');
const vectors = require('../fixtures/sp1-vectors.json');

test('validSize accepts even v5 hex lengths from 640 through 34603136 inclusive', () => {
  assert.deepEqual([638, 640, 34603136, 34603138].map(validSize), [false, true, true, false]);
  assert.equal(validSize(641), false);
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

function transcript(v, iterations, header = v.header) {
  return {
    format: '5', ciphertextHex: header + v.envelope.slice(32),
    saltHex: v.salt, nonceHex: v.nonce, iterations: String(iterations),
  };
}

test('v5 rejects short, oversized and bad-hex bodies without decoding', () => {
  const raw = transcript(vectors[0], 100000);
  for (const length of [638, 34603138]) {
    assertRejected({ ...raw, ciphertextHex: 'a'.repeat(length) }, `length: ${length}`);
  }
  assertRejected({ ...raw, ciphertextHex: raw.ciphertextHex.slice(0, -1) + 'g' });
});

test('v5 decodes each transcript with a canonical KDF key', () => {
  const kdfs = [
    { algorithm: 'pbkdf2-sha256', iterations: 100000 },
    { algorithm: 'pbkdf2-sha512', iterations: 100000 },
    { algorithm: 'scrypt', N: 32768, r: 8, p: 3 },
  ];
  for (const [i, v] of vectors.entries()) {
    const kdf = kdfs[i];
    const raw = transcript(v, kdf.N ?? kdf.iterations, v.header.toUpperCase());
    const { ok, wire } = parseWire(raw);
    assert.equal(ok, true, kdf.algorithm);
    assert.deepEqual(wire.kdf, kdf);
    assert.equal(wire.kdfKey, v.header.slice(10, 12) + v.header.slice(16, 32));
    for (const [bytes, hex] of [[wire.salt, v.salt], [wire.nonce, v.nonce], [wire.blob, v.envelope]]) {
      assert.deepEqual(bytes, Uint8Array.from(Buffer.from(hex, 'hex')));
    }
  }
});

test('v5 requires decimal DOM iterations before decoding even a 250000-iteration header', () => {
  const v = vectors[0];
  const header = Buffer.from(v.header, 'hex');
  header.writeUInt32BE(250000, 8);
  const raw = transcript(v, 250000, header.toString('hex'));
  assert.deepEqual(parseWire(raw).wire.kdf, { algorithm: 'pbkdf2-sha256', iterations: 250000 });
  for (const iterations of [undefined, '', '250000\n', '250000abc']) {
    assertRejected({ ...raw, iterations }, `iterations: ${JSON.stringify(iterations)}`);
  }
});

test('v5 rejects leading-zero DOM costs before decoding the header', () => {
  for (const [i, v] of vectors.entries()) assertRejected(transcript(v, i === 2 ? '032768' : '0100000'));
});

function assertHeaderRejected(raw, label) {
  const calls = [];
  const result = parseWire(raw, hex => {
    calls.push(hex.length);
    return Buffer.from(hex, 'hex');
  });
  assert.deepEqual(result, { ok: false }, label);
  assert.deepEqual(calls, [32], label);
}

test('v5 decodes only the header for invalid identifiers, flags and reserved bytes', () => {
  for (const [v, cost, mutations] of [
    [vectors[0], 100000, [
      [0, 0], [1, 0], [2, 0], [3, 0], [4, 4], [5, 0], [5, 4], [6, 0], [6, 2],
      [7, 0], [7, 2], [7, 3], [12, 1], [13, 1], [14, 1], [15, 1],
    ]],
    [vectors[2], 32768, [[13, 1], [14, 1], [15, 1]]],
  ]) {
    for (const [offset, value] of mutations) {
      const h = Buffer.from(v.header, 'hex');
      h[offset] = value;
      assertHeaderRejected(transcript(v, cost, h.toString('hex')), `byte ${offset}: ${value}`);
    }
  }
});

test('v5 enforces PBKDF2 bounds and matching DOM cost before body decoding', () => {
  for (const v of vectors.slice(0, 2)) {
    for (const iterations of [99999, 10000000, 10000001]) {
      const h = Buffer.from(v.header, 'hex');
      h.writeUInt32BE(iterations, 8);
      const raw = transcript(v, iterations, h.toString('hex'));
      if (iterations === 10000000) {
        assert.equal(parseWire(raw).ok, true);
        assertHeaderRejected({ ...raw, iterations: '100000' }, 'DOM mismatch');
      } else {
        assertHeaderRejected(raw, `iterations: ${iterations}`);
      }
    }
  }
});

test('v5 enforces scrypt parameter, memory and work limits before body decoding', () => {
  const v = vectors[2];
  for (const [logN, r, p, valid] of [
    [12, 8, 1, false], [19, 8, 1, false], [255, 8, 1, false],
    [13, 0, 1, false], [13, 33, 1, false], [13, 8, 0, false], [13, 8, 17, false],
    [15, 1, 1, true], [16, 1, 1, false], [15, 32, 1, true], [16, 16, 1, true],
    [16, 17, 1, false], [15, 32, 2, false], [15, 8, 5, false], [13, 8, 16, true], [18, 2, 1, true],
  ]) {
    const h = Buffer.from(v.header, 'hex');
    h[8] = logN;
    h.writeUInt16BE(r, 9);
    h.writeUInt16BE(p, 11);
    const raw = transcript(v, 2n ** BigInt(logN), h.toString('hex'));
    const label = `log2N=${logN}, r=${r}, p=${p}`;
    if (valid) {
      assert.equal(parseWire(raw).ok, true, label);
      assertHeaderRejected({ ...raw, iterations: '100000' }, `DOM mismatch: ${label}`);
    } else {
      assertHeaderRejected(raw, label);
    }
  }
});
