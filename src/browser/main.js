'use strict';

// Browser entry point. Finds every encrypted-post wrapper on the page, drives
// the UI via `ui.js`, derives & decrypts via `crypto.js`, and persists the
// derived key (when autoSave is on) via `storage.js`.
//
// The bundle is injected once per encrypted post, so it may execute several
// times on one page (index/archive pages, PJAX). Every wrapper is therefore
// initialised exactly once, guarded by a flag on the element itself (shared by
// all bundle executions), and every lookup is scoped to its wrapper.

import * as ui from './ui.js';
const cryptoMod = require('./crypto');
import * as dom from './dom.js';
const storage = require('./storage');
const i18n = require('./i18n');

const { parseWire } = require('./wire');

// Any element a theme may use as the wrapper. Decrypted containers keep
// id="hexo-blog-encrypt", so they also match: that keeps each post's
// position (and storage id) stable after earlier posts are revealed.
const WRAPPER = '[data-hbe-format],.hbe-container,#hexo-blog-encrypt';
const INIT_FLAG = '__hbeInit';

function webCryptoAvailable() {
  return !!(window.isSecureContext && window.crypto && window.crypto.subtle);
}

function readWireFormat(el) {
  const ds = el.dataset;
  const ciphertextNode = el.querySelector(ds.hbeFormat === '4' ? 'script#hbeData,script[type="hbeData"]' : 'script#hbeData');
  return {
    format: ds.hbeFormat,
    wpm: ds.wpm || 'Wrong password.',
    saltHex: ds.salt,
    nonceHex: ds.nonce,
    iterations: ds.kdfIterations,
    autoSave: ds.autoSave === 'true',
    ciphertextHex: ciphertextNode ? ciphertextNode.textContent : '',
  };
}

function dispatchDecryptEvent(mode, element) {
  // Fire on `window` for v3 back-compat — both READMEs document
  // `window.addEventListener('hexo-blog-decrypt', fn)` as the public API.
  // `detail.mode` is 'manual' | 'cached'; `detail.element` is the revealed
  // container, so pages with several encrypted posts can tell them apart.
  try {
    window.dispatchEvent(new CustomEvent('hexo-blog-decrypt', { detail: { mode, element } }));
  } catch (_e) {
    try {
      window.dispatchEvent(new Event('hexo-blog-decrypt'));
    } catch (_e2) { /* ignore — no event API at all */ }
  }
}

// Per-post storage id: the page URL, plus the post's position for the 2nd+
// post on a page. The first post keeps the bare URL, so keys saved before
// multi-post support keep working. The salt stored with each entry guards
// against a post moving position (mismatch => entry dropped, re-prompt).
const wrapperIndex = el => Array.prototype.indexOf.call(document.querySelectorAll(WRAPPER), el);

function storageId(index = 0) {
  const base = location.pathname + location.search;
  return index > 0 ? base + '#' + index : base;
}

function forget(target) {
  if (target == null || target === '') return storage.clear(storageId());
  if (typeof target === 'string') return storage.clear(target);
  let wrapper;
  try {
    if (!Node.prototype.contains.call(document, target)) return Promise.resolve(false);
    const find = el => Element.prototype.closest.call(el, WRAPPER) || Element.prototype.querySelector.call(el, WRAPPER);
    if (target === document) {
      wrapper = Document.prototype.querySelector.call(document, WRAPPER);
    } else {
      // Try the native methods first: named form controls can mask even parentElement.
      try {
        wrapper = find(target);
      } catch (_notElement) {
        wrapper = target.parentElement && find(target.parentElement);
      }
    }
  } catch (_error) { return Promise.resolve(false); }
  if (!wrapper) return storage.clear(storageId());
  const index = wrapperIndex(wrapper);
  return index < 0 ? Promise.resolve(false) : storage.clear(storageId(index));
}

