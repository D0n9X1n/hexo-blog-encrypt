'use strict';

const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { load } = require('js-yaml');
const { encrypt } = require('../../src/server/crypto');
const { createRenderer } = require('../../src/server/template');
const { verifyDemo } = require('../../scripts/verify-demo');

const repo = path.resolve(__dirname, '../..');
const renderer = createRenderer({ templateDir: path.join(repo, 'lib') });
const css = 'css/hbe.a123456789.css';
const js = 'lib/hbe.0123456789.js';
const sri = bytes => 'sha384-' + createHash('sha384').update(bytes).digest('base64');
const tags = `<link rel="stylesheet" href="/hexo-blog-encrypt/${css}" integrity="${sri('style')}">` +
  `<script data-pjax src="/hexo-blog-encrypt/${js}" integrity="${sri('bundle')}"></script>`;
const secret = 'the eagle has landed';
let wire;
before(async () => {
  wire = await encrypt(secret, 'hello', { kdf: { algorithm: 'pbkdf2-sha256', iterations: 100000 } });
});

function site(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hbe-demo-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (name, text) => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  write('index.html', 'Demo');
  const rows = renderer.listThemes().map(theme =>
    `<tr><td><a href="/hexo-blog-encrypt/demo/theme/${theme}/">${theme}</a></td><td>Description</td></tr>`);
  write('demo/themes/index.html', `<article class="article-entry"><table><tbody>${rows.join('')}</tbody></table></article>` +
    '<aside><a href="/hexo-blog-encrypt/demo/theme/xray/">Recent: xray</a></aside>');
  write(css, 'style');
  write(js, 'bundle');
  for (const theme of renderer.listThemes()) {
    const prompt = renderer.render({ theme, format: 5, salt: wire.salt.toString('hex'), nonce: wire.nonce.toString('hex'),
      ciphertext: wire.ciphertext.toString('hex'), kdfIterations: 100000 });
    write(`demo/theme/${theme}/index.html`, prompt + tags);
  }
  return { root, write };
}

test('Pages runs the offline verifier after the registry-backed build and before upload', () => {
  const { jobs } = load(fs.readFileSync(path.join(repo, '.github/workflows/deploy-demo.yml'), 'utf8'));
  const { steps } = jobs.build;
  const install = steps.findIndex(s => s['working-directory'] === 'demo' && s.run?.startsWith('npm install'));
  const build = steps.findIndex(s => s.run?.includes('npx hexo generate'));
  const gate = steps.findIndex(s => s.run === 'node scripts/verify-demo.js demo/public');
  const upload = steps.findIndex(s => s.uses?.startsWith('actions/upload-pages-artifact@'));
  assert.ok(install >= 0 && install < build && build < gate && gate < upload);
  assert.equal(steps[gate].if, "steps.freshness.outputs.stale != 'true'");
  assert.equal(jobs.deploy.needs, 'build');
});

test('verifies all eleven prompts and the gallery alongside an unrelated SRI stylesheet and PJAX script', async t => {
  const { root, write } = site(t);
  const style = 'body { margin: 0; }';
  write('css/style.css', style);
  write('js/script.js', 'void 0;');
  fs.appendFileSync(path.join(root, 'demo/theme/default/index.html'),
    `<link rel="stylesheet" href="/hexo-blog-encrypt/css/style.css" integrity="${sri(style)}">` +
    '<script data-pjax src="/hexo-blog-encrypt/js/script.js"></script>');
  assert.equal(await verifyDemo(root), 11);
});

for (const [label, change] of [
  ['missing theme link', s => s.replace('<a href="/hexo-blog-encrypt/demo/theme/minimal/">minimal</a>', '')],
  ['sidebar link masking a missing entry', s => s.replace('theme/xray/">xray</a>', 'theme/missing/">xray</a>')],
  ['swapped labels', s => s.replace('>blink</a>', '>SWAP</a>').replace('>card</a>', '>blink</a>').replace('>SWAP</a>', '>card</a>')],
  ['duplicate entry', s => s.replace('</tbody>', '<tr><td><a href="/hexo-blog-encrypt/demo/theme/card/">card</a></td></tr></tbody>')],
  ['missing target', s => s.replace('href="/hexo-blog-encrypt/demo/theme/card/"', 'data-missing="card"')],
  ['relative theme URL', s => s.replace('href="/hexo-blog-encrypt/demo/theme/card/"', 'href="../theme/card/"')],
  ['link outside the demo', s => s.replace('/hexo-blog-encrypt/demo/theme/card/', 'https://other.invalid/demo/theme/card/')],
]) {
  test(`rejects invalid gallery: ${label}`, async t => {
    const { root, write } = site(t);
    const file = 'demo/themes/index.html';
    const original = fs.readFileSync(path.join(root, file), 'utf8');
    const changed = change(original);
    assert.notEqual(changed, original, 'mutation must change fixture');
    write(file, changed);
    await assert.rejects(verifyDemo(root), /gallery/);
  });
}

