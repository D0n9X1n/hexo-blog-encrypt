'use strict';

const assert = require('node:assert/strict');
const { createCipheriv, createDecipheriv } = require('node:crypto');

function badFrames(v) {
  const frames = [256, 256, 272, 256, 256].map(size => Buffer.alloc(size));
  frames[0].writeUInt32BE(2 ** 24 + 1); // exceeds the plaintext limit
  frames[1].writeUInt32BE(253); // the claimed plaintext does not fit
  frames[2].writeUInt32BE(0); // too much padding for an empty plaintext
  frames[3][255] = 1; // nonzero padding
  frames[4].writeUInt32BE(1);
  frames[4][4] = 0xff; // malformed UTF-8

  const key = Buffer.from(v.encKey, 'hex'), iv = Buffer.from(v.nonce, 'hex'), auth = Buffer.from(v.auth, 'hex');
  return frames.map(frame => {
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(auth);
    const ciphertext = Buffer.concat([cipher.update(frame), cipher.final()]);
    const tag = cipher.getAuthTag();

    // Confirm GCM accepts this exact frame: only the frame decoder should reject it.
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(auth);
    decipher.setAuthTag(tag);
    assert.deepEqual(Buffer.concat([decipher.update(ciphertext), decipher.final()]), frame);
    return {
      format: '5', iterations: '100000', saltHex: v.salt, nonceHex: v.nonce,
      ciphertextHex: v.header + v.commitment + ciphertext.toString('hex') + tag.toString('hex'),
    };
  });
}

module.exports = { badFrames };
