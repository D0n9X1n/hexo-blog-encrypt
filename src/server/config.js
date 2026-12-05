'use strict';

const { checkKdf } = require('./format');

const SCRYPT = 'scrypt';
const SHA256 = 'pbkdf2-sha256';
const SHA512 = 'pbkdf2-sha512';
const presets = Object.freeze({
  [SCRYPT]: Object.freeze({ algorithm: SCRYPT, N: 32768, r: 8, p: 3 }),
  [SHA256]: Object.freeze({ algorithm: SHA256, iterations: 600000 }),
  [SHA512]: Object.freeze({ algorithm: SHA512, iterations: 220000 }),
});

const DEFAULTS = Object.freeze({
  abstract: 'Here\'s something encrypted, password is required to continue reading.',
  message: 'Hey, password is required here.',
  theme: 'default',
  wrong_pass_message: 'Oh, this is an invalid password. Check and try again, please.',
  // wrong_hash_message intentionally omitted from DEFAULTS — it defaults to the
  // resolved wrong_pass_message in resolve() below (single source of truth under
  // unified GCM failure handling).
  silent: false,
  autoSave: false,
  stableSalt: false,
  decryptButton: Object.freeze({
    show: true,
    text: 'Decrypt',
  }),
  kdf: presets[SCRYPT],
});

// Localized user-facing defaults (#259). English lives in DEFAULTS; other
// locales override only these strings. Explicit config always wins.
const LOCALIZED_DEFAULTS = Object.freeze({
  'zh-CN': Object.freeze({
    abstract: '有东西被加密了, 请输入密码查看.',
    message: '您好, 这里需要密码.',
    wrong_pass_message: '抱歉, 这个密码看着不太对, 请再试试.',
    decryptButton: Object.freeze({ text: '解密' }),
  }),
});

// Map a language tag to a supported locale key. `zh`, `zh-CN`, `zh_CN` and
// `zh-Hans` select Simplified Chinese; everything else falls back to English.
function pickLocale(lang) {
  const tag = typeof lang === 'string' ? lang.trim().toLowerCase().replace(/_/g, '-') : '';
  if (tag === 'zh' || tag === 'zh-cn' || tag === 'zh-hans' || tag.startsWith('zh-hans-')) return 'zh-CN';
  return 'en';
}

// Post `lang` / `language` front matter wins over the site `language`
// (which Hexo allows to be a list; the first entry is the primary language).
function languageOf(hexoConfig, post) {
  if (typeof post.lang === 'string' && post.lang) return post.lang;
  if (typeof post.language === 'string' && post.language) return post.language;
  const site = hexoConfig && hexoConfig.language;
  return Array.isArray(site) ? site[0] : site;
}

function localizedDefaults(hexoConfig, post) {
  const locale = pickLocale(languageOf(hexoConfig, post));
  return locale === 'en' ? DEFAULTS : deepMerge(DEFAULTS, LOCALIZED_DEFAULTS[locale]);
}

function clone(value) {
  if (value === null || typeof value !== 'object') return value;
  if (typeof structuredClone === 'function') return structuredClone(value);
  /* c8 ignore next 2 — Node ≥18 always has structuredClone; fallback is for non-Node hosts. */
  return JSON.parse(JSON.stringify(value));
}

function deepMerge(base, overlay) {
  if (overlay === null || overlay === undefined) return clone(base);
  if (typeof base !== 'object' || base === null || Array.isArray(base)) return clone(overlay);
  if (typeof overlay !== 'object' || Array.isArray(overlay)) return clone(overlay);
  const out = {};
  const keys = new Set([...Object.keys(base), ...Object.keys(overlay)]);
  for (const key of keys) {
    if (key in overlay) {
      out[key] = deepMerge(base[key], overlay[key]);
    } else {
      out[key] = clone(base[key]);
    }
  }
  return out;
}

function shallowPickKnown(source, knownKeys) {
  const out = {};
  for (const key of knownKeys) {
    if (key in source) out[key] = source[key];
  }
  return out;
}

