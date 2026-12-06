'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash, webcrypto } = require('node:crypto');
const { JSDOM } = require('jsdom'); // Locked via hexo-renderer-marked; scripts and resource loading stay disabled.
const { parseWire } = require('../src/browser/wire');
const { tryDecryptWithPassword } = require('../src/browser/crypto');

globalThis.crypto ||= webcrypto; // Node 18
const prefix = '/hexo-blog-encrypt/';
const origin = 'https://d0n9x1n.github.io';
const secret = 'the eagle has landed';
const themes = ['blink', 'card', 'default', 'flip', 'minimal', 'shrink', 'surge', 'terminal', 'up', 'wave', 'xray'];

function checkForLeaks(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) checkForLeaks(file);
    else {
      assert.ok(entry.isFile(), `Unexpected entry: ${file}`);
      assert.ok(!fs.readFileSync(file).includes(secret), `Demo secret in ${file}`);
    }
  }
}

function asset(root, dir, pattern) {
  const names = fs.readdirSync(path.join(root, dir)).filter(n => /^hbe\./i.test(n));
  const name = names.find(n => pattern.test(n));
  assert.ok(name && names.every(n => n === name || (dir === 'lib' && n === name + '.map')),
    `Expected one hashed asset in ${dir}; found ${names.join(', ')}`);
  const bytes = fs.readFileSync(path.join(root, dir, name));
  return { url: `${prefix}${dir}/${name}`, integrity: 'sha384-' + createHash('sha384').update(bytes).digest('base64') };
}

function checkReference(doc, selector, attr, expected) {
  const tags = [...doc.querySelectorAll(selector)].filter(tag => /\/hbe\./i.test(new URL(tag[attr], doc.baseURI).pathname));
  assert.equal(tags.length, 1, `Expected one reference to ${expected.url}`);
  const [tag] = tags;
  assert.equal(tag.getAttribute(attr), expected.url, `Wrong URL for ${expected.url}`);
  assert.equal(tag[attr], origin + expected.url, `Wrong resolved URL for ${expected.url}`);
  if (attr === 'href') assert.ok(tag.matches('link[rel="stylesheet"]:not([disabled])'), `Not an active stylesheet: ${expected.url}`);
  else assert.ok(tag.matches('script[data-pjax]:not([type]):not([nomodule])'), `Not the demo bundle script: ${expected.url}`);
  assert.equal(tag.getAttribute('integrity'), expected.integrity, `SHA-384 mismatch: ${expected.url}`);
}

function checkGallery(root) {
  const page = 'demo/themes/';
  const file = path.join(root, page, 'index.html');
  assert.ok(fs.existsSync(file), 'Theme gallery missing: demo/themes/index.html');
  const { window } = new JSDOM(fs.readFileSync(file, 'utf8'), { url: origin + prefix + page });
  try {
    // Landscape's sidebar can link the same demos. Verify the rows readers actually choose from.
    const tables = window.document.querySelectorAll('.article-entry table');
    assert.equal(tables.length, 1, 'Expected one theme gallery table');
    const rows = [...tables[0].tBodies].flatMap(body => [...body.rows]);
    assert.equal(rows.length, themes.length, 'Unexpected theme gallery row count');
    for (const [i, theme] of themes.entries()) {
      const links = rows[i].cells[0]?.querySelectorAll('a') || [];
      const url = `${prefix}demo/theme/${theme}/`;
      assert.equal(links.length, 1, `Expected one gallery link for ${theme}`);
      assert.deepEqual([links[0].textContent.trim(), links[0].getAttribute('href'), links[0].href],
        [theme, url, origin + url], `Incorrect theme gallery entry for ${theme}`);
    }
  } finally {
    window.close();
  }
}

async function verifyDemo(root) {
  assert.ok(fs.statSync(path.join(root, 'index.html')).isFile(), 'demo index missing');
  checkForLeaks(root);
  checkGallery(root);
  const css = asset(root, 'css', /^hbe\.[0-9a-f]{10}\.css$/);
  const js = asset(root, 'lib', /^hbe\.[0-9a-f]{10}\.js$/);
  for (const theme of themes) {
    const page = `demo/theme/${theme}/`;
    const html = fs.readFileSync(path.join(root, page, 'index.html'), 'utf8');
    const { window } = new JSDOM(html, { url: origin + prefix + page });
    try {
      const doc = window.document;
      checkReference(doc, 'link[href]', 'href', css);
      checkReference(doc, 'script[src]', 'src', js);
      const wrappers = doc.querySelectorAll('div#hexo-blog-encrypt.hbe-container[data-hbe-format="5"]');
      assert.equal(wrappers.length, 1, 'Expected a format 5 wrapper');
      const [wrapper] = wrappers;
      assert.ok(wrapper.querySelector(`form#hbeForm .hbe-input-${theme} input#hbePass[type="password"]`), 'Wrong theme prompt');
      const payloads = wrapper.querySelectorAll('script#hbeData[type="hbeData"]');
      assert.equal(payloads.length, 1, 'Expected an encrypted payload inside the wrapper');
      const { hbeFormat, kdfIterations, salt, nonce } = wrapper.dataset;
      const { ok, wire } = parseWire({ format: hbeFormat, iterations: kdfIterations, saltHex: salt,
        nonceHex: nonce, ciphertextHex: payloads[0].textContent });
      assert.ok(ok, 'Invalid format 5 envelope');
      const result = await tryDecryptWithPassword({ wire, password: 'hello' });
      assert.ok(result.ok && result.plaintext.includes(secret), 'Could not unlock the expected demo body');
    } catch (error) {
      throw new Error(`${page}: ${error.message}`, { cause: error });
    } finally {
      window.close();
    }
  }
  return themes.length;
}

if (require.main === module) {
  verifyDemo(process.argv[2]).then(count => console.log(`Verified ${count} demo theme posts.`)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { verifyDemo };
