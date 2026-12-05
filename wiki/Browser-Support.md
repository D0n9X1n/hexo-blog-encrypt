# Browser Support

[简体中文](Browser-Support-zh-CN)

Unlocking requires the **Web Crypto API** (`crypto.subtle`) in a secure context. Format 5 implements scrypt in JavaScript; HKDF, PBKDF2 and AES-GCM use Web Crypto. The bundled reader needs no `eval`, WebAssembly or inline event handlers. A strict CSP can allow the external script and stylesheet without enabling `unsafe-eval` or `unsafe-inline` for the decryptor.

## Tested browser engines

| Hexo fixture | Playwright engines |
| --- | --- |
| Hexo 7 | Chromium, Firefox, WebKit |
| Hexo 8 | Chromium |

Playwright uses desktop browser profiles. Its emulated WebKit environment is not a native Safari version test. This matrix establishes neither minimum versions nor coverage of physical iOS devices. If readers depend on a particular browser or mobile device, verify an actual generated post there.

## Password unlocks in v4.2.1

When an author selects scrypt (the default), the first password unlock deliberately costs memory and processing time to slow offline guesses. In a visible tab, the reader uses `scheduler.yield()` and `requestAnimationFrame` where supported to give the browser time to paint without waiting on a timer at every slice. Hidden pages and browsers without the necessary APIs keep the timer fallback. The scrypt settings, derived key, and encrypted format are unchanged.

On one desktop, six paired manual unlocks of the same demo had medians of 1.04 s → 0.56 s in Chromium and 1.67 s → 1.35 s in Firefox compared with v4.2.0. WebKit used the unchanged fallback. A cached unlock skips password derivation and is not expected to gain from this change. Times on other browsers and devices will vary.

## Secure contexts

Use HTTPS in production. For local testing, `http://localhost:4000` and `http://127.0.0.1:4000` work; a plain HTTP hostname or LAN IP is not a secure context. Check `window.isSecureContext` and `window.crypto?.subtle` in the console. Without Web Crypto the reader shows an inline explanation rather than attempting derivation.

## Optional key storage

Only `autoSave` needs IndexedDB with support for storing non-extractable CryptoKeys. If the browser blocks storage, readers can still unlock manually with the password; there is no raw-key storage fallback. No service worker or extension is required.
