'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { subtle } = require('node:crypto').webcrypto;
const { clear, load, save, purgeLegacy } = require('../../src/browser/storage');

const binding = { id: '/p', version: '5', salt: 'ab'.repeat(32), kdfKey: 'test-kdf' };
const makeKey = () => subtle.importKey('raw', new Uint8Array(32), 'HKDF', false, ['deriveKey']);

function stubGlobal(t, name, descriptor) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, ...descriptor });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original);
    else delete globalThis[name];
  });
}

function makeLocalStorage() {
  const store = new Map();
  return {
    _store: store,
    get length() { return store.size; },
    key: i => Array.from(store.keys())[i],
    getItem: (key) => store.has(key) ? store.get(key) : null,
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
  };
}

// Drive the open request and transaction events independently, as in IndexedDB.
function stubConnection(t, transaction) {
  const db = { closed: false, close() { this.closed = true; }, transaction };
  const request = { result: db };
  stubGlobal(t, 'indexedDB', { value: { open: () => request } });
  stubGlobal(t, 'IDBKeyRange', { value: { bound: (lower, upper) => [lower, upper] } });
  return { db, request };
}

test('without IndexedDB, clear/load/save return misses and leave localStorage unchanged', async (t) => {
  stubGlobal(t, 'indexedDB', { value: undefined });
  stubGlobal(t, 'localStorage', { value: makeLocalStorage() });
  localStorage.setItem('hbe.v4./p', 'untouched');
  assert.equal(await clear(binding.id), false);
  assert.equal(await load(binding), null);
  assert.equal(await save(binding, await makeKey()), false);
  assert.deepEqual([...localStorage._store], [['hbe.v4./p', 'untouched']]);
});

test('clear returns false when indexedDB.open throws SecurityError', async (t) => {
  stubGlobal(t, 'indexedDB', { value: { open() { throw new DOMException('disabled', 'SecurityError'); } } });
  assert.equal(await clear(binding.id), false);
});

test('blocked clear returns false and closes a late connection without starting work', async (t) => {
  let transactions = 0;
  const { db, request } = stubConnection(t, () => { transactions++; });
  const result = clear(binding.id);
  request.onblocked();
  assert.equal(await result, false);
  request.onsuccess();
  assert.equal(db.closed, true);
  assert.equal(transactions, 0);
});

test('clear closes the connection even if store access fails and abort throws InvalidStateError', async (t) => {
  let aborted = false;
  const { db, request } = stubConnection(t, () => ({
    objectStore() { throw new Error('store unavailable'); },
    abort() { aborted = true; throw new DOMException('inactive', 'InvalidStateError'); },
  }));
  const result = clear(binding.id);
  request.onsuccess();
  assert.equal(await result, false);
  assert.equal(aborted, true);
  assert.equal(db.closed, true);
});

test('save rejects extractable, malformed and wrong-algorithm keys without opening IndexedDB', async (t) => {
  let opens = 0;
  stubGlobal(t, 'indexedDB', { value: { open() { opens++; throw new Error('unexpected open'); } } });
  const v4 = { ...binding, version: '4' };
  const extractable = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['decrypt']);
  assert.equal(await save(v4, extractable), false);
  assert.equal(await save(binding, { extractable: false }), false);
  assert.equal(await save(v4, await makeKey()), false);
  assert.equal(opens, 0);
});

test('save replaces the post range with only the binding and key, and reports transaction abort', async (t) => {
  const writes = [];
  const tx = { objectStore: () => ({
    delete: range => writes.push(['delete', range]),
    put: record => writes.push(['put', record]),
  }) };
  const { db, request } = stubConnection(t, () => tx);
  const key = await makeKey();
  const result = save({ ...binding, nonce: 'not persisted' }, key);
  request.onsuccess();
  assert.deepEqual(writes, [['delete', [[binding.id], [binding.id, []]]], ['put', { ...binding, key }]]);
  tx.onabort();
  assert.equal(await result, false);
  assert.equal(db.closed, true);
});

for (const event of ['complete', 'abort']) {
  test(`load resolves a valid v4 key lookup at transaction ${event}`, async (t) => {
    const v4 = { ...binding, version: '4' };
    const key = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const lookup = { result: { key } };
    const tx = { objectStore: () => ({ get: () => lookup }) };
    const { db, request } = stubConnection(t, () => tx);
    const result = load(v4);
    request.onsuccess();
    lookup.onsuccess();
    tx[`on${event}`]();
    assert.equal(await result, event === 'complete' ? key : null);
    assert.equal(db.closed, true);
  });
}

test('load looks up the compound binding and evicts the post range for a malformed stored key', async (t) => {
  const lookup = { result: { key: { extractable: false } } };
  let found, removed;
  const tx = { objectStore: () => ({
    get(key) { found = key; return lookup; },
    delete(range) { removed = range; },
  }) };
  const { db, request } = stubConnection(t, () => tx);
  const result = load(binding);
  request.onsuccess();
  lookup.onsuccess();
  tx.oncomplete();
  assert.equal(await result, null);
  assert.deepEqual(found, [binding.id, binding.version, binding.salt, binding.kdfKey]);
  assert.deepEqual(removed, [[binding.id], [binding.id, []]]);
  assert.equal(db.closed, true);
});

test('purgeLegacy removes both raw-key namespaces without reading values or deleting near-misses', (t) => {
  const storage = makeLocalStorage();
  let reads = 0;
  storage.getItem = () => { reads++; };
  for (const key of ['hexo-blog-encrypt:#/p', 'hbe.v4./other', 'hexo-blog-encrypt:settings', 'hbe.v40./p', 'app']) {
    storage.setItem(key, 'x');
  }
  stubGlobal(t, 'localStorage', { value: storage });
  purgeLegacy();
  purgeLegacy();
  assert.deepEqual([...storage._store.keys()], ['hexo-blog-encrypt:settings', 'hbe.v40./p', 'app']);
  assert.equal(reads, 0);
});

test('purgeLegacy removes all legacy keys when deletion reorders the remaining keys', (t) => {
  let keys = ['hbe.v4./a', 'hexo-blog-encrypt:#/a', 'app', 'hbe.v4./b', 'hexo-blog-encrypt:#/b', 'settings'];
  let reads = 0;
  stubGlobal(t, 'localStorage', { value: {
    get length() { return keys.length; },
    key: i => keys[i],
    getItem() { reads++; },
    removeItem(key) { keys = keys.filter(k => k !== key).reverse(); },
  } });

  purgeLegacy();

  assert.deepEqual(keys.sort(), ['app', 'settings']);
  assert.equal(reads, 0);
});

test('purgeLegacy tolerates a throwing localStorage getter', (t) => {
  stubGlobal(t, 'localStorage', { get() { throw new DOMException('disabled', 'SecurityError'); } });
  assert.doesNotThrow(purgeLegacy);
});
