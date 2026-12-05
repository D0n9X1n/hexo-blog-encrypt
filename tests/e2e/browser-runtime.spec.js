'use strict';

// Browser-runtime regressions that are not tied to one theme: several
// encrypted posts on one page, PJAX re-initialisation, Web Crypto
// capability errors, retry UX, saved-key cleanup and localized strings.
//
// Listeners that must survive navigation are installed with
// `page.addInitScript`, so they exist before the bundle runs.

const { test, expect } = require('./fixtures');

const { records } = require('../helpers/idb-records');
const { routeWire } = require('../helpers/route-wire');
const vectors = require('../fixtures/sp1-vectors.json');
const frozen = require('../fixtures/v4-10000001.json');

const MULTI = '/multi-posts/';
const ALPHA = { slug: 'multi-post-alpha', password: 'alpha-pass', secret: 'ALPHA-SECRET-31C4' };
const BRAVO = { slug: 'multi-post-bravo', password: 'bravo-pass', secret: 'BRAVO-SECRET-8D2E' };
const WRONG_PASS_MESSAGE =
  'Oh, this is an invalid password. Check and try again, please.';

function post(page, slug) {
  return page.locator(`article[data-slug="${slug}"]`);
}

// Record every hexo-blog-decrypt event with the post it came from.
async function recordDecryptEvents(page) {
  await page.addInitScript(() => {
    window.__hbeEvents = [];
    window.addEventListener('hexo-blog-decrypt', (e) => {
      const el = e.detail && e.detail.element;
      const article = el && el.closest ? el.closest('article') : null;
      window.__hbeEvents.push({
        mode: e.detail && e.detail.mode,
        slug: article ? article.dataset.slug : null,
        connected: !!(el && el.isConnected),
      });
    });
  });
}

const events = (page) => page.evaluate(() => window.__hbeEvents);

test.describe('multiple encrypted posts on one page (#246)', () => {
  test('each post unlocks independently even though the bundle runs once per post', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await recordDecryptEvents(page);
    await page.goto(MULTI);

    // The fixture really executes the bundle twice.
    await expect(page.locator('script[data-pjax][src*="/lib/hbe."]')).toHaveCount(2);

    const alpha = post(page, ALPHA.slug);
    const bravo = post(page, BRAVO.slug);
    const alphaInput = alpha.locator('input[type="password"]');
    const bravoInput = bravo.locator('input[type="password"]');
    await expect(alphaInput).toBeVisible();
    await expect(bravoInput).toBeVisible();

    // Each label still points at its own input.
    const ids = await page.locator('.hbe-container input[type="password"]')
      .evaluateAll((inputs) => inputs.map((i) => i.id));
    expect(new Set(ids).size, `password input ids must be unique: ${ids}`).toBe(2);
    for (const article of [alpha, bravo]) {
      const pair = await article.evaluate((a) => ({
        input: a.querySelector('input[type="password"]').id,
        label: a.querySelector('label').htmlFor,
      }));
      expect(pair.label).toBe(pair.input);
    }

    // A wrong password on the second post reports only there.
    await bravoInput.fill('nope');
    await bravoInput.press('Enter');
    await expect(bravo.locator('[role="alert"]')).toHaveText(WRONG_PASS_MESSAGE);
    await expect(alpha.locator('[role="alert"]')).toHaveText('');

    // Unlock the SECOND post first: the first one must stay locked.
    await bravoInput.fill(BRAVO.password);
    await bravo.locator('.hbe-button').click();
    await expect(bravo).toContainText(BRAVO.secret);
    await expect(alpha).not.toContainText(ALPHA.secret);
    await expect(alphaInput).toBeVisible();

    await alphaInput.fill(ALPHA.password);
    await alphaInput.press('Enter');
    await expect(alpha).toContainText(ALPHA.secret);

    // One event per reveal, each carrying its own decrypted element.
    await expect.poll(() => events(page)).toEqual([
      { mode: 'manual', slug: BRAVO.slug, connected: true },
      { mode: 'manual', slug: ALPHA.slug, connected: true },
    ]);
    await expect(page.locator('.hbe-decrypted-content#hexo-blog-encrypt')).toHaveCount(2);

    // autoSave is on for both: two independent cache entries.
    const salts = async () => (await records(page)).map(row => row.salt);
    await expect.poll(salts).toHaveLength(2);
    expect(new Set(await salts()).size).toBe(2);
    expect(await savedKeys(page)).toEqual([MULTI, MULTI + '#1']);

    // Reload: both posts auto-decrypt from their own cache entries.
    await page.reload();
    await expect(alpha).toContainText(ALPHA.secret);
    await expect(bravo).toContainText(BRAVO.secret);
    await expect.poll(async () => (await events(page)).map((e) => e.mode + ':' + e.slug).sort())
      .toEqual(['cached:' + ALPHA.slug, 'cached:' + BRAVO.slug]);
    expect(errors).toEqual([]);
  });

  test('a third execution of the bundle does not attach duplicate handlers', async ({ page }) => {
    await recordDecryptEvents(page);
    await page.goto(MULTI);
    await expect(post(page, ALPHA.slug).locator('input[type="password"]')).toBeVisible();

    // Execute the bundle once more, as a PJAX theme re-running data-pjax scripts would.
    await page.evaluate(() => new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = document.querySelector('script[data-pjax][src*="/lib/hbe."]').src;
      s.onload = resolve;
      document.body.appendChild(s);
    }));

    const input = post(page, ALPHA.slug).locator('input[type="password"]');
    await input.fill(ALPHA.password);
    await input.press('Enter');
    await expect(post(page, ALPHA.slug)).toContainText(ALPHA.secret);
    await expect.poll(() => events(page)).toEqual([
      { mode: 'manual', slug: ALPHA.slug, connected: true },
    ]);
  });
});

