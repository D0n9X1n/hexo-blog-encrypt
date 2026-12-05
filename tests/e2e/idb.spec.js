'use strict';

const { test, expect } = require('./fixtures');
const { installProbe } = require('../helpers/browser-probe');

const v5 = { id: '/post', version: '5', salt: 'ab'.repeat(32), kdfKey: '01000186a000000000' };
const v4 = { ...v5, version: '4', kdfKey: 'pbkdf2-sha256:100000' };
const other = { ...v5, id: '/other' };

test.beforeEach(async ({ page }) => {
  await installProbe(page, require.resolve('../../src/browser/storage'));
  await page.evaluate(() => {
    window.makeTestKey = (version, extractable = false) => crypto.subtle.importKey(
      'raw', crypto.getRandomValues(new Uint8Array(32)), version === '4' ? 'AES-GCM' : 'HKDF',
      extractable, version === '4' ? ['encrypt', 'decrypt'] : ['deriveBits', 'deriveKey'],
    );
  });
});

// Bypass the storage API so a miss cannot masquerade as eviction, and save's
// single-variant policy doesn't hide bugs in clear's compound-key range.
async function records(page, seeds = []) {
  return page.evaluate(async seeds => {
    const rows = await Promise.all(seeds.map(async ({ binding, kind }) => ({
      ...binding, key: kind === 'malformed' ? { extractable: false } : await window.makeTestKey(binding.version, kind === 'extractable'),
    })));
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('hexo-blog-encrypt', 1);
      open.onerror = () => reject(open.error);
      open.onupgradeneeded = () => open.result.createObjectStore('keys', { keyPath: ['id', 'version', 'salt', 'kdfKey'] });
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('keys', rows.length ? 'readwrite' : 'readonly');
        const store = tx.objectStore('keys');
        for (const row of rows) store.put(row);
        const all = store.getAll();
        tx.onabort = () => { db.close(); reject(tx.error); };
        tx.oncomplete = () => {
          db.close();
          resolve(all.result.map(row => ({
            id: row.id, version: row.version, salt: row.salt, kdfKey: row.kdfKey, fields: Object.keys(row).sort(),
          })));
        };
      };
    });
  }, seeds);
}

const recordFor = binding => ({ ...binding, fields: ['id', 'kdfKey', 'key', 'salt', 'version'] });

for (const binding of [v5, v4]) {
  const algorithm = binding.version === '4' ? 'AES-GCM' : 'HKDF';
  test(`v${binding.version} round-trips the same non-extractable ${algorithm} key and only its binding`, async ({ page }) => {
    const result = await page.evaluate(async binding => {
      const key = await window.makeTestKey(binding.version);
      const saved = await window.SP1Probe.save({ ...binding, nonce: 'do not persist' }, key);
      const loaded = await window.SP1Probe.load(binding);
      if (!loaded) return { saved, loaded };
      let exportRejected = false;
      try { await crypto.subtle.exportKey('raw', loaded); } catch (_e) { exportRejected = true; }
      // Use both keys, not just their algorithm metadata, to prove identity.
      let expected, actual;
      if (binding.version === '4') {
        const aes = { name: 'AES-GCM', iv: crypto.getRandomValues(new Uint8Array(12)) };
        expected = Uint8Array.of(1, 2, 3);
        actual = await crypto.subtle.decrypt(aes, loaded, await crypto.subtle.encrypt(aes, key, expected));
      } else {
        const hkdf = { name: 'HKDF', hash: 'SHA-256', salt: Uint8Array.of(1), info: Uint8Array.of(2) };
        expected = await crypto.subtle.deriveBits(hkdf, key, 256);
        actual = await crypto.subtle.deriveBits(hkdf, loaded, 256);
      }
      return {
        saved, exportRejected, algorithm: loaded.algorithm.name, extractable: loaded.extractable,
        expected: Array.from(new Uint8Array(expected)), actual: Array.from(new Uint8Array(actual)),
      };
    }, binding);
    expect(result).toMatchObject({ saved: true, exportRejected: true, algorithm, extractable: false });
    expect(result.actual).toEqual(result.expected);
    expect(await records(page)).toEqual([recordFor(binding)]);
  });
}

for (const [field, changed] of [['version', '4'], ['salt', 'cd'.repeat(32)], ['kdfKey', '02000186a000000000']]) {
  test(`a mismatched ${field} evicts only the stale post`, async ({ page }) => {
    expect(await records(page, [{ binding: v5 }, { binding: other }])).toEqual([recordFor(other), recordFor(v5)]);
    expect(await page.evaluate(b => window.SP1Probe.load(b), { ...v5, [field]: changed })).toBeNull();
    expect(await records(page)).toEqual([recordFor(other)]);
  });
}

