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

  for (const mapped of [true, false]) {
    test(`emitted JS has UTF-8 text, BOM and exact SHA-384 (map: ${mapped})`, () => {
      const { createGenerator } = require('../../src/server/generator');
      const [, js, map] = createGenerator({ bundlePath: BUNDLE_PATH, cssPath: require.resolve('../../lib/hbe.style.css'),
        sourcemapPath: mapped ? BUNDLE_PATH + '.map' : null })();
      const bytes = js.data();
      assert.equal(bytes.subarray(0, 3).toString('hex'), 'efbbbf');
      assert.equal(js.integrity, 'sha384-' + require('node:crypto').createHash('sha384').update(bytes).digest('base64'));
      const text = bytes.toString('utf8');
      assert.ok(text.includes('已忘记保存的密钥.'));
      if (!mapped) return assert.ok(!text.includes('//# sourceMappingURL='));
      assert.ok(text.endsWith('//# sourceMappingURL=' + path.basename(map.path) + '\n'));

      // Generated columns are UTF-16 offsets, not UTF-8 byte counts. Trace a
      // literal after other Chinese text on the same minified line, using the
      // actual signed route (including banner), back to the original quotes.
      const before = text.split('"已忘记保存的密钥."');
      assert.equal(before.length, 2);
      const prefix = before[0].split('\n');
      const line = prefix.length - 1, column = prefix[line].length;
      const entry = new (require('node:module').SourceMap)(JSON.parse(map.data())).findEntry(line, column);
      assert.deepEqual([entry.generatedLine, entry.generatedColumn], [line, column]);
      assert.equal(entry.originalSource, '../src/browser/i18n.js');
      const source = fs.readFileSync(path.resolve(path.dirname(BUNDLE_PATH), entry.originalSource), 'utf8');
      assert.ok(source.split('\n')[entry.originalLine].slice(entry.originalColumn).startsWith("'已忘记保存的密钥.'"));
    });
  }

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