// Simulate a PJAX theme: fetch the next page, swap <body> content without a
// reload, optionally re-execute `data-pjax` scripts (as Butterfly/NexT do),
// then fire the library's completion event(s) on `document`.
async function pjaxNavigate(page, url, { runScripts = false, events: names = ['pjax:complete'] } = {}) {
  await page.evaluate(async ({ url, runScripts, names }) => {
    const html = await (await fetch(url)).text();
    const next = new DOMParser().parseFromString(html, 'text/html');
    document.body.innerHTML = next.body.innerHTML;
    history.pushState(null, '', url);
    if (runScripts) {
      for (const old of document.body.querySelectorAll('script[data-pjax]')) {
        await new Promise((resolve) => {
          const s = document.createElement('script');
          s.src = old.src;
          s.onload = s.onerror = resolve;
          old.replaceWith(s);
        });
      }
    }
    for (const name of names) document.dispatchEvent(new Event(name));
  }, { url, runScripts, names });
}

test.describe('PJAX / SPA navigation (#253)', () => {
  test('plain -> encrypted -> encrypted without reload: one init, one event per reveal', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await recordDecryptEvents(page);
    await page.goto('/plain-page/');
    await expect(page.locator('body')).toContainText('PLAIN-PAGE-NO-ENCRYPTION');
    expect(await page.evaluate(() => typeof window.hexoBlogEncrypt)).toBe('undefined');

    // 1) First encrypted page: the theme re-runs the bundle AND fires both events.
    await pjaxNavigate(page, '/encrypted-default/', {
      runScripts: true, events: ['pjax:send', 'pjax:complete', 'pjax:success'],
    });
    expect(await page.evaluate(() => typeof window.hexoBlogEncrypt.init)).toBe('function');
    await page.locator('#hbePass').fill('hello');
    await page.locator('#hbePass').press('Enter');
    await expect(page.locator('body')).toContainText('THE SECRET IS BUTTERFLY');
    await expect.poll(() => events(page)).toEqual([{ mode: 'manual', slug: null, connected: true }]);

    // 2) Second encrypted page (two posts): bundle re-run again + events.
    await pjaxNavigate(page, MULTI, { runScripts: true, events: ['pjax:complete', 'pjax:success'] });
    const input = post(page, BRAVO.slug).locator('input[type="password"]');
    await input.fill(BRAVO.password);
    await input.press('Enter');
    await expect(post(page, BRAVO.slug)).toContainText(BRAVO.secret);
    await expect(post(page, ALPHA.slug).locator('input[type="password"]')).toBeVisible();
    await expect.poll(async () => (await events(page)).length).toBe(2);
    expect((await events(page))[1]).toEqual({ mode: 'manual', slug: BRAVO.slug, connected: true });
    expect(errors).toEqual([]);
  });

  for (const name of ['pjax:complete', 'pjax:success', 'swup:contentReplaced', 'turbo:load']) {
    test(`'${name}' alone initializes swapped-in posts (scripts not re-run)`, async ({ page }) => {
      await recordDecryptEvents(page);
      await page.goto('/encrypted-default/');
      await page.locator('#hbePass').fill('hello');
      await page.locator('#hbePass').press('Enter');
      await expect(page.locator('body')).toContainText('THE SECRET IS BUTTERFLY');

      await pjaxNavigate(page, MULTI, { events: [name] });
      const input = post(page, ALPHA.slug).locator('input[type="password"]');
      await input.fill(ALPHA.password);
      await input.press('Enter');
      await expect(post(page, ALPHA.slug)).toContainText(ALPHA.secret);
      await expect.poll(async () => (await events(page)).length).toBe(2);
    });
  }

  test('hexoBlogEncrypt.init(root) is idempotent and scoped to root', async ({ page }) => {
    await recordDecryptEvents(page);
    await page.goto('/encrypted-default/');
    await expect(page.locator('#hbePass')).toBeVisible();
    // Inject another page's post and init only that subtree, repeatedly.
    await page.evaluate(async (url) => {
      const html = await (await fetch(url)).text();
      const box = document.createElement('section');
      box.id = 'injected';
      box.innerHTML = new DOMParser().parseFromString(html, 'text/html')
        .querySelector('article[data-slug="multi-post-alpha"]').outerHTML;
      document.body.appendChild(box);
      window.hexoBlogEncrypt.init(box);
      window.hexoBlogEncrypt.init(box);
      window.hexoBlogEncrypt.init();
    }, MULTI);
    const input = page.locator('#injected input[type="password"]');
    await input.fill(ALPHA.password);
    await input.press('Enter');
    await expect(page.locator('#injected')).toContainText(ALPHA.secret);
    await expect.poll(() => events(page)).toEqual([{ mode: 'manual', slug: ALPHA.slug, connected: true }]);
  });
});

