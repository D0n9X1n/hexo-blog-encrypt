'use strict';

const { test, expect } = require('./fixtures');
const { installProbe } = require('../helpers/browser-probe');
const vectors = require('../fixtures/rfc7914.json');

test.beforeEach(async ({ page }) => {
  await installProbe(page, require.resolve('../../src/browser/scrypt'));
});

for (const row of vectors) {
  test(`RFC 7914 section 12: N=${row[2]}, r=${row[3]}, p=${row[4]}`, async ({ page }) => {
    const result = await page.evaluate(async ([P, S, N, r, p]) => {
      const e = new TextEncoder();
      const bytes = await window.SP1Probe.scrypt(e.encode(P), e.encode(S), N, r, p, 64);
      return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    }, row);
    expect(result).toBe(row[5]);
  });
}

test('the default ROMix scheduler lets a real timer run at every yield', async ({ page }) => {
  const timing = await page.evaluate(async () => {
    const timer = window.setTimeout.bind(window);
    let slices = 0, beats = 0, done = false;
    try {
      window.setTimeout = (fn, ms, ...args) => {
        if (ms === 0) {
          slices++;
          timer(() => { if (!done) beats++; }, 0);
        }
        return timer(fn, ms, ...args);
      };
      const e = new TextEncoder();
      await window.SP1Probe.scrypt(e.encode('pleaseletmein'), e.encode('SodiumChloride'), 16384, 8, 1, 64);
      done = true;
      return [slices, beats];
    } finally {
      window.setTimeout = timer;
    }
  });
  expect(timing).toEqual([16, 16]);
});

for (const fail of [false, true]) {
  test(`all five live scratch arrays are wiped on ${fail ? 'rejection' : 'success'}`, async ({ page }) => {
    const result = await page.evaluate(async fail => {
      const password = Uint8Array.of(1), salt = Uint8Array.of(2);
      const steps = [];
      let refs = [], error = null;
      const checkpoint = (tick, owned) => {
        const same = refs.every((a, i) => a === owned[i]);
        refs = owned.slice();
        steps.push({ tick, same, live: refs.some(a => a.some(x => x !== 0)) });
        if (fail && tick === 4096) throw new Error('injected checkpoint failure');
      };
      try {
        await window.SP1Probe.scrypt(password, salt, 512, 1, 4, 64, checkpoint);
      } catch (e) {
        error = e.message;
      }
      return {
        steps, error, lengths: refs.map(a => a.length),
        wiped: refs.every(a => a.every(x => x === 0)), inputs: [...password, ...salt],
      };
    }, fail);
    expect(result).toEqual({
      steps: [2048, 4096].map(tick => ({ tick, same: true, live: true })),
      error: fail ? 'injected checkpoint failure' : null,
      lengths: [512, 16384, 64, 16, 16], wiped: true, inputs: [1, 2],
    });
  });
}
