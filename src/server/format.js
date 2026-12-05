'use strict';

// Array indices are the on-wire KDF IDs; zero is reserved.
const algorithms = ['', 'pbkdf2-sha256', 'pbkdf2-sha512', 'scrypt'];
const inRange = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;

function need(ok, message) {
  if (!ok) throw new Error(message);
}

function checkKdf(k) {
  const id = algorithms.indexOf(k.algorithm);
  need(id > 0, 'unknown KDF');
  if (id < 3) {
    need(inRange(k.iterations, 100000, 10000000), 'kdf.iterations must be an integer 100000–10000000');
  } else {
    const { N, r, p } = k;
    const logN = Math.log2(N);
    need(inRange(N, 8192, 262144) && Number.isInteger(logN) &&
      inRange(r, 1, 32) && inRange(p, 1, 16) && logN < 16 * r &&
      128 * r * N <= 128 * 2 ** 20 && N * r * p <= 2 ** 20, 'invalid scrypt cost');
  }
  return k;
}

function headerFor(k) {
  checkKdf(k);
  const id = algorithms.indexOf(k.algorithm);
  const h = Uint8Array.of(72, 66, 69, 53, 5, id, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0);
  const view = new DataView(h.buffer);
  if (id === 3) {
    h[8] = Math.log2(k.N);
    view.setUint16(9, k.r);
    view.setUint16(11, k.p);
  } else {
    view.setUint32(8, k.iterations);
  }
  return h;
}

function readHeader(h) {
  need(h.length === 16, 'header length');
  const view = new DataView(h.buffer, h.byteOffset, 16);
  const algorithm = algorithms[h[5]];
  let k;
  if (h[5] === 3) {
    need(inRange(h[8], 13, 18), 'scrypt log2N');
    k = { algorithm, N: 2 ** h[8], r: view.getUint16(9), p: view.getUint16(11) };
  } else {
    k = { algorithm, iterations: view.getUint32(8) };
  }
  // Re-encoding validates costs as well as all fixed and reserved bytes.
  need(headerFor(k).every((byte, i) => byte === h[i]), 'noncanonical header');
  return k;
}

function frameLength(n) {
  need(inRange(n, 0, 2 ** 24), 'plaintext length');
  const length = n + 4;
  if (length <= 256) return 256;

  // Padmé: round up after keeping as many mantissa bits as the exponent's bit length.
  const exponent = 31 - Math.clz32(length);
  const bits = 32 - Math.clz32(exponent);
  const mask = (1 << (exponent - bits)) - 1;
  return (length + mask) & ~mask;
}

function unframe(f) {
  const n = new DataView(f.buffer, f.byteOffset, f.byteLength).getUint32(0);
  const canonical = frameLength(n);
  need(n <= f.length - 4 && canonical === f.length, 'frame length');
  need(!f.subarray(4 + n).some(byte => byte !== 0), 'padding');
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(f.subarray(4, 4 + n));
}

module.exports = { checkKdf, headerFor, readHeader, frameLength, unframe };