test.describe('retry UX (#255)', () => {
  for (const via of ['keyboard', 'click']) {
    test(`wrong then right password via ${via}: typing replaces the selected attempt`, async ({ page }) => {
      await page.goto('/encrypted-default/');
      const input = page.locator('#hbePass');
      const submit = () => (via === 'keyboard'
        ? input.press('Enter')
        : page.locator('#hexo-blog-encrypt .hbe-button').click());

      await input.fill('wrongpw');
      await submit();
      await expect(page.locator('#hexo-blog-encrypt [role="alert"]')).toHaveText(WRONG_PASS_MESSAGE);
      await expect(input).toBeFocused();

      // No re-click needed: typing overwrites the selected wrong value.
      await page.keyboard.type('hello');
      await expect(input).toHaveValue('hello');
      await submit();
      await expect(page.locator('body')).toContainText('THE SECRET IS BUTTERFLY');
    });
  }
});

test.describe('missing Web Crypto (#254)', () => {
  const NO_CRYPTO = /HTTPS/;

  test('crypto.subtle undefined: actionable message instead of "wrong password"', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window.crypto, 'subtle', { value: undefined, configurable: true });
    });
    await page.goto('/encrypted-default/');
    const alert = page.locator('#hexo-blog-encrypt [role="alert"]');
    // Shown up front, before the reader types anything.
    await expect(alert).toContainText(NO_CRYPTO);

    await page.locator('#hbePass').fill('hello');
    await page.locator('#hbePass').press('Enter');
    await expect(alert).toContainText(NO_CRYPTO);
    await expect(alert).not.toHaveText(WRONG_PASS_MESSAGE);
    await expect(page.locator('body')).not.toContainText('THE SECRET IS BUTTERFLY');
  });

  test('insecure context: message shown and no key derivation attempted', async ({ page }) => {
    await page.addInitScript(() => {
      window.__subtleCalls = 0;
      for (const name of ['importKey', 'deriveKey', 'decrypt']) {
        const original = SubtleCrypto.prototype[name];
        SubtleCrypto.prototype[name] = function (...args) {
          window.__subtleCalls += 1;
          return original.apply(this, args);
        };
      }
      Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true });
    });
    await page.goto('/autosave-default/');
    const alert = page.locator('#hexo-blog-encrypt [role="alert"]');
    await expect(alert).toContainText(NO_CRYPTO);
    await page.locator('#hbePass').fill('hello');
    await page.locator('#hbePass').press('Enter');
    await expect(alert).toContainText(NO_CRYPTO);
    expect(await page.evaluate(() => window.__subtleCalls)).toBe(0);
    await expect(page.locator('body')).not.toContainText('THE SECRET IS BUTTERFLY');
  });
});