test('rejects a demo without the theme gallery', async t => {
  const { root } = site(t);
  fs.rmSync(path.join(root, 'demo/themes'), { recursive: true });
  await assert.rejects(verifyDemo(root), /gallery/);
});

// Start each mutation from the same working site. Damage a real tag or file,
// not a verifier helper. The separate success case checks the intact site.
const post = 'demo/theme/blink/index.html';
for (const [label, change] of [
  ['wrapper version', s => s.replace('data-hbe-format="5"', 'data-hbe-format="4"')],
  ['wrapper identity', s => s.replace('id="hexo-blog-encrypt"', 'id="elsewhere"')],
  ['different prompt theme', s => s.replaceAll('-blink', '-card')],
  ['inert wrapper', s => `<template>${s}</template>${tags}`],
  ['detached payload', s => s.replace(/(<script id="hbeData"[\s\S]*?<\/script>)/, '</div>$1')],
  ['invalid envelope header', s => s.replace('4842453505', '4842453404')],
  ['truncated hex envelope', s => s.replace(wire.ciphertext.toString('hex'), '4842453505')],
  ['damaged authentication tag', s => s.replace(wire.ciphertext.toString('hex'),
    wire.ciphertext.subarray(0, -1).toString('hex') + (wire.ciphertext.at(-1) ^ 1).toString(16).padStart(2, '0'))],
  ['incorrect CSS root', s => s.replace(`/hexo-blog-encrypt/${css}`, `/${css}`)],
  ['external JS substitution', s => s.replace(`src="/`, `src="https://other.invalid/`)],
  ['cross-origin base', s => `<base href="https://other.invalid/">${s}`],
  ['extra legacy CSS link', s => s + '<link rel="stylesheet" href="/hexo-blog-encrypt/css/hbe.style.css">'],
  ['duplicate hashed JS tag', s => s + tags.slice(tags.indexOf('<script'))],
  ['duplicate external HBE bundle', s => s + `<script src="https://other.invalid/${js}"></script>`],
  ['unrelated stylesheet replacing HBE CSS', s => s.replace(css, 'css/style.css')],
  ['disabled plugin stylesheet', s => s.replace('rel="stylesheet"', 'rel="stylesheet" disabled')],
  ['non-executable bundle', s => s.replace('script data-pjax', 'script type="application/json" data-pjax')],
  ['non-stylesheet link', s => s.replace('rel="stylesheet"', 'rel="alternate"')],
  ['missing CSS integrity', s => s.replace(`integrity="${sri('style')}"`, '')],
  ['extra JS integrity token', s => s.replace(sri('bundle'), `${sri('bundle')} sha384-other`)],
]) {
  test(`rejects ${label} in the theme page`, async t => {
    const { root, write } = site(t);
    const original = fs.readFileSync(path.join(root, post), 'utf8');
    const changed = change(original);
    assert.notEqual(changed, original, 'mutation must change fixture');
    write(post, changed);
    await assert.rejects(verifyDemo(root), /blink/);
  });
}

for (const [file, bytes, error] of [
  [css, 'style\n', /css/], [js, 'bundle\n', /js/],
  ['css/hbe.style.css', 'style', /css/], ['lib/hbe.f987654321.js', 'bundle', /lib/],
  ['index.html', secret, /index\.html/], ['archives/2024/index.html', secret, /archives/],
  ['search.json', JSON.stringify({ text: secret }), /search\.json/],
]) {
  test(`rejects damaged, stale or leaking output: ${file}`, async t => {
    const { root, write } = site(t);
    write(file, bytes);
    await assert.rejects(verifyDemo(root), error);
  });
}

for (const invalid of ['hbe.abc.css', 'hbe.A123456789.css', 'hbe.0123456789a.css']) {
  test(`rejects even consistently referenced misnamed asset ${invalid}`, async t => {
    const { root } = site(t);
    fs.renameSync(path.join(root, css), path.join(root, 'css', invalid));
    for (const theme of renderer.listThemes()) {
      const file = path.join(root, 'demo/theme', theme, 'index.html');
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(css, `css/${invalid}`));
    }
    await assert.rejects(verifyDemo(root), /css/);
  });
}