// A layer can inherit costs only from the same algorithm. Bare iterations
// preserve the PBKDF2 hash, or select SHA-256 when switching from scrypt.
function kdfLayer(base, layer) {
  if (layer == null) return base;
  if (typeof layer !== 'object' || Array.isArray(layer)) throw new Error('kdf must be an object');
  const iterations = 'iterations' in layer;
  const cost = ['N', 'r', 'p'].some(key => key in layer);
  let algorithm = base.algorithm;
  if ('algorithm' in layer) algorithm = layer.algorithm;
  else if (iterations) algorithm = base.algorithm === SHA512 ? SHA512 : SHA256;
  else if (cost) algorithm = SCRYPT;
  if (!Object.hasOwn(presets, algorithm) || (algorithm === SCRYPT ? iterations : cost)) {
    throw new Error('conflicting or unknown KDF');
  }
  const preset = presets[algorithm];
  return checkKdf({
    ...(algorithm === base.algorithm ? base : preset),
    ...shallowPickKnown(layer, Object.keys(preset)),
  });
}

// normalizeBooleans returns a fresh object; keep KDF layers out of deepMerge.
function withoutKdf(picked) {
  delete picked.kdf;
  return picked;
}

// Keys allowed to flow from the front-matter `post` object into `resolve()`'s
// deep merge. Deliberately EXCLUDES `tags`: Hexo materializes `post.tags` as a
// Warehouse Query containing functions/methods, which `structuredClone` cannot
// clone (DataCloneError). The post's tag list is read directly by
// `resolveTagPassword(hexoConfig.encrypt, data.tags)` over in `index.js`; the
// `tags` field on `hexoConfig.encrypt` (the {name, password} registry) is
// allowed and lives in `KNOWN_KEYS`.
const POST_KNOWN_KEYS = [
  'password',
  'abstract',
  'message',
  'theme',
  'template',
  'wrong_pass_message',
  'wrong_hash_message',
  'silent',
  'autoSave',
  'stableSalt',
  'decryptButton',
  'kdf',
];

const KNOWN_KEYS = [
  ...POST_KNOWN_KEYS,
  'tags',
];

const BOOLEAN_KEYS = ['autoSave', 'stableSalt', 'silent'];

// Strict boolean parsing (#249). YAML `autoSave: "false"` is a truthy string;
// treating it by truthiness would silently enable key storage.
function toBoolean(value, label, log) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase();
    if (s === 'true' || s === 'false') {
      log.warn(
        `hexo-blog-encrypt: ${label} is the string ${JSON.stringify(value)}; ` +
        `treating it as ${s}. Remove the quotes to use a YAML boolean.`
      );
      return s === 'true';
    }
  }
  throw new Error(
    `hexo-blog-encrypt: ${label} must be a boolean (true or false), got ${JSON.stringify(value)}.`
  );
}

// Returns a shallow copy of `picked` with boolean options validated.
// `prefix` names the config layer in messages ("encrypt." or "front-matter ").
function normalizeBooleans(picked, prefix, log) {
  const out = Object.assign({}, picked);
  for (const key of BOOLEAN_KEYS) {
    if (out[key] !== undefined && out[key] !== null) {
      out[key] = toBoolean(out[key], `${prefix}${key}`, log);
    }
  }
  const btn = out.decryptButton;
  if (btn && typeof btn === 'object' && !Array.isArray(btn)
    && btn.show !== undefined && btn.show !== null) {
    out.decryptButton = Object.assign({}, btn, {
      show: toBoolean(btn.show, `${prefix}decryptButton.show`, log),
    });
  }
  return out;
}