const savedKeys = async page => (await records(page)).map(row => row.id).sort();
const modes = async page => (await events(page)).map(event => event.mode);
const autosave = '/autosave-default/';

async function unlock(page, input, password) {
  await input.fill(password);
  await input.press('Enter');
}

test.describe('saved keys (#248)', () => {
  test('purges legacy raw keys for every post; one manual unlock seeds future cached reloads', async ({ page }) => {
    await recordDecryptEvents(page);
    await page.goto('/plain-page/');
    await page.evaluate(() => {
      const entry = JSON.stringify({ version: 4, dk: 'AAAA', salt: 'aa', nonce: 'bb' });
      localStorage.setItem('hexo-blog-encrypt:#/autosave-default/', 'v3-key');
      localStorage.setItem('hexo-blog-encrypt:#/some-other-post/', 'v3-key');
      localStorage.setItem('hbe.v4./autosave-default/', entry);
      localStorage.setItem('hbe.v4./multi-posts/', entry);
      localStorage.setItem('hexo-blog-encrypt-settings', 'keep');
      localStorage.setItem('other-app:token', 'keep');
    });
    await page.goto(autosave);
    await expect.poll(() => page.evaluate(() => Object.keys(localStorage).sort()))
      .toEqual(['hexo-blog-encrypt-settings', 'other-app:token']);
    await expect(page.locator('#hbePass')).toBeVisible();
    expect(await savedKeys(page)).toEqual([]);
    expect(await modes(page)).toEqual([]);
    await unlock(page, page.locator('#hbePass'), 'hello');
    await expect.poll(() => modes(page)).toEqual(['manual']);
    await expect.poll(() => savedKeys(page)).toEqual([autosave]);
    for (let i = 0; i < 2; i++) {
      await page.reload();
      await expect.poll(() => modes(page)).toEqual(['cached']);
    }
  });

  for (const variants of [false, true]) {
    test(`autoSave opt-out forgets ${variants ? 'all variants but not another post' : 'the saved key'}`, async ({ page }) => {
      await page.goto(autosave);
      await unlock(page, page.locator('#hbePass'), 'hello');
      await expect.poll(() => savedKeys(page)).toEqual([autosave]);
      if (variants) {
        // Seed extra tuples directly: production save deliberately replaces prior variants.
        await page.evaluate(() => new Promise((resolve, reject) => {
          const req = indexedDB.open('hexo-blog-encrypt');
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction('keys', 'readwrite');
            const store = tx.objectStore('keys');
            const rows = store.getAll();
            rows.onsuccess = () => {
              const [row] = rows.result;
              store.put({ ...row, salt: row.salt === '00'.repeat(32) ? 'ff'.repeat(32) : '00'.repeat(32) });
              store.put({ ...row, id: '/another-post/' });
            };
            tx.oncomplete = () => { db.close(); resolve(); };
            tx.onabort = () => { db.close(); reject(tx.error); };
          };
        }));
        expect(await savedKeys(page)).toEqual(['/another-post/', autosave, autosave]);
      }
      const survivors = variants ? ['/another-post/'] : [];
      await page.route('**/autosave-default/', async route => {
        const response = await route.fetch();
        const body = (await response.text()).replace('data-auto-save="true"', 'data-auto-save="false"');
        await route.fulfill({ response, body });
      });
      await page.reload();
      await expect(page.locator('#hbePass')).toBeVisible();
      await expect(page.locator('body')).not.toContainText('THE SECRET IS BUTTERFLY');
      await expect.poll(() => savedKeys(page)).toEqual(survivors);
      await page.unroute('**/autosave-default/');
      await page.reload();
      await expect(page.locator('#hbePass')).toBeVisible();
      expect(await savedKeys(page)).toEqual(survivors);
    });
  }

  test('"Forget saved key" appears after a cached decrypt and clears the entry', async ({ page }) => {
    const ring = async (node) => {
      await expect(node).toBeFocused();
      expect(await node.evaluate((e) => e.matches(':focus-visible'))).toBe(true);
      await expect(node).toHaveCSS('outline-color', 'rgb(40, 88, 138)');
      await expect(node).toHaveCSS('outline-style', 'solid');
      await expect(node).toHaveCSS('outline-width', '3px');
      await expect(node).toHaveCSS('outline-offset', '3px');
      expect(
        await node.evaluate((e) => {
          const r = e.getBoundingClientRect();
          const fits = (l, t, b, h) => r.left - 6 >= l && r.top - 6 >= t && r.right + 6 <= b && r.bottom + 6 <= h;
          for (let p = e.parentElement; p; p = p.parentElement) {
            if (/hidden|clip|auto|scroll/.test(getComputedStyle(p).overflow)) {
              const v = p.getBoundingClientRect();
              if (!fits(v.left, v.top, v.right, v.bottom)) return false;
            }
          }
          return fits(0, 0, innerWidth, innerHeight);
        }),
      ).toBe(true);
    };
    await page.emulateMedia({ colorScheme: 'light' });
    await page.setViewportSize({ width: 375, height: 900 });
    await page.addInitScript(() => {
      const resize = () => { document.documentElement.style.fontSize = '200%'; };
      if (document.documentElement) resize();
      else document.addEventListener('DOMContentLoaded', resize, { once: true });
    });
    await page.goto('/autosave-default/');
    await page.keyboard.press('Tab');
    const input = page.locator('#hbePass');
    await input.focus();
    await ring(input);
    await page.keyboard.press('Tab');
    const submit = page.locator('.hbe-button');
    await submit.focus();
    await ring(submit);
    await unlock(page, input, 'hello');
    await expect(page.locator('body')).toContainText('THE SECRET IS BUTTERFLY');
    const forget = page.getByRole('button', { name: 'Forget saved key' });
    // Not offered after typing the password.
    await expect(forget).toHaveCount(0);
    await expect.poll(() => savedKeys(page)).toEqual([autosave]);

    await page.reload();
    await expect(page.locator('body')).toContainText('THE SECRET IS BUTTERFLY');
    await expect(forget).toBeVisible();
    await expect(page.locator('.hbe-forget + .hbe-decrypted-content')).toContainText('THE SECRET IS BUTTERFLY');
    await page.keyboard.press('Tab');
    await forget.focus();
    await ring(forget);
    await expect(forget).toHaveCSS('min-block-size', '88px');
    await expect(page.locator('.hbe-forget')).toHaveCSS('padding-inline-start', '16px');
    await page.keyboard.press('Enter');

    await expect(forget).toHaveCount(0);
    const status = page.locator('.hbe-forget [role="status"]');
    await expect(status).toHaveText('Saved key forgotten.');
    await expect(status).toBeFocused();
    await ring(status);
    await expect(page.locator('.hbe-decrypted-content')).toBeInViewport();
    await expect(page.locator('.hbe-decrypted-content')).toContainText('THE SECRET IS BUTTERFLY');
    expect(await savedKeys(page)).toEqual([]);

    await page.reload();
    await expect(page.locator('#hbePass')).toBeVisible();
    await expect(page.locator('body')).not.toContainText('THE SECRET IS BUTTERFLY');
  });

  test('forgetting one post on a multi-post page keeps the other post\'s key', async ({ page }) => {
    await page.goto(MULTI);
    await unlock(page, post(page, ALPHA.slug).locator('input[type="password"]'), ALPHA.password);
    await unlock(page, post(page, BRAVO.slug).locator('input[type="password"]'), BRAVO.password);
    await expect(post(page, BRAVO.slug)).toContainText(BRAVO.secret);
    await expect.poll(async () => (await savedKeys(page)).length).toBe(2);

    await page.reload();
    await expect(post(page, ALPHA.slug)).toContainText(ALPHA.secret);
    await expect(post(page, BRAVO.slug)).toContainText(BRAVO.secret);
    await post(page, ALPHA.slug).getByRole('button', { name: 'Forget saved key' }).click();
    await expect.poll(() => savedKeys(page)).toEqual([MULTI + '#1']);

    await page.reload();
    await expect(post(page, ALPHA.slug).locator('input[type="password"]')).toBeVisible();
    await expect(post(page, BRAVO.slug)).toContainText(BRAVO.secret);
  });
});

