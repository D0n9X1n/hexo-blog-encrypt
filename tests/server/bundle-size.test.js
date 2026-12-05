'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BUNDLE_PATH = path.resolve(__dirname, '../../lib/hbe.bundle.js');
// 16 KiB fits zero-dependency, CSP-safe pure-JS scrypt, the v4/v5 reader,
// and the IndexedDB cache, with headroom for SP2/SP4.
const MAX_BYTES = 16384;
const fits = (n) => n <= MAX_BYTES;

test('approved SP1 budget boundary', () => {
  assert.deepEqual([16384, 16385].map(fits), [true, false]);
});

if (!fs.existsSync(BUNDLE_PATH)) {
  test.skip('lib/hbe.bundle.js missing — run `npm run build` first');
} else {
  test(`browser bundle is ≤ ${MAX_BYTES} bytes (current budget)`, () => {
    const bytes = fs.statSync(BUNDLE_PATH).size;
    assert.ok(
      fits(bytes),
      `lib/hbe.bundle.js is ${bytes} bytes, over the ${MAX_BYTES}-byte budget. ` +
      'Either trim the bundle or raise MAX_BYTES with explicit justification.'
    );
  });

  test('browser bundle is non-empty', () => {
    const bytes = fs.statSync(BUNDLE_PATH).size;
    assert.ok(bytes > 0, 'lib/hbe.bundle.js exists but is 0 bytes');
  });

  test('browser bundle sourcemap exists alongside the bundle', () => {
    assert.ok(
      fs.existsSync(BUNDLE_PATH + '.map'),
      'lib/hbe.bundle.js.map should be emitted alongside the bundle'
    );
  });
}