// Resolve a password value (#251). Literals (string/number/boolean) are used
// as-is; `{ env: NAME }` reads process.env[NAME] at build time. A missing or
// empty variable fails the build. Error messages name the variable, never the
// value, and the resolved value is never logged.
function resolvePasswordRef(value, postTitle) {
  if (typeof value !== 'object') return String(value);
  if (Array.isArray(value) || typeof value.env !== 'string' || value.env === '') {
    throw new Error(
      'hexo-blog-encrypt: password must be a string, a number, or { env: NAME } ' +
      '(an object with a non-empty "env" variable name).'
    );
  }
  const secret = process.env[value.env];
  if (typeof secret !== 'string' || secret === '') {
    const where = typeof postTitle === 'string' && postTitle.trim()
      ? ` for post "${postTitle.trim()}"`
      : '';
    throw new Error(
      `hexo-blog-encrypt: password references environment variable ${value.env}${where}, ` +
      'but it is not set or is empty. Set it in the build environment.'
    );
  }
  return secret;
}

function resolve(hexoConfig, postData, logger) {
  // Only `warn` is ever called from this module; keep the no-op default minimal.
  const log = logger || { warn: () => {} };

  // hexo.config.encrypt may legitimately be missing OR a non-object truthy
  // value (e.g. `encrypt: true` in _config.yml, which YAML parses as boolean).
  // Treat any non-plain-object as "no encrypt block configured".
  const hexoEncrypt = (
    hexoConfig
    && typeof hexoConfig.encrypt === 'object'
    && hexoConfig.encrypt !== null
    && !Array.isArray(hexoConfig.encrypt)
  ) ? hexoConfig.encrypt : {};
  const post = postData || {};

  // Layer 1: defaults → hexo encrypt block (for top-level shared keys, NOT password/theme overrides per-post).
  let merged = deepMerge(localizedDefaults(hexoConfig, post),
    withoutKdf(normalizeBooleans(shallowPickKnown(hexoEncrypt, KNOWN_KEYS), 'encrypt.', log)));

  // Layer 2: post front-matter wins. Use POST_KNOWN_KEYS (which excludes
  // `tags`) to avoid pulling Hexo's Warehouse Query for `post.tags` into
  // the deep-merge — `structuredClone` would throw DataCloneError on the
  // function-bearing internals.
  merged = deepMerge(merged,
    withoutKdf(normalizeBooleans(shallowPickKnown(post, POST_KNOWN_KEYS), 'front-matter ', log)));

  // Deprecation: template → theme.
  if (merged.template !== undefined && merged.template !== null) {
    log.warn(
      'hexo-blog-encrypt: "template" is deprecated, use "theme" instead. ' +
      'See https://github.com/D0n9X1n/hexo-blog-encrypt#encrypt-theme'
    );
    if (merged.theme === DEFAULTS.theme) {
      merged.theme = merged.template;
    }
    delete merged.template;
  }

  // Password: undefined or empty-string disables encryption (caller short-circuits).
  if (merged.password === undefined || merged.password === null) return null;
  merged.password = resolvePasswordRef(merged.password, post.title);
  if (merged.password === '') return null;

  merged.kdf = { ...kdfLayer(kdfLayer(DEFAULTS.kdf, hexoEncrypt.kdf), post.kdf) };
  const k = merged.kdf;
  const preset = presets[k.algorithm];
  if (k.algorithm === SCRYPT ? k.r < 8 || k.N * k.r * k.p < 655360 : k.iterations < preset.iterations) {
    log.warn(`KDF cost below recommended ${preset.iterations || 'scrypt profile'}`);
  }

  // wrong_hash_message handling under GCM:
  //   - User explicitly set it → keep it but warn (deprecated alias).
  //   - User did NOT set it → default to the resolved wrong_pass_message.
  const userSetWhm =
    (post.wrong_hash_message !== undefined) || (hexoEncrypt.wrong_hash_message !== undefined);
  if (userSetWhm) {
    log.warn(
      'hexo-blog-encrypt: "wrong_hash_message" is deprecated under v4 (AES-GCM unifies wrong-password ' +
      'and tampered-ciphertext failures). The value is now an alias of "wrong_pass_message". ' +
      'Set "wrong_pass_message" instead.'
    );
  } else {
    merged.wrong_hash_message = merged.wrong_pass_message;
  }

  return merged;
}

module.exports = {
  resolve,
  DEFAULTS,
};
