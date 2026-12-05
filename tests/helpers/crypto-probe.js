'use strict';

const { parseWire } = require('../../src/browser/wire');
const reader = require('../../src/browser/crypto');

const hex = bytes => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
const bin = value => Uint8Array.from(value.match(/../g) || [], x => parseInt(x, 16));
const utf8 = new TextEncoder();

async function openRaw(raw, password) {
  const parsed = parseWire(raw);
  return parsed.ok ? reader.tryDecryptWithPassword({ wire: parsed.wire, password }) : parsed;
}

async function probe(v) {
  const raw = {
    format: '5', iterations: v.header.slice(10, 12) === '03' ? '32768' : '100000',
    saltHex: v.salt, nonceHex: v.nonce, ciphertextHex: v.envelope,
  };
  const { wire } = parseWire(raw);
  const password = bin(v.password);
  const ikm = await reader.ikm(wire, password);
  const base = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const header = wire.blob.subarray(0, 16);
  const aad = new Uint8Array([...header, ...wire.salt, ...wire.nonce]);
  const expand = label => crypto.subtle.deriveBits({
    name: 'HKDF', salt: aad, hash: 'SHA-256', info: utf8.encode('hexo-blog-encrypt:v5:' + label),
  }, base, 256);
  const encKey = await expand('enc');
  const commitment = await expand('cmt');
  const auth = new Uint8Array([...aad, ...new Uint8Array(commitment)]);
  const aes = await crypto.subtle.importKey('raw', encKey, 'AES-GCM', false, ['decrypt']);
  const frame = await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: wire.nonce, additionalData: auth,
  }, aes, wire.blob.subarray(48));
  const result = await openRaw(raw, new TextDecoder().decode(password));
  if (!result.ok) throw Error('reader rejected transcript');
  return {
    ikm: hex(ikm), aad: hex(aad), encKey: hex(encKey), commitment: hex(commitment), auth: hex(auth),
    frame: hex(frame), plain: hex(utf8.encode(result.plaintext)), ciphertext: hex(wire.blob.subarray(48, -16)),
    tag: hex(wire.blob.subarray(-16)), header: hex(header), salt: hex(wire.salt), nonce: hex(wire.nonce),
    envelope: hex(wire.blob),
  };
}

module.exports = { probe, openRaw };
