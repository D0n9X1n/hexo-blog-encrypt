'use strict';

const { createCipheriv, pbkdf2Sync, randomBytes } = require('node:crypto');
const { test, expect } = require('./fixtures');
const { routeWire } = require('../helpers/route-wire');
const frozen = require('../fixtures/v4-10000001.json');

const path = '/autosave-default/';
const secret = 'THE SECRET IS BUTTERFLY';
const kdfWait = { timeout: 15000 };
const forget = page => page.getByRole('button', { name: 'Forget saved key' });

async function submit(page, password = 'hello') {
  const input = page.locator('#hbePass');
  await input.fill(password);
  await input.press('Enter');
}

// Inspect only record metadata; never export the key. Each poll closes its DB.
function records(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('hexo-blog-encrypt', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const req = db.transaction('keys').objectStore('keys').getAll();
      db.close();
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve(req.result.map(r => [r.version, r.key.algorithm.name, r.key.extractable]));
    };
  }));
}

function routeHtml(page, transform) {
  return page.route('**' + path, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: transform(await response.text()) });
  });
}

function observeCrypto(page) {
  return page.addInitScript(() => {
    window.cryptoCalls = [];
    for (const name of ['importKey', 'deriveBits', 'deriveKey', 'sign', 'decrypt']) {
      const original = SubtleCrypto.prototype[name];
      SubtleCrypto.prototype[name] = function(...args) {
        window.cryptoCalls.push(name);
        return original.apply(this, args);
      };
    }
  });
}

test('generated v5 clears the connected input on manual and cached reveal, not on failure', async ({ page }) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    window.valuesAtSwap = [];
    window.modes = [];
    window.addEventListener('hexo-blog-decrypt', e => window.modes.push(e.detail.mode));
    const replace = Node.prototype.replaceChild;
    Node.prototype.replaceChild = function(next, old) {
      if (old.id === 'hexo-blog-encrypt' && next.classList.contains('hbe-decrypted-content')) {
        window.valuesAtSwap.push(old.querySelector('input').value);
      }
      return replace.call(this, next, old);
    };
  });
  await page.goto(path);
  const input = page.locator('#hbePass');
  await expect(page.locator('#hexo-blog-encrypt')).toHaveAttribute('data-hbe-format', '5');
  expect(await input.evaluate(e => ['autocomplete', 'spellcheck', 'autocapitalize', 'autocorrect']
    .map(a => e.getAttribute(a)))).toEqual(['current-password', 'false', 'off', 'off']);

  await submit(page, 'wrong');
  const wpm = await page.locator('#hexo-blog-encrypt').getAttribute('data-wpm');
  await expect(page.getByRole('alert')).toHaveText(wpm, kdfWait);
  await expect(input).toBeFocused();
  expect(await input.evaluate(e => [e.value, e.selectionStart, e.selectionEnd])).toEqual(['wrong', 0, 5]);

  await submit(page);
  await expect(page.locator('.hbe-decrypted-content')).toContainText(secret, kdfWait);
  expect(await page.evaluate(() => [window.valuesAtSwap, window.modes])).toEqual([[''], ['manual']]);
  await expect.poll(() => records(page)).toEqual([['5', 'HKDF', false]]);

  // A non-empty restored field makes the cached-path check discriminating.
  await routeHtml(page, html => html.replace('id="hbePass"', 'id="hbePass" value="restored"'));
  await page.reload();
  await expect(forget(page)).toBeVisible();
  expect(await page.evaluate(() => [window.valuesAtSwap, window.modes])).toEqual([[''], ['cached']]);
});

test('theme password attributes survive setup and manual unlock', async ({ page }) => {
  await routeHtml(page, html => html.replace('id="hbePass"',
    'id="hbePass" autocomplete="off" spellcheck="true" autocapitalize="words" autocorrect="on"'));
  await page.goto(path);
  expect(await page.locator('#hbePass').evaluate(e => ['autocomplete', 'spellcheck', 'autocapitalize', 'autocorrect']
    .map(a => e.getAttribute(a)))).toEqual(['off', 'true', 'words', 'on']);
  await submit(page);
  await expect(page.locator('.hbe-decrypted-content')).toContainText(secret, kdfWait);
});

test('frozen v4 opens with deployed v5 bundle', async ({ page }) => {
  test.setTimeout(120000);
  const wire = { ...frozen, format: '4', autoSave: true };
  await routeWire(page, path, wire);
  await page.goto(path);
  await submit(page, frozen.password);
  const content = page.locator('.hbe-decrypted-content');
  await expect(content).toHaveText('v4 frozen', { timeout: 90000 });
  await expect.poll(() => records(page)).toEqual([['4', 'AES-GCM', false]]);
  await page.reload();
  await expect(forget(page)).toBeVisible();
  await expect(content).toHaveText('v4 frozen');

  // A v4 rebuild reuses the salt and cost, not the IV or ciphertext. Exercise
  // the old type-only payload selector on this reload as well.
  const iv = randomBytes(12);
  const key = pbkdf2Sync(frozen.password, Buffer.from(frozen.salt, 'hex'), frozen.iterations, 32, 'sha256');
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  wire.nonce = iv.toString('hex');
  wire.ciphertext = Buffer.concat([cipher.update(frozen.plaintext), cipher.final(), cipher.getAuthTag()]).toString('hex');
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('hbeData').removeAttribute('id');
  }));
  await page.reload();
  await expect(forget(page)).toBeVisible();
  await expect(content).toHaveText('v4 frozen');
});