for (const kind of ['extractable', 'malformed']) {
  test(`load evicts a directly inserted ${kind} v4 key without throwing`, async ({ page }) => {
    expect(await records(page, [{ binding: v4, kind }])).toEqual([recordFor(v4)]);
    expect(await page.evaluate(b => window.SP1Probe.load(b), v4)).toBeNull();
    expect(await records(page)).toEqual([]);
  });
}

test('clear removes both variants for one id and preserves the other post', async ({ page }) => {
  const seeded = await records(page, [v4, v5, other].map(binding => ({ binding })));
  expect(seeded).toEqual([other, v4, v5].map(recordFor));
  expect(await page.evaluate(id => window.SP1Probe.clear(id), v5.id)).toBe(true);
  expect(await records(page)).toEqual([recordFor(other)]);
});

test('clear resolves true only after the transaction commits the delete', async ({ page }) => {
  expect(await records(page, [{ binding: v5 }])).toEqual([recordFor(v5)]);
  const result = await page.evaluate(async id => {
    const original = IDBDatabase.prototype.transaction;
    let completed = false;
    try {
      IDBDatabase.prototype.transaction = function (...args) {
        const tx = original.apply(this, args);
        tx.addEventListener('complete', () => { completed = true; });
        return tx;
      };
      return { cleared: await window.SP1Probe.clear(id), completed };
    } finally { IDBDatabase.prototype.transaction = original; }
  }, v5.id);
  expect(result).toEqual({ cleared: true, completed: true });
  expect(await records(page)).toEqual([]);
});

test('an abort after delete request success returns false and leaves the row intact', async ({ page }) => {
  expect(await records(page, [{ binding: v5 }])).toEqual([recordFor(v5)]);
  const result = await page.evaluate(async id => {
    const original = IDBObjectStore.prototype.delete;
    let abortedAfterSuccess = false;
    try {
      IDBObjectStore.prototype.delete = function (...args) {
        const req = original.apply(this, args);
        req.addEventListener('success', () => { this.transaction.abort(); abortedAfterSuccess = true; });
        return req;
      };
      return { cleared: await window.SP1Probe.clear(id), abortedAfterSuccess };
    } finally { IDBObjectStore.prototype.delete = original; }
  }, v5.id);
  expect(result).toEqual({ cleared: false, abortedAfterSuccess: true });
  expect(await records(page)).toEqual([recordFor(v5)]);
});

// Independent contexts: a second v2 request behind a blocked upgrade would
// queue rather than emit its own blocked event until the holder closes.
for (const operation of ['load', 'save', 'clear']) {
  test(`${operation} resolves a miss while another page blocks a real upgrade`, async ({ page, context }) => {
    const holder = await context.newPage();
    try {
      await holder.goto('/plain-page/');
      await holder.evaluate(() => new Promise((resolve, reject) => {
        const req = indexedDB.open('hexo-blog-encrypt', 1);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => { window.heldDb = req.result; resolve(); }; // Keep v1 open across versionchange.
      }));
      const result = await page.evaluate(async ({ operation, binding }) => {
        const original = IDBFactory.prototype.open;
        let sawBlocked = false;
        try {
          IDBFactory.prototype.open = function (name) {
            const req = original.call(this, name, 2);
            req.addEventListener('blocked', () => { sawBlocked = true; });
            return req;
          };
          const { load, save, clear } = window.SP1Probe;
          const value = operation === 'load' ? await load(binding) : operation === 'clear' ? await clear(binding.id)
            : await save(binding, await window.makeTestKey(binding.version));
          return { value, sawBlocked };
        } finally { IDBFactory.prototype.open = original; }
      }, { operation, binding: v5 });
      expect(result).toEqual({ value: operation === 'load' ? null : false, sawBlocked: true });
    } finally { await holder.close(); }
  });
}

test('a native DataCloneError on put fails save and rolls back the preceding delete', async ({ page }) => {
  expect(await records(page, [{ binding: v4 }])).toEqual([recordFor(v4)]);
  const result = await page.evaluate(async binding => {
    const original = IDBObjectStore.prototype.put;
    let errorName;
    try {
      IDBObjectStore.prototype.put = function (record) {
        try { return original.call(this, { ...record, uncloneable: () => {} }); }
        catch (e) { errorName = e.name; throw e; }
      };
      return { saved: await window.SP1Probe.save(binding, await window.makeTestKey(binding.version)), errorName };
    } finally { IDBObjectStore.prototype.put = original; }
  }, v5);
  expect(result).toEqual({ saved: false, errorName: 'DataCloneError' });
  expect(await records(page)).toEqual([recordFor(v4)]);
});