function setup(el) {
  if (el[INIT_FLAG] || el.classList.contains('hbe-decrypted-content')) return;
  el[INIT_FLAG] = true;
  const text = i18n.messages();

  if (el.dataset.hbeFormat !== '4' && el.dataset.hbeFormat !== '5') {
    ui.showError(el, text.incompatible);
    return;
  }

  const form = ui.findForm(el);
  const input = ui.findInput(el);
  ui.ensureUniqueId(el, input);
  ui.trackFilled(input);
  const raw = readWireFormat(el);
  const id = storageId(wrapperIndex(el));
  // autoSave turned off for this post (e.g. after a rebuild): forget any key
  // saved while it was on, so it stops unlocking on this device.
  if (!raw.autoSave) void storage.clear(id);

  // Web Crypto only exists in secure contexts (HTTPS / localhost). Without
  // it every attempt would fail, so say why instead of "wrong password",
  // and never attempt a derivation.
  if (!webCryptoAvailable()) {
    ui.showError(el, text.noCrypto);
    ui.attachSubmit(form, () => ui.showError(el, text.noCrypto));
    return;
  }

  const parsed = parseWire(raw);
  if (!parsed.ok) {
    ui.showError(el, raw.wpm);
    ui.attachSubmit(form, () => ui.showError(el, raw.wpm));
    return;
  }
  const wire = parsed.wire;
  const binding = { id, version: wire.version, salt: wire.saltHex, kdfKey: wire.kdfKey };

  // Single-shot reveal guard: with autoSave on, the cached-key attempt runs
  // in parallel with the submit handler; whichever wins mutates the DOM.
  let revealed = false;
  const reveal = async (plaintext, mode, key) => {
    if (revealed) return;
    revealed = true;
    if (input) input.value = '';
    if (mode === 'manual' && raw.autoSave) void storage.save(binding, key);
    const decrypted = await dom.swapInDecryptedDOM(el, plaintext);
    if (mode === 'cached') {
      ui.addForgetButton(decrypted, text, () => storage.clear(id));
    }
    dispatchDecryptEvent(mode, decrypted);
  };

  ui.attachSubmit(form, async () => {
    ui.clearError(el);
    const password = input ? input.value : '';
    if (!password) {
      ui.showError(el, raw.wpm);
      ui.refocus(input);
      return;
    }
    ui.setBusy(form, input, true);
    let result;
    try {
      result = await cryptoMod.tryDecryptWithPassword({ wire, password });
    } finally {
      ui.setBusy(form, input, false);
    }
    if (!result.ok) {
      ui.showError(el, raw.wpm);
      // Re-enabled by setBusy above, so focus/select work again.
      ui.refocus(input);
      return;
    }
    await reveal(result.plaintext, 'manual', result.key);
  });

  async function tryAutoDecrypt() {
    if (!raw.autoSave) return false;
    const key = await storage.load(binding);
    if (!key || revealed) return false;
    const result = await cryptoMod.tryDecryptWithKey({ key, wire });
    if (!result.ok) {
      if (!revealed) void storage.clear(id);
      return false;
    }
    await reveal(result.plaintext, 'cached');
    return true;
  }

  tryAutoDecrypt().then((auto) => {
    // Focus the first locked post only; never steal focus from the reader.
    const active = document.activeElement;
    if (!auto && !revealed && input && (!active || active === document.body)) input.focus();
  });
}

// Public, idempotent initializer: sets up every not-yet-initialized wrapper
// inside `root` (default: the whole document). Safe to call any number of
// times, e.g. from a PJAX/SPA theme after swapping page content.
function init(root) {
  root = root || document;
  const wrappers = Array.prototype.slice.call(root.querySelectorAll(WRAPPER));
  if (root.matches && root.matches(WRAPPER)) wrappers.unshift(root);
  for (let i = 0; i < wrappers.length; i++) setup(wrappers[i]);
}

// The bundle may execute once per post and again on every PJAX navigation.
// Only the first execution exposes the API and registers listeners; later
// ones just run init (wrappers are guarded per element).
if (!window.hexoBlogEncrypt) {
  window.hexoBlogEncrypt = { init, forget };
  storage.purgeLegacy();
  const rerun = () => window.hexoBlogEncrypt.init();
  ['pjax:complete', 'pjax:success', 'swup:contentReplaced', 'turbo:load'].forEach((name) => {
    document.addEventListener(name, rerun);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => init());
} else {
  init();
}
