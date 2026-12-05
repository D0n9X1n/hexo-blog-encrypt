'use strict';

const { test, expect } = require('./fixtures');
const { installProbe } = require('../helpers/browser-probe');
const { scryptSync } = require('node:crypto');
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

test('ROMix without native scheduler lets a real timer run at every yield', async ({ page }) => {
  const timing = await page.evaluate(async () => {
    Object.defineProperty(window, 'scheduler', { configurable: true, value: undefined });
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

for (const [N, p, turns] of [[16384, 1, 16], [32768, 3, 96]]) {
  test(`an independent timer and frame run inside ${turns} ROMix checkpoints`, async ({ page }) => {
    const state = await page.evaluate(async ([N, p]) => {
      const timer = window.setTimeout.bind(window), frame = window.requestAnimationFrame.bind(window);
      let checkpoints = 0, tick = 0, paint = 0, frames = 0;
      function note() {
        if (++checkpoints === 1) {
          timer(() => { tick = checkpoints; }, 0);
          frame(() => { paint = checkpoints; });
        }
      }
      // Observe only the task selected for a checkpoint, not its watchdog.
      window.setTimeout = (fn, ms, ...args) => { if (!ms) note(); return timer(fn, ms, ...args); };
      window.requestAnimationFrame = fn => { note(); frames++; return frame(fn); };
      const native = window.scheduler?.yield?.bind(window.scheduler);
      if (native) window.scheduler.yield = () => { note(); return native(); };
      const bytes = await window.SP1Probe.scrypt(Uint8Array.of(1), Uint8Array.of(2), N, 8, p, 32);
      return { checkpoints, tick, paint, frames, native: !!native, bytes: [...bytes] };
    }, [N, p]);
    expect(state.checkpoints).toBe(turns);
    for (const beat of [state.tick, state.paint]) { expect(beat).toBeGreaterThan(0); expect(beat).toBeLessThan(turns); }
    expect(state.frames > 0).toBe(state.native);
    expect(Buffer.from(state.bytes)).toEqual(scryptSync(Uint8Array.of(1), Uint8Array.of(2), 32,
      { N, r: 8, p, maxmem: 64 * 2 ** 20 }));
  });
}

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
