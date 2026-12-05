'use strict';

// Browser-side AES-256-GCM decryption with PBKDF2-SHA256 key derivation.
// Mirrors the server-side parameters in `src/server/crypto.js`:
//   - PBKDF2: SHA-256, configurable iterations (read from data-kdf-iterations)
//   - AES: 256-bit key, GCM mode, 12-byte nonce, 16-byte auth tag
//
// Unified failure path: ANY thrown value (DOMException OperationError,
// TypeError, etc.) collapses to {ok: false}. Wrong-password and
// tampered-ciphertext are indistinguishable under GCM by design.

const TEXT_DECODER = new TextDecoder('utf-8', { fatal: true });
const TEXT_ENCODER = new TextEncoder();

async function deriveKey(wire, password) {
  const bytes = TEXT_ENCODER.encode(password);
  try {
    const base = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
    return await crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt: wire.salt, iterations: wire.kdf.iterations },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
    );
  } finally {
    bytes.fill(0);
  }
}

async function open(wire, key) {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: wire.nonce, tagLength: 128 }, key, wire.blob
  );
  return TEXT_DECODER.decode(plaintext);
}

async function tryDecryptWithPassword({ wire, password }) {
  try {
    const key = await deriveKey(wire, password);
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

module.exports = { tryDecryptWithPassword, tryDecryptWithKey };
