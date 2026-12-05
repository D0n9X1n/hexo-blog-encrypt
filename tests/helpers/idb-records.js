'use strict';

// Inspect committed rows without exporting keys or creating a database before the plugin.
function records(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('hexo-blog-encrypt');
    let absent = false;
    request.onupgradeneeded = () => { absent = true; request.transaction.abort(); };
    request.onerror = () => absent ? resolve([]) : reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('keys');
      const rows = tx.objectStore('keys').getAll();
      tx.oncomplete = () => {
        db.close();
        resolve(rows.result.map(({ id, salt, version, kdfKey, key }) => ({
          id, salt, version, kdfKey, algorithm: key.algorithm.name, extractable: key.extractable,
        })));
      };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }));
}

module.exports = { records };
