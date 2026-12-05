# Troubleshooting

[简体中文](Troubleshooting-zh-CN)

If something's wrong, work through these in order. The first match usually pinpoints the cause.

## Symptom: "decryption failed" on every attempt, every browser

### Cause 1: Page is on plain HTTP

Web Crypto requires a secure context. Open DevTools → Console:

```js
window.isSecureContext   // false → THIS is your problem
```

**Fix:** serve over HTTPS. For testing, `http://localhost:4000/` works (the secure-context exemption); a LAN IP like `http://192.168.1.10:4000` does not.

### Cause 2: Wire-format mismatch

The bundle refuses to decrypt unknown wire-format versions. Check the page source for:

```html
<div id="hexo-blog-encrypt" data-hbe-format="5" ...>
```

Package v4.2.0 writes format 5 and also reads format 4 posts. Older bundles cannot unlock format 5. Deploy the HTML and matching assets together; do not change the version attribute by hand.

**Fix:**
```bash
hexo clean && hexo generate
```

If you have a CDN: purge after rebuild.

### Cause 3: Stale bundle from a service worker

Some Hexo themes register a service worker that aggressively caches `*.js`. If you upgraded the plugin but the service worker is still serving the old bundle, the wire format won't match.

**Fix (per-reader):** DevTools → Application → Service Workers → Unregister.
**Fix (site-wide):** bump your service worker version so all visitors re-fetch.

In Network / Console, check the `css/hbe.<hex10>.css` and `lib/hbe.<hex10>.js` referenced by the HTML. For a 404 or SHA-384 integrity error, redeploy the matching build and purge stale CDN entries. Do not minify or rewrite assets after generation, or disable `integrity` to bypass the error.

## Symptom: Right password rejected as wrong

### Cause 1: Trailing whitespace / Unicode look-alikes in front matter

YAML is fussy. `password: 'hello '` (trailing space) and `password: hello` are different passwords. Likewise `password: ""` (empty string) **disables** encryption, while no `password:` field at all means the post inherits the tag-registry password (or stays plaintext).

**Fix:** quote the password and trim it:

```yaml
password: 'hello'
```

### Cause 2: Tampered ciphertext

If your reverse proxy / CDN / minifier rewrites the rendered HTML — particularly anything that touches the `<script id="hbeData">…hex…</script>` block — the GCM auth tag fails and surfaces the same "wrong password" error.

**Fix:** exclude `*.html` from minification or whitelist the `hbeData` block. The script content is hex-encoded ciphertext; any byte change breaks decryption.

### Cause 3: KDF iteration mismatch

Format 5 records the KDF and costs in the header. `data-kdf-iterations` must match its scrypt `N` or PBKDF2 iteration count. Rebuild from source rather than editing the published HTML.

## Symptom: Build error mentioning DataCloneError

You're on Node ≥ 18 and `structuredClone` is rejecting an unclonable value (typically a function). Most common cause: a Hexo theme or another plugin attached a function to a known config key (e.g. `password` as a callback).

**Fix:** ensure the conflicting key is a plain value (string, number, boolean, plain object, plain array). The plugin only deep-merges the [allow-listed config keys](Configuration-Reference#resolution-rules-in-detail) — anything else doesn't go through `structuredClone`.

## Symptom: Build warning about KDF iterations

A cost warning means the chosen profile is below the recommendation, not that the defaults are invalid. Remove a custom `kdf` to restore the scrypt preset. If you intended to use PBKDF2, select the hash and check its iteration count. Out-of-range costs are build errors, not warnings; see [Configuration Reference](Configuration-Reference).

## Symptom: Build warning about wrong_hash_message deprecation

```
WARN  hexo-blog-encrypt: "wrong_hash_message" is deprecated under v4 ...
```

Wrong passwords and modified envelopes use the same reader-facing message. To clear the warning, drop `wrong_hash_message` from your config and front matter — set `wrong_pass_message` if you want a custom error.

## Symptom: Tag-encrypted post is published in plaintext

Two possible causes:

### Cause 1: Tag name mismatch

YAML / Hexo are case-sensitive in odd places. `tags: [Diary]` vs `tags: { name: diary }` won't match.

**Fix:** make the tag name **byte-identical** across `_config.yml#encrypt.tags[].name` and the post's `tags:` list.

### Cause 2: Front-matter `password: ""`

Empty-string password disables encryption. Either remove the line or set a real password.

## Symptom: MathJax / hljs / mermaid not running on decrypted content

They scanned the DOM at page load and missed the encrypted post (it was just ciphertext). They need to re-run on the now-revealed content.

**Fix:** [Callbacks & MathJax](Callbacks-and-MathJax) — wire a `hexo-blog-decrypt` listener that re-triggers them.

## Symptom: TOC widget shows empty / nothing

Same root cause as above: the TOC scanner ran at page load and saw no headings (they were inside the ciphertext). Never fix this by rendering `toc(post.origin)`: that publishes plaintext headings, even when hidden. Follow [Encrypted TOC](Encrypted-TOC) to rebuild the TOC after decryption, or let Claude Code do it with the `hexo-encrypt-toc` skill described there.

## Symptom: `npm install hexo-blog-encrypt` is huge / slow

Check that you installed `hexo-blog-encrypt` from the npm registry, not from a git ref. The published package includes runtime server modules, templates, CSS and the browser bundle, not the demo or tests. Repository size is not the reader's download size.

## Symptom: Auto-save doesn't persist across reloads

`autoSave` is **off by default** in v4. To enable:

```yaml
# _config.yml — site-wide
encrypt:
  autoSave: true
```

Or per post:

```markdown
---
title: ...
password: ...
autoSave: true
---
```

Check that the browser permits non-extractable CryptoKeys in the `keys` store of the `hexo-blog-encrypt` IndexedDB database. Upgrading purges old raw keys with no localStorage fallback; previously remembered readers enter their password once. Manual unlock works without IndexedDB. If a deploy prompts again, check `stableSalt`, the permalink and KDF. A new nonce alone does not invalidate the key. A commitment mismatch or failed GCM authentication evicts it.

To clear a saved key, use **Forget saved key** after a cached unlock, or call `window.hexoBlogEncrypt.forget(target?)`. It defaults to the current page's first post and accepts a nonempty storage id or a connected post node. The `Promise<boolean>` resolves to `true` only when the deletion transaction completes, or `false` if storage is unavailable or the transaction aborts. It does not retract already revealed content.

## Symptom: Decryption works but layout breaks

Your theme's CSS may target only the original (un-encrypted) post container. After decryption, the bundle replaces the encrypted wrapper with a new container that retains `id="hexo-blog-encrypt"` and adds the class `hbe-decrypted-content`. If your theme styles `.post-body > p`, that selector might not match the new container's children.

**Fix (theme-side):** add `.hbe-decrypted-content` to your CSS selectors, or scope styles to the post's outer container.

## Still stuck?

For a suspected vulnerability, report privately using the [security policy](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/SECURITY.md). For ordinary usage bugs, use a minimal synthetic example with a throwaway password. Never share real posts, keys or logs containing secrets.

Open an issue at <https://github.com/D0n9X1n/hexo-blog-encrypt/issues> with:

- A reduced repro (one encrypted post, minimal `_config.yml`)
- The full output of `hexo generate --debug` from a clean tree
- The browser console output from the failing decrypt attempt
- Browser + version, hosting setup (CDN? service worker?)

Most "doesn't work" reports are resolved within one round-trip when the repro is tight.
