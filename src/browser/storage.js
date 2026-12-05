'use strict';

// The compound key binds a non-extractable CryptoKey to one post and KDF.
const fields = ['id', 'version', 'salt', 'kdfKey'];
const span = id => IDBKeyRange.bound([id], [id, []]);
const usable = (binding, key) => key?.extractable === false
  && key.algorithm?.name === (binding.version === '4' ? 'AES-GCM' : 'HKDF');

function transact(miss, work) {
  return new Promise(resolve => {
    let request, abandoned = false;
    try {
      request = indexedDB.open('hexo-blog-encrypt', 1);
    } catch (_e) {
      resolve(miss);
      return;
    }
    request.onerror = request.onblocked = () => { abandoned = true; resolve(miss); };
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('keys')) db.createObjectStore('keys', { keyPath: fields });
    };
    request.onsuccess = () => {
      const db = request.result;
      if (abandoned) { db.close(); return; }
      db.onversionchange = () => db.close();
      const finish = result => { db.close(); resolve(result); };
      let tx, value = miss;
      try {
        // Even load may evict. Publish the result only once the work commits.
        tx = db.transaction('keys', 'readwrite');
        tx.oncomplete = () => finish(value);
        tx.onabort = tx.onerror = () => finish(miss);
        work(tx.objectStore('keys'), result => { value = result; });
      } catch (_e) {
        try { tx?.abort(); } catch (_e2) { /* already inactive */ }
        finish(miss);
      }
    };
  });
}

function clear(id) {
  return transact(false, (store, set) => {
    store.delete(span(id));
    set(true);
  });
}

function save(binding, key) {
  if (!usable(binding, key)) return Promise.resolve(false);
  const { id, version, salt, kdfKey } = binding;
  return transact(false, (store, set) => {
    store.delete(span(id));
    store.put({ id, version, salt, kdfKey, key });
    set(true);
  });
}

function load(binding) {
  return transact(null, (store, set) => {
    const request = store.get(fields.map(field => binding[field]));
    request.onsuccess = () => {
      const key = request.result?.key;
      if (usable(binding, key)) set(key);
      else store.delete(span(binding.id));
    };
  });
}

// Drop legacy raw keys by name only; never read or migrate their values.
function purgeLegacy() {
  try {
    const drop = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('hexo-blog-encrypt:#') || k.startsWith('hbe.v4.'))) drop.push(k);
    }
    for (const k of drop) localStorage.removeItem(k);
  } catch (_e) { /* storage disabled — nothing to clean */ }
}

module.exports = { load, save, clear, purgeLegacy };
