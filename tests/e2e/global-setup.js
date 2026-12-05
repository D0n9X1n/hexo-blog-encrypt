'use strict';

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const { generateSite } = require('../helpers/generateSite');
const { serveSite } = require('../helpers/serveSite');
const { discoverThemes } = require('../helpers/buildSite');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const E2E_DIR = __dirname;

// The generator rewrites (or strips) the bundle's trailing sourceMappingURL so
// it points at the emitted hashed map (#262). Everything before it must match.
const SOURCEMAP_COMMENT_RE = /\n?\/\/# sourceMappingURL=\S+\s*$/;

/**
 * Playwright globalSetup using the return-teardown pattern (Playwright
 * 1.27+): the function returns an async teardown closure that runs after
 * all tests complete. The HTTP server handle stays inside the same
 * closure that started it, avoiding any non-serializable cross-file
 * handle hand-off.
 *
 * NO separate `global-teardown.js` file is needed (and `playwright.config.js`
 * does NOT set a `globalTeardown` key).
 */
module.exports = async () => {
  // Wave 7+: the browser bundle is built on demand (it's gitignored). Run
  // `npm run build` BEFORE generateSite so the bundle exists when the Hexo
  // generator emits the hashed asset, and the artifact-identity preflight
  // below has something to checksum.
  execSync('npm run build', { cwd: REPO_ROOT, stdio: 'inherit' });

  const { publicDir } = await generateSite();

  // Follow each generated tag to its asset and verify the bytes the browser will check.
  const html = fs.readFileSync(path.join(publicDir, 'encrypted-default/index.html'), 'utf8');
  const pageURL = 'https://fixture.invalid/encrypted-default/';
  for (const [dir, re, source, tag, attr] of [
    ['css', /^hbe\.[0-9a-f]{10}\.css$/, 'hbe.style.css', /<link\b[^>]*\brel="stylesheet"[^>]*>/g, 'href'],
    ['lib', /^hbe\.[0-9a-f]{10}\.js$/, 'hbe.bundle.js', /<script\b[^>]*\bdata-pjax\b[^>]*>/g, 'src'],
  ]) {
    const names = fs.readdirSync(path.join(publicDir, dir)).filter(n => re.test(n));
    assert.strictEqual(names.length, 1, `expected one hashed asset in ${dir}; got ${names}`);
    const tags = html.match(tag) || [];
    assert.strictEqual(tags.length, 1, `expected one ${attr} tag`);
    const attribute = k => {
      const m = tags[0].match(new RegExp(`\\s${k}="([^"]+)"`));
      assert.ok(m, `missing ${k}`);
      return m[1];
    };
    const url = new URL(attribute(attr), pageURL);
    assert.strictEqual(url.href, new URL('/' + dir + '/' + names[0], pageURL).href);
    const file = path.join(publicDir, url.pathname.slice(1));
    const served = fs.readFileSync(file);
    const src = path.join(REPO_ROOT, 'lib', source);
    let expected = fs.readFileSync(src);
    if (dir === 'lib') {
      const mapped = fs.existsSync(src + '.map');
      assert.strictEqual(fs.existsSync(file + '.map'), mapped);
      if (mapped) assert.deepStrictEqual(fs.readFileSync(file + '.map'), fs.readFileSync(src + '.map'));
      const tail = mapped ? `\n//# sourceMappingURL=${names[0]}.map\n` : '\n';
      expected = Buffer.from(expected.toString('utf8').replace(SOURCEMAP_COMMENT_RE, tail));
    }
    assert.deepStrictEqual(served, expected, `bytes differ: ${file}`);
    assert.strictEqual(attribute('integrity'), 'sha384-' + crypto.createHash('sha384').update(served).digest('base64'), file);
  }

  const server = await serveSite({ root: publicDir });

  // Workers are spawned AFTER globalSetup; they inherit this env var.
  process.env.E2E_BASE_URL = server.url;

  // Debug aids only — NOT used for teardown (the server handle lives in
  // the closure returned below).
  fs.writeFileSync(
    path.join(E2E_DIR, '.runtime.json'),
    JSON.stringify({ baseURL: server.url, publicDir }, null, 2),
    'utf8'
  );
  fs.writeFileSync(
    path.join(E2E_DIR, '.themes.json'),
    JSON.stringify(discoverThemes(), null, 2),
    'utf8'
  );

  return async () => {
    try {
      await server.close();
    } catch (_e) {
      // Best-effort: don't mask the real test failure with a teardown error.
    }
  };
};
