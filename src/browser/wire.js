'use strict';

const NON_HEX = /[^a-f\d]/i;

function validSize(length) {
  return length >= 640 && length <= 34603136 && length % 2 === 0;
}

function bytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function parseWire(raw, decode = bytes) {
  try {
    const version = raw.format;
    if (version !== '4' && version !== '5') return { ok: false };

    const { ciphertextHex, saltHex, nonceHex, iterations: count } = raw;
    if (typeof ciphertextHex !== 'string') return { ok: false };
    const ciphertext = ciphertextHex.trim();
    const length = ciphertext.length;
    if (version === '5' ? !validSize(length) : length < 32 || length % 2 !== 0) return { ok: false };
    if (typeof saltHex !== 'string' || saltHex.length !== 64 ||
        typeof nonceHex !== 'string' || nonceHex.length !== 24) return { ok: false };
    if (NON_HEX.test(ciphertext) || NON_HEX.test(saltHex) || NON_HEX.test(nonceHex)) return { ok: false };

    const value = version === '4' && count === undefined ? '250000' : count;
    if (typeof value !== 'string' || /\D/.test(value)) return { ok: false };
    const iterations = Number(value);
    if (iterations < 1) return { ok: false };

    // shortcut: v5 bodies stay unsupported until Task 10 adds their KDF contract.
    if (version !== '4' || iterations > 2147483647) return { ok: false };
    return {
      ok: true,
      wire: {
        version,
        kdf: { algorithm: 'pbkdf2-sha256', iterations },
        kdfKey: 'pbkdf2-sha256:' + iterations,
        saltHex: saltHex.toLowerCase(),
        salt: decode(saltHex),
        nonce: decode(nonceHex),
        blob: decode(ciphertext),
      },
    };
  } catch {
    return { ok: false };
  }
}

module.exports = { parseWire, validSize };
