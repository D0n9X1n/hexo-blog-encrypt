'use strict';

const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { frameLength, checkKdf, headerFor } = require('./format');
const { DEFAULTS } = require('./config');

const pbkdf2 = promisify(crypto.pbkdf2);
const scryptAsync = promisify(crypto.scrypt);

const SALT_BYTES = 32;
const NONCE_BYTES = 12;
const KEY_BYTES = 32;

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

function seal(frame, ikm, header, salt, nonce) {
  const aad = Buffer.concat([header, salt, nonce]);
  const expand = label => Buffer.from(crypto.hkdfSync('sha256', ikm, aad, `hexo-blog-encrypt:v5:${label}`, KEY_BYTES));
  const key = expand('enc');
  try {
    const commitment = expand('cmt');
    const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(Buffer.concat([aad, commitment]));
    return Buffer.concat([header, commitment, cipher.update(frame), cipher.final(), cipher.getAuthTag()]);
  } finally {
    key.fill(0);
  }
}

async function encrypt(plaintext, password, { kdf = DEFAULTS.kdf, salt = crypto.randomBytes(SALT_BYTES) } = {}) {
  if (!Buffer.isBuffer(salt) || salt.length !== SALT_BYTES) {
    throw new Error('salt must be a 32-byte Buffer');
  }
  salt = Buffer.from(salt);
  const header = headerFor(kdf);
  const nonce = crypto.randomBytes(NONCE_BYTES);
  const frame = makeFrame(String(plaintext));
  try {
    const ikm = await deriveIKM(password, salt, kdf);
    try {
      return { salt, nonce, ciphertext: seal(frame, ikm, header, salt, nonce) };
    } finally {
      ikm.fill(0);
    }
  } finally {
    frame.fill(0);
  }
}

module.exports = { encrypt, seal, makeFrame, deriveIKM };