function vectorWire(vector) {
  return {
    format: '5', autoSave: true, salt: vector.salt, nonce: vector.nonce, ciphertext: vector.envelope,
    iterations: vector.header.slice(10, 12) === '03' ? '32768' : '100000',
  };
}

function auditKeys(page) {
  return page.addInitScript(() => {
    window.keyAudit = [];
    for (const name of ['importKey', 'deriveKey']) {
      const native = SubtleCrypto.prototype[name];
      SubtleCrypto.prototype[name] = async function (...args) {
        const key = await native.apply(this, args);
        window.keyAudit.push([key.algorithm.name, args[3], key.extractable]);
        return key;
      };
    }
  });
}

async function auditUnlocks(page, wire, password, secret) {
  await routeWire(page, autosave, wire);
  await page.goto(autosave);
  await unlock(page, page.locator('#hbePass'), password);
  const names = new Set();
  for (const mode of ['manual', 'cached']) {
    if (mode === 'cached') {
      await expect.poll(() => savedKeys(page)).toEqual([autosave]);
      await page.reload();
    }
    await expect.poll(() => modes(page), { timeout: wire.format === '4' ? 90000 : 15000 }).toEqual([mode]);
    await expect(page.locator('.hbe-decrypted-content')).toContainText(secret);
    const audit = await page.evaluate(() => window.keyAudit);
    if (mode === 'manual' || wire.format === '5') expect(audit.length).toBeGreaterThan(0);
    for (const [name, requested, actual] of audit) {
      expect([requested, actual], `${mode} ${name} extractability`).toEqual([false, false]);
      names.add(name);
    }
  }
  await page.unroute('**' + autosave);
  return [...names].sort();
}

