'use strict';

const { test, expect } = require('./fixtures');
const { installProbe } = require('../helpers/browser-probe');
const { badFrames } = require('../helpers/bad-frames');
const vectors = require('../fixtures/sp1-vectors.json');

const text = hex => Buffer.from(hex, 'hex').toString('utf8');
const kdfs = ['PBKDF2-SHA256', 'PBKDF2-SHA512', 'scrypt'];
function rawFor(v) {
  return {
    format: '5', iterations: v.header.slice(10, 12) === '03' ? '32768' : '100000',
    saltHex: v.salt, nonceHex: v.nonce, ciphertextHex: v.envelope,
  };
}

async function open(page, raw, password) {
  return page.evaluate(async ([raw, password]) => {
    const result = await window.SP1Probe.openRaw(raw, password);
    return result.ok ? { ok: true, plaintext: result.plaintext } : result;
  }, [raw, password]);
}

test.beforeEach(async ({ page }) => {
  await installProbe(page, require.resolve('../helpers/crypto-probe'));
});

for (const [i, v] of vectors.entries()) {
  test(`${kdfs[i]} reproduces the transcript and opens only with the right password`, async ({ page }) => {
    test.setTimeout(60000);
    const transcript = await page.evaluate(v => window.SP1Probe.probe(v), v);
    expect(Object.keys(transcript).sort()).toEqual(Object.keys(v).filter(k => k !== 'password' && k !== 'prk').sort());
    for (const [name, value] of Object.entries(transcript)) expect(value, name).toBe(v[name]);
    expect(await open(page, rawFor(v), text(v.password))).toEqual({ ok: true, plaintext: text(v.plain) });
    expect(await open(page, rawFor(v), 'wrong')).toEqual({ ok: false });
  });
}

test('rejects five authenticated but invalid plaintext frames', async ({ page }) => {
  const v = vectors[0];
  expect(await open(page, rawFor(v), text(v.password))).toEqual({ ok: true, plaintext: text(v.plain) });
  const frames = badFrames(v);
  expect(frames).toHaveLength(5);
  for (const [i, raw] of frames.entries()) {
    expect(await open(page, raw, text(v.password)), `frame ${i}`).toEqual({ ok: false });
  }
});

test('size rejects precede hex decoding, and size or header rejects precede Web Crypto', async ({ page }) => {
  const v = vectors[0];
  const observations = await page.evaluate(async ({ raw, password }) => {
    const proto = Object.getPrototypeOf(crypto.subtle);
    const originals = new Map();
    const parse = window.parseInt;
    let calls = 0, decodes = 0;
    try {
      for (const method of ['importKey', 'deriveBits', 'deriveKey', 'sign', 'decrypt']) {
        const original = proto[method];
        originals.set(method, original);
        proto[method] = function (...args) { calls++; return original.apply(this, args); };
      }
      window.parseInt = (...args) => { if (args[1] === 16) decodes++; return parse(...args); };
      const run = async overrides => {
        calls = decodes = 0;
        const result = await window.SP1Probe.openRaw({ ...raw, ...overrides }, password);
        return { result: result.ok ? { ok: true, plaintext: result.plaintext } : result, calls, decodes };
      };
      const unknownKdf = raw.ciphertextHex.slice(0, 10) + 'ff' + raw.ciphertextHex.slice(12);
      return {
        control: await run({}),
        short: await run({ ciphertextHex: raw.ciphertextHex.slice(0, 638) }),
        long: await run({ ciphertextHex: 'a'.repeat(34603138) }),
        unknownKdf: await run({ ciphertextHex: unknownKdf }),
        disagreeingCost: await run({ iterations: '100001' }),
      };
    } finally {
      for (const [name, original] of originals) proto[name] = original;
      window.parseInt = parse;
    }
  }, { raw: rawFor(v), password: text(v.password) });
  expect(observations.control.result).toEqual({ ok: true, plaintext: text(v.plain) });
  expect(observations.control.calls).toBeGreaterThan(0);
  expect(observations.control.decodes).toBeGreaterThan(0);
  for (const size of ['short', 'long']) {
    expect(observations[size], size).toEqual({ result: { ok: false }, calls: 0, decodes: 0 });
  }
  for (const header of ['unknownKdf', 'disagreeingCost']) {
    expect(observations[header], header).toMatchObject({ result: { ok: false }, calls: 0 });
  }
});

for (const [i, v] of vectors.slice(0, 2).entries()) {
  test(`${kdfs[i]} rejects a valid KDF flip at the same cost and each mutated envelope field`, async ({ page }) => {
    const raw = rawFor(v), password = text(v.password);
    expect(await open(page, raw, password)).toEqual({ ok: true, plaintext: text(v.plain) });
    for (const [name, field, offset, mask] of [
      ['KDF', 'ciphertextHex', 5, 3], // Valid 01 <-> 02: authentication, not parsing, must fail.
      ['salt', 'saltHex', 0, 1], ['nonce', 'nonceHex', 0, 1],
      ['commitment', 'ciphertextHex', 16, 1], ['ciphertext', 'ciphertextHex', 48, 1],
      ['tag', 'ciphertextHex', v.envelope.length / 2 - 1, 1],
    ]) {
      const mutated = Buffer.from(raw[field], 'hex');
      mutated[offset] ^= mask;
      expect(await open(page, { ...raw, [field]: mutated.toString('hex') }, password), name).toEqual({ ok: false });
    }
  });
}
