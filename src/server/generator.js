'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');

const HASH_BYTES = 5;

function hex10(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, HASH_BYTES * 2);
}

// esbuild ends the bundle with `//# sourceMappingURL=hbe.bundle.js.map`, a
// file that is never served (#262). Point it at the emitted hashed map, or
// strip it when no map route is emitted, so browsers never request a 404.
const SOURCEMAP_COMMENT_RE = /\n?\/\/# sourceMappingURL=\S+\s*$/;

function linkSourcemap(bytes, mapName) {
  const text = bytes.toString('utf8');
  if (!SOURCEMAP_COMMENT_RE.test(text)) return bytes;
  const replacement = mapName ? `\n//# sourceMappingURL=${mapName}\n` : '\n';
  return Buffer.from(text.replace(SOURCEMAP_COMMENT_RE, replacement), 'utf8');
}

const integrity = bytes => 'sha384-' + crypto.createHash('sha384').update(bytes).digest('base64');

function reader(file) {
  let cache;
  return () => {
    const { mtimeMs, size } = fs.statSync(file);
    if (!cache || cache.mtimeMs !== mtimeMs || cache.size !== size) {
      const bytes = fs.readFileSync(file);
      cache = { mtimeMs, size, bytes, hash: hex10(bytes) };
    }
    return cache;
  };
}

// Generated routes are ordered CSS, JS, then optional map; data() owns its generation's snapshot.
function createGenerator(opts) {
  if (!opts || typeof opts.bundlePath !== 'string' || !opts.bundlePath) {
    throw new Error('createGenerator: bundlePath is required');
  }
  if (typeof opts.cssPath !== 'string' || !opts.cssPath) {
    throw new Error('createGenerator: cssPath is required');
  }

  const bundlePath = opts.bundlePath;
  const cssPath = opts.cssPath;
  const sourcemapPath = typeof opts.sourcemapPath === 'string' && opts.sourcemapPath
    ? opts.sourcemapPath
    : null;

  const bundle = reader(bundlePath), css = reader(cssPath);
  return function generate() {
    const { bytes: rawBundleBytes, hash } = bundle();
    const { bytes: cssBytes, hash: cssHash } = css();
    const hasMap = Boolean(sourcemapPath && fs.existsSync(sourcemapPath));
    const digit = (parseInt(hash[9], 16) & ~1) | (hasMap ? 1 : 0);
    const name = `hbe.${hash.slice(0, 9)}${digit.toString(16)}.js`;
    const jsBytes = linkSourcemap(rawBundleBytes, hasMap ? name + '.map' : null);
    const routes = [
      { path: `css/hbe.${cssHash}.css`, integrity: integrity(cssBytes), data: () => Readable.from([cssBytes]) },
      { path: 'lib/' + name, integrity: integrity(jsBytes), data: () => jsBytes },
    ];
    if (hasMap) {
      const bytes = fs.readFileSync(sourcemapPath);
      routes.push({ path: 'lib/' + name + '.map', integrity: integrity(bytes), data: () => bytes });
    }
    return routes;
  };
}

module.exports = { createGenerator };