test('v5 SHA256, SHA512 and scrypt pages use only non-extractable keys', async ({ page }) => {
  await recordDecryptEvents(page);
  await auditKeys(page);
  const names = new Set();
  for (const vector of vectors) {
    const algorithms = await auditUnlocks(page, vectorWire(vector),
      Buffer.from(vector.password, 'hex').toString(), Buffer.from(vector.plain, 'hex').toString());
    for (const algorithm of algorithms) names.add(algorithm);
  }
  expect([...names].sort()).toEqual(['AES-GCM', 'HKDF', 'HMAC', 'PBKDF2']);
});

test('frozen v4 page uses only non-extractable keys on manual and cached reveal', async ({ page }) => {
  test.setTimeout(120000);
  await recordDecryptEvents(page);
  await auditKeys(page);
  expect(await auditUnlocks(page, { ...frozen, format: '4', autoSave: true }, frozen.password, 'v4 frozen'))
    .toEqual(['AES-GCM', 'PBKDF2']);
});

test('a changed KDF binding is evicted before any cached HKDF or decrypt', async ({ page }) => {
  await page.addInitScript(() => {
    window.cachedCrypto = 0;
    for (const method of ['deriveBits', 'deriveKey', 'decrypt']) {
      const native = SubtleCrypto.prototype[method];
      SubtleCrypto.prototype[method] = function (...args) {
        if (method === 'decrypt' || args[0].name === 'HKDF') window.cachedCrypto++;
        return native.apply(this, args);
      };
    }
  });
  await recordDecryptEvents(page);
  await routeWire(page, autosave, vectorWire(vectors[0]));
  await page.goto(autosave);
  await unlock(page, page.locator('#hbePass'), Buffer.from(vectors[0].password, 'hex').toString());
  await expect.poll(() => savedKeys(page)).toEqual([autosave]);
  await page.reload();
  await expect.poll(() => modes(page)).toEqual(['cached']);
  expect(await page.evaluate(() => window.cachedCrypto)).toBeGreaterThan(0);

  await page.unroute('**' + autosave);
  await routeWire(page, autosave, vectorWire(vectors[1])); // Same salt and cost, different PRF.
  await page.reload();
  await expect.poll(() => savedKeys(page)).toEqual([]);
  expect(await page.evaluate(() => window.cachedCrypto)).toBe(0);
  expect(await modes(page)).toEqual([]);
  await expect(page.locator('#hbePass')).toBeVisible();
});

