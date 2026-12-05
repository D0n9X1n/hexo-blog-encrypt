'use strict';

// Manual and cached reads share authentication and expose the same failure result.
const { scrypt } = require('./scrypt');
const { unframe } = require('../server/format');

const TEXT_DECODER = new TextDecoder('utf-8', { fatal: true });
const TEXT_ENCODER = new TextEncoder();

const aes = { name: 'AES-GCM', length: 256 };

async function ikm({ kdf, salt }, bytes) {
  if (kdf.algorithm === 'scrypt') return scrypt(bytes, salt, kdf.N, kdf.r, kdf.p, 32);
  const base = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: kdf.algorithm === 'pbkdf2-sha256' ? 'SHA-256' : 'SHA-512',
    salt, iterations: kdf.iterations,
  }, base, 256));
}

async function v5base(wire, bytes) {
  const raw = await ikm(wire, bytes);
  try {
    return await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey', 'deriveBits']);
  } finally {
    raw.fill(0);
  }
}

async function baseKey(wire, password) {
  const bytes = TEXT_ENCODER.encode(password);
  try {
    if (wire.version === '5') return await v5base(wire, bytes);
    const base = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
    return await crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt: wire.salt, iterations: wire.kdf.iterations },
      base, aes, false, ['decrypt']
    );
  } finally {
    bytes.fill(0);
  }
}

function equal32(a, b) {
  let diff = 0;
  for (let i = 0; i < 32; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function open5({ blob, salt, nonce }, base) {
  // HKDF salt: header || post salt || nonce. GCM also binds the commitment.
  const auth = new Uint8Array(92);
  const aad = auth.subarray(0, 60);
  aad.set(blob.subarray(0, 16));
  aad.set(salt, 16);
  aad.set(nonce, 48);
  const hk = label => ({
    name: 'HKDF', salt: aad, hash: 'SHA-256', info: TEXT_ENCODER.encode('hexo-blog-encrypt:v5:' + label),
  });
  const commitment = blob.subarray(16, 48);
  const expected = new Uint8Array(await crypto.subtle.deriveBits(hk('cmt'), base, 256));
  try {
    if (!equal32(expected, commitment)) throw Error('authentication');
  } finally {
    expected.fill(0);
  }
  const enc = await crypto.subtle.deriveKey(hk('enc'), base, aes, false, ['decrypt']);
  auth.set(commitment, 60);
  const frame = new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: auth, tagLength: 128 }, enc, blob.subarray(48)
  ));
  try {
    return unframe(frame);
  } finally {
    frame.fill(0);
  }
}

async function open(wire, key) {
  if (wire.version === '5') return open5(wire, key);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: wire.nonce, tagLength: 128 }, key, wire.blob
  );
  return TEXT_DECODER.decode(plaintext);
}

async function tryDecryptWithPassword({ wire, password }) {
  try {
    const key = await baseKey(wire, password);
    return { ok: true, plaintext: await open(wire, key), key };
  } catch {
    return { ok: false };
  }
}

async function tryDecryptWithKey({ wire, key }) {
  try {
    return { ok: true, plaintext: await open(wire, key) };
  } catch {
    return { ok: false };
  }
}

module.exports = { tryDecryptWithPassword, tryDecryptWithKey, ikm };
