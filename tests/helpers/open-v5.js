'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');

// Independent, synchronous reader for the filter's rendered v5 payload.
function openV5({ password, saltHex, nonceHex, ciphertextHex, kdfIterations }) {
  const blob = Buffer.from(ciphertextHex, 'hex');
  const salt = Buffer.from(saltHex, 'hex');
  const nonce = Buffer.from(nonceHex, 'hex');
  const header = blob.subarray(0, 16);
  const id = header[5];
  const cost = id === 3 ? 2 ** header[8] : header.readUInt32BE(8);
  assert.equal(String(cost), kdfIterations, 'DOM KDF cost must match the v5 header');

  let ikm;
  if (id === 3) {
    const r = header.readUInt16BE(9);
    const p = header.readUInt16BE(11);
    const maxmem = Math.max(32 * 2 ** 20, 256 * r * (cost + p + 2));
    ikm = crypto.scryptSync(String(password), salt, 32, { N: cost, r, p, maxmem });
  } else {
    ikm = crypto.pbkdf2Sync(String(password), salt, cost, 32, id === 1 ? 'sha256' : 'sha512');
  }

  const aad = Buffer.concat([header, salt, nonce]);
  const expand = label => Buffer.from(crypto.hkdfSync('sha256', ikm, aad, `hexo-blog-encrypt:v5:${label}`, 32));
  const commitment = blob.subarray(16, 48);
  assert.deepEqual(commitment, expand('cmt'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', expand('enc'), nonce);
  decipher.setAAD(Buffer.concat([aad, commitment]));
  decipher.setAuthTag(blob.subarray(-16));
  const frame = Buffer.concat([decipher.update(blob.subarray(48, -16)), decipher.final()]);
  return frame.subarray(4, 4 + frame.readUInt32BE(0)).toString('utf8');
}

module.exports = { openV5 };