test('a real blocked IndexedDB upgrade does not prevent manual unlock', async ({ page, context }) => {
  const holder = await context.newPage();
  try {
    await holder.goto(autosave);
    await holder.evaluate(() => new Promise((resolve, reject) => {
      const req = indexedDB.open('hexo-blog-encrypt', 1);
      req.onsuccess = () => { window.heldDb = req.result; resolve(); }; // Don't close on versionchange.
      req.onerror = () => reject(req.error);
    }));
    await page.addInitScript(() => {
      window.sawBlocked = false;
      const native = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, version) {
        const req = native.call(this, name, name === 'hexo-blog-encrypt' ? 2 : version);
        req.addEventListener('blocked', () => { window.sawBlocked = true; });
        return req;
      };
    });
    await recordDecryptEvents(page);
    await page.goto(autosave);
    await expect.poll(() => page.evaluate(() => window.sawBlocked)).toBe(true);
    await unlock(page, page.locator('#hbePass'), 'hello');
    await expect.poll(() => modes(page)).toEqual(['manual']);
    await expect(page.locator('.hbe-decrypted-content')).toContainText('THE SECRET IS BUTTERFLY');
  } finally { await holder.close(); }
});

test('working IDB loads but an uncloneable save still allows manual reveal without persistence', async ({ page }) => {
  await recordDecryptEvents(page);
  await page.goto(autosave);
  await unlock(page, page.locator('#hbePass'), 'hello');
  await expect.poll(() => savedKeys(page)).toEqual([autosave]);
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (row) {
      try { return put.call(this, { ...row, uncloneable: () => {} }); }
      catch (error) { window.saveError = error.name; throw error; }
    };
  });
  await page.reload();
  await expect.poll(() => modes(page)).toEqual(['cached']);
  await page.getByRole('button', { name: 'Forget saved key' }).click();
  await expect.poll(() => savedKeys(page)).toEqual([]);
  await page.reload();
  await unlock(page, page.locator('#hbePass'), 'hello');
  await expect.poll(() => modes(page)).toEqual(['manual']);
  await expect.poll(() => page.evaluate(() => window.saveError)).toBe('DataCloneError');
  expect(await savedKeys(page)).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  await page.reload();
  await expect(page.locator('#hbePass')).toBeVisible();
  expect(await modes(page)).toEqual([]);
});

// Serve `path` with <html lang="...">, optionally mutating the body further.
async function serveWithLang(page, path, lang, mutate = (b) => b) {
  await page.route(`**${path}`, async (route) => {
    const response = await route.fetch();
    const body = mutate((await response.text()).replace(/<html[^>]*>/, `<html lang="${lang}">`));
    await route.fulfill({ response, body });
  });
}

test.describe('localized browser messages (#259)', () => {
  test('zh-CN: incompatible-version message', async ({ page }) => {
    await serveWithLang(page, '/encrypted-default/', 'zh-CN',
      (b) => b.replace('data-hbe-format="5"', 'data-hbe-format="3"'));
    await page.goto('/encrypted-default/');
    await expect(page.locator('#hexo-blog-encrypt [role="alert"]')).toContainText('插件版本不兼容');
  });

  test('zh-TW falls back to the Chinese Web Crypto message', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window.crypto, 'subtle', { value: undefined, configurable: true });
    });
    await serveWithLang(page, '/encrypted-default/', 'zh-TW');
    await page.goto('/encrypted-default/');
    await expect(page.locator('#hexo-blog-encrypt [role="alert"]')).toContainText('HTTPS');
    await expect(page.locator('#hexo-blog-encrypt [role="alert"]')).toContainText('Web Crypto 不可用');
  });

  test('zh: forget-key control and confirmation', async ({ page }) => {
    await serveWithLang(page, '/autosave-default/', 'zh');
    await page.goto('/autosave-default/');
    await page.locator('#hbePass').fill('hello');
    await page.locator('#hbePass').press('Enter');
    await expect(page.locator('body')).toContainText('THE SECRET IS BUTTERFLY');
    await expect.poll(() => savedKeys(page)).toEqual([autosave]);
    await page.reload();
    const forget = page.getByRole('button', { name: '忘记已保存的密钥' });
    await expect(forget).toBeVisible();
    await forget.click();
    await expect(page.locator('.hbe-forget [role="status"]')).toHaveText('已忘记保存的密钥.');
  });

  test('unsupported language falls back to English', async ({ page }) => {
    await serveWithLang(page, '/encrypted-default/', 'fr',
      (b) => b.replace('data-hbe-format="5"', 'data-hbe-format="3"'));
    await page.goto('/encrypted-default/');
    await expect(page.locator('#hexo-blog-encrypt [role="alert"]')).toContainText('incompatible plugin version');
  });
});