test('unknown version reports localized incompatibility without touching the payload', async ({ page }) => {
  await routeHtml(page, html => html.replace('<html>', '<html lang="zh-CN">')
    .replace('data-hbe-format="5"', 'data-hbe-format="6"').replace(/data-salt="[^"]*"/, ''));
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    window.payloadReads = 0;
    Object.defineProperty(document.getElementById('hbeData'), 'textContent', { get() {
      window.payloadReads++;
      throw Error('unsupported payload read');
    } });
  }));
  await page.goto(path);
  expect(await page.evaluate(() => window.payloadReads)).toBe(0);
  await expect(page.getByRole('alert')).toContainText('插件版本不兼容');
});

for (const fault of ['invalid header', 'short body', 'oversized body', 'type-only payload', 'malformed cost']) {
  test(`recognized v5 rejects ${fault} without crypto, focus or navigation`, async ({ page }) => {
    await observeCrypto(page);
    await page.addInitScript(fault => document.addEventListener('DOMContentLoaded', () => {
      const node = document.getElementById('hbeData');
      const el = document.getElementById('hexo-blog-encrypt');
      el.dataset.wpm = 'Malformed post';
      if (fault === 'invalid header') node.textContent = '00' + node.textContent.trim().slice(2);
      if (fault === 'short body') node.textContent = node.textContent.trim().slice(0, 638);
      if (fault === 'oversized body') node.textContent = node.textContent.trim().padEnd(34603138, '0');
      if (fault === 'type-only payload') node.removeAttribute('id');
      if (fault === 'malformed cost') el.dataset.kdfIterations += 'x';
    }), fault);
    await page.goto(path);
    const alert = page.getByRole('alert');
    await expect(alert).toHaveText('Malformed post');
    await expect(page.locator('#hbePass')).not.toBeFocused();
    await alert.evaluate(el => { el.textContent = ''; });
    await submit(page);
    await expect(alert).toHaveText('Malformed post');
    expect(await page.evaluate(() => window.cryptoCalls)).toEqual([]);
    await expect(page.locator('.hbe-decrypted-content')).toHaveCount(0);
  });
}

test('an insecure context reports Web Crypto unavailable without attempting decryption', async ({ page }) => {
  await observeCrypto(page);
  await page.addInitScript(() => Object.defineProperty(window, 'isSecureContext', { value: false }));
  await page.goto(path);
  await expect(page.getByRole('alert')).toContainText('Web Crypto is unavailable');
  await submit(page);
  await expect(page.getByRole('alert')).toContainText('Web Crypto is unavailable');
  expect(await page.evaluate(() => window.cryptoCalls)).toEqual([]);
  await expect(page.locator('.hbe-decrypted-content')).toHaveCount(0);
});

for (const failure of ['never settles', 'throws SecurityError']) {
  test(`manual reveal does not wait or save raw keys when IndexedDB ${failure}`, async ({ page }) => {
    await page.addInitScript(failure => {
      window.opens = 0;
      window.modes = [];
      window.addEventListener('hexo-blog-decrypt', e => window.modes.push(e.detail.mode));
      IDBFactory.prototype.open = () => {
        window.opens++;
        if (failure === 'throws SecurityError') throw new DOMException('Storage denied', 'SecurityError');
        return {}; // No success, error or blocked notification.
      };
    }, failure);
    await page.goto(path);
    await submit(page);
    await expect.poll(() => page.evaluate(() => window.modes), kdfWait).toEqual(['manual']);
    await expect(page.locator('.hbe-decrypted-content')).toContainText(secret);
    expect(await page.evaluate(() => [window.opens, Object.keys(localStorage), Object.keys(sessionStorage)]))
      .toEqual([2, [], []]);
  });
}

test('abort after delete keeps the saved key and lets the reader retry', async ({ page }) => {
  await page.goto(path);
  await submit(page);
  await expect(page.locator('.hbe-decrypted-content')).toContainText(secret, kdfWait);
  await expect.poll(() => records(page)).toEqual([['5', 'HKDF', false]]);
  await page.reload();
  const button = forget(page);
  const status = page.getByRole('status');
  await expect(button).toBeVisible();

  await page.evaluate(() => {
    let resolveAbort;
    window.aborted = new Promise(resolve => { resolveAbort = resolve; });
    const del = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function(key) {
      const request = del.call(this, key), tx = this.transaction;
      request.addEventListener('success', () => {
        tx.addEventListener('abort', () => resolveAbort(true), { once: true });
        tx.abort();
      }, { once: true });
      return request;
    };
  });
  const abortControl = page.locator('.hbe-forget-button');
  await abortControl.focus();
  await page.keyboard.press('Enter');
  await page.evaluate(() => window.aborted);
  await expect(abortControl).toBeEnabled();
  await expect(abortControl).toBeFocused();
  await expect(page.locator('.hbe-forget [role=status]')).toBeEmpty();
  await expect(page.locator('.hbe-forget [role=status]')).not.toBeFocused();
  await expect(page.locator('.hbe-decrypted-content')).toBeVisible();

  await page.reload();
  await expect(button).toBeVisible();
  await button.click();
  await expect(status).toHaveText('Saved key forgotten.');
  await expect(status).toBeFocused();
  await expect(button).toHaveCount(0);
  expect(await records(page)).toEqual([]);
});
