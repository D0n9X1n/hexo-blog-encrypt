# Browser Support

[简体中文](Browser-Support-zh-CN)

Unlocking requires the **Web Crypto API** (`crypto.subtle`) in a secure context. Format 5 implements scrypt in JavaScript; HKDF, PBKDF2 and AES-GCM use Web Crypto. The bundled reader needs no `eval`, WebAssembly or inline event handlers. A strict CSP can allow the external script and stylesheet without enabling `unsafe-eval` or `unsafe-inline` for the decryptor.

## Tested browser engines

| Hexo fixture | Playwright engines |
| --- | --- |
| Hexo 7 | Chromium, Firefox, WebKit |
| Hexo 8 | Chromium |

Playwright uses desktop browser profiles. Its emulated WebKit environment is not a native Safari version test. This matrix establishes neither minimum versions nor coverage of physical iOS devices. If readers depend on a particular browser or mobile device, verify an actual generated post there.

## Secure contexts

Use HTTPS in production. For local testing, `http://localhost:4000` and `http://127.0.0.1:4000` work; a plain HTTP hostname or LAN IP is not a secure context. Check `window.isSecureContext` and `window.crypto?.subtle` in the console. Without Web Crypto the reader shows an inline explanation rather than attempting derivation.

## Optional key storage

Only `autoSave` needs IndexedDB with support for storing non-extractable CryptoKeys. If the browser blocks storage, readers can still unlock manually with the password; there is no raw-key storage fallback. No service worker or extension is required.