for (const kind of ['omitted', 'null', 'empty', 'literal', 'abort']) {
  test(`forget ID: ${kind}`, async ({ page }) => {
    const id = autosave + '?lang=en';
    await page.goto(id + '#ignored');
    await unlock(page, page.locator('#hbePass'), 'hello');
    await expect.poll(() => savedKeys(page)).toEqual([id]);

    const result = await page.evaluate(async ({ id, kind }) => {
      const forget = window.hexoBlogEncrypt.forget;
      if (kind === 'abort') {
        const del = IDBObjectStore.prototype.delete;
        IDBObjectStore.prototype.delete = function (key) {
          const req = del.call(this, key);
          req.addEventListener('success', () => this.transaction.abort());
          return req;
        };
      }
      const target = kind === 'null' ? null : kind === 'literal' ? id : '';
      const promise = kind === 'omitted' ? forget() : forget(target);
      return [promise instanceof Promise, await promise];
    }, { id, kind });
    expect(result).toEqual([true, kind !== 'abort']);
    expect(await savedKeys(page)).toEqual(kind === 'abort' ? [id] : []);
  });
}

for (const kind of ['descendant', 'article', 'text', 'formClobber', 'string', 'detached', 'invalid',
  'shadow', 'shadowPlain', 'foreign', 'domParser', 'outside', 'document']) {
  test(`forget target: ${kind}`, async ({ page }) => {
    await recordDecryptEvents(page);
    await page.goto(MULTI);
    const alpha = post(page, ALPHA.slug);
    const bravo = post(page, BRAVO.slug);
    await bravo.locator('[data-hbe-format]').evaluate(el => { window.lockedBravo = el; });
    for (const [article, p] of [[alpha, ALPHA], [bravo, BRAVO]]) {
      await unlock(page, article.locator('input[type="password"]'), p.password);
      await expect(article).toContainText(p.secret);
    }
    const both = [MULTI, MULTI + '#1'];
    await expect.poll(() => savedKeys(page)).toEqual(both);

    const result = await page.evaluate(kind => {
      const article = document.querySelector('article[data-slug="multi-post-bravo"]');
      const forget = window.hexoBlogEncrypt.forget;
      switch (kind) {
        case 'article': return forget(article);
        case 'descendant': return forget(article.querySelector('.hbe-decrypted-content p'));
        case 'text': {
          const text = document.createTextNode('probe');
          article.querySelector('.hbe-decrypted-content').append(text);
          return forget(text);
        }
        case 'formClobber': {
          const form = document.createElement('form');
          form.innerHTML = '<input name="closest"><input name="querySelector"><input name="nodeType"><input name="parentElement">';
          article.querySelector('.hbe-decrypted-content').append(form);
          return forget(form);
        }
        case 'string': return forget('/multi-posts/#1');
        case 'invalid': return forget({ nodeType: 1, isConnected: true, closest: () => article.querySelector('#hexo-blog-encrypt') });
        case 'detached':
          if (window.lockedBravo.isConnected) throw Error('expected detached Bravo');
          return forget(window.lockedBravo);
        case 'shadow':
        case 'shadowPlain': {
          const host = article.querySelector('.hbe-decrypted-content').appendChild(document.createElement('div'));
          const el = document.createElement('button');
          if (kind === 'shadow') el.className = 'hbe-container';
          host.attachShadow({ mode: 'open' }).append(el);
          return forget(el);
        }
        case 'document':
          document.querySelectorAll('#hexo-blog-encrypt').forEach(el => el.remove());
          return forget(document);
        case 'foreign': {
          const frame = document.body.appendChild(document.createElement('iframe'));
          return forget(frame.contentDocument.body);
        }
        case 'domParser': return forget(new DOMParser().parseFromString('<p>x</p>', 'text/html').body);
        case 'outside': return forget(document.head);
      }
    }, kind);
    const rejected = ['detached', 'invalid', 'shadow', 'shadowPlain', 'foreign', 'domParser'].includes(kind);
    const base = ['outside', 'document'].includes(kind);
    expect(result).toBe(!rejected);
    expect(await savedKeys(page)).toEqual(rejected ? both : base ? [both[1]] : [MULTI]);

    await page.reload();
    for (const [article, p, cached] of [[alpha, ALPHA, !base], [bravo, BRAVO, rejected || base]]) {
      if (cached) {
        await expect(article).toContainText(p.secret);
        await expect.poll(() => events(page)).toContainEqual({ mode: 'cached', slug: p.slug, connected: true });
      } else {
        await expect(article.locator('input[type="password"]')).toBeVisible();
      }
    }
  });
}
