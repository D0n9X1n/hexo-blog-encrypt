'use strict';

const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { frameLength, checkKdf } = require('./format');

const pbkdf2 = promisify(crypto.pbkdf2);
const scryptAsync = promisify(crypto.scrypt);

const DEFAULT_ITERATIONS = 250000;
const SALT_BYTES = 32;
const NONCE_BYTES = 12;
const KEY_BYTES = 32;
const TAG_BYTES = 16;
const HASH = 'sha256';
const CIPHER = 'aes-256-gcm';

function makeFrame(text) {
  const n = Buffer.byteLength(text, 'utf8');
  const frame = Buffer.alloc(frameLength(n));
  frame.writeUInt32BE(n, 0);
  frame.write(text, 4, n, 'utf8');
  return frame;
}

async function deriveIKM(password, salt, kdf) {
  checkKdf(kdf);
  const pw = Buffer.from(String(password), 'utf8');
  try {
    if (kdf.algorithm !== 'scrypt') {
      return await pbkdf2(pw, salt, kdf.iterations, KEY_BYTES, kdf.algorithm.slice(7));
    }
    const { N, r, p } = kdf;
    const maxmem = Math.max(32 * 2 ** 20, 256 * r * (N + p + 2));
    return await scryptAsync(pw, salt, KEY_BYTES, { N, r, p, maxmem });
  } finally {
    pw.fill(0);
  }
}

function deriveKey(password, salt, iterations) {
  const passwordBuf = typeof password === 'string'
    ? Buffer.from(password, 'utf8')
    : Buffer.from(String(password), 'utf8');
  // Async PBKDF2 (#252): runs on the libuv thread pool so a multi-post build
  // does not block the event loop for each derivation.
  return pbkdf2(passwordBuf, salt, iterations, KEY_BYTES, HASH);
}

async function encrypt(plaintext, password, opts) {
  const iterations = (opts && Number.isInteger(opts.iterations) && opts.iterations > 0)
    ? opts.iterations
    : DEFAULT_ITERATIONS;
  let salt;
  if (opts && opts.salt !== undefined) {
    if (!Buffer.isBuffer(opts.salt) || opts.salt.length !== SALT_BYTES) {
      throw new Error('salt must be a 32-byte Buffer');
    }
    salt = Buffer.from(opts.salt);
  } else {
    salt = crypto.randomBytes(SALT_BYTES);
  }
  const nonce = crypto.randomBytes(NONCE_BYTES);
  const dk = await deriveKey(password, salt, iterations);
  const cipher = crypto.createCipheriv(CIPHER, dk, nonce);
  const enc = Buffer.concat([
    cipher.update(Buffer.from(String(plaintext), 'utf8')),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  const ciphertext = Buffer.concat([enc, tag]);
  return { salt, nonce, ciphertext };
}

async function decrypt(salt, nonce, ciphertext, password, opts) {
  const iterations = (opts && Number.isInteger(opts.iterations) && opts.iterations > 0)
    ? opts.iterations
    : DEFAULT_ITERATIONS;
  if (!Buffer.isBuffer(salt) || salt.length !== SALT_BYTES) {
    throw new Error('salt must be a 32-byte Buffer');
  }
  if (!Buffer.isBuffer(nonce) || nonce.length !== NONCE_BYTES) {
    throw new Error('nonce must be a 12-byte Buffer');
  }
  if (!Buffer.isBuffer(ciphertext) || ciphertext.length < TAG_BYTES) {
    throw new Error('ciphertext must be a Buffer of length ≥ 16');
  }
  const dk = await deriveKey(password, salt, iterations);
  const enc = ciphertext.slice(0, ciphertext.length - TAG_BYTES);
  const tag = ciphertext.slice(ciphertext.length - TAG_BYTES);
  const decipher = crypto.createDecipheriv(CIPHER, dk, nonce);
  decipher.setAuthTag(tag);
  const out = Buffer.concat([decipher.update(enc), decipher.final()]);
  return out.toString('utf8');
}

module.exports = {
  makeFrame,
  deriveIKM,
  encrypt,
  decrypt,
  DEFAULT_ITERATIONS,
  SALT_BYTES,
  NONCE_BYTES,
  KEY_BYTES,
  TAG_BYTES,
};
