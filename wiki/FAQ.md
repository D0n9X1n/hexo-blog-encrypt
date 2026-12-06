# FAQ

[简体中文](FAQ-zh-CN)

Common questions, in order of how often they come up.

## Is the password ever sent over the network?

**No.** Encryption happens at `hexo generate` time on your machine. Decryption happens entirely in the reader's browser. The password the reader types never leaves their browser.

## Can I encrypt the whole site?

Yes — tag every post with a tag in your registry, or set a `password:` in every post's front matter. There's no "encrypt all" switch on the global config because it would be a footgun (your homepage / archives / RSS would silently break).

## Will Google still index my encrypted posts?

The **entire rendered body**, on both sides of `<!-- more -->`, is encrypted. Search engines can still index the public title, date, tags, description and configured `abstract`; the abstract is not an excerpt cut from the private body. Use `noindex` in your theme if the page should not be indexed.

## Can readers see the post content if they View Source?

View Source shows the envelope, prompt and public metadata, not the locked body. Anyone who downloads it can guess weak passwords offline.

## What if I lose the password?

There is no password reset for published ciphertext. Keep the original Markdown in a private backup so you can rebuild with a new password.

## Can I have different passwords for different posts?

Yes. Each post can have its own `password:` in front matter. Different posts with different passwords coexist on the same site without interference (per-post salt + nonce ensures they don't share key material).

## What's the difference between `wrong_pass_message` and `wrong_hash_message`?

`wrong_hash_message` is a deprecated alias that warns when set. Use `wrong_pass_message` for the single reader-facing error: wrong passwords, commitment mismatches and authentication failures do not get separate messages.

## Why does my encrypted post's HTML change every time I rebuild?

A fresh **nonce** is generated per encryption (12 random bytes). With AES-GCM, **reusing a nonce is catastrophic** (it leaks plaintext XOR), so the plugin always uses a fresh one. The ciphertext changes byte-for-byte every build as a result.

If you serve from a CDN, this means:
- Always purge after rebuild
- Or: configure short TTLs for `*.html`
- Or: configure your CDN to revalidate on every request (defeats the purpose of a CDN, but is correct)

The emitted `css/hbe.<hex10>.css` and `lib/hbe.<hex10>.js` have content-based names and SHA-384 integrity values. The JS name also distinguishes builds with and without a source map. Cache these assets long-term but revalidate HTML and deploy it with its matching assets.

## Why does decryption fail on my deployed site but work locally?

First check HTTPS (or localhost): Web Crypto needs a secure context. See [Browser Support](Browser-Support).

Check for a stale service worker, a missing hashed asset or a CDN rewriting the bytes. See [Troubleshooting](Troubleshooting).

## What are format 4 and format 5?

The number tells the browser how the encrypted body is stored in a generated page. It is not the plugin version. The plugin chooses the format; you never set it in a post.

| Plugin that built the page (examples) | Format | Can the v4.2.1 reader unlock it? |
| --- | --- | --- |
| v4.0.x or v4.1.0 | 4 | Yes, with the original password |
| v4.2.0 or v4.2.1 | 5 | Yes |
| v3.x | No numbered format marker | No; rebuild from the original Markdown with the newer plugin |

For example, look inside a generated post (substitute its actual file path):

```sh
grep -o 'data-hbe-format="[0-9]*"' public/my-post/index.html
# data-hbe-format="5"
```

That result means format 5, not a particular release: both v4.2.0 and v4.2.1 can produce it. After upgrading, run `npx hexo clean && npx hexo generate` and upload all of `public/`. A rebuild uses the installed plugin’s format; for example, v4.1.0 still writes format 4.

## Why is decrypting slow?

Each password attempt pays for the KDF. The default `scrypt` uses `N=32768, r=8, p=3`. The PBKDF2 alternatives are `pbkdf2-sha256` (600000 iterations) and `pbkdf2-sha512` (220000). Measure on readers’ devices; reducing the cost also makes offline guessing cheaper. See [Security Model](Security-Model).

On a trusted device, `autoSave` can skip repeated derivation using a non-extractable key in IndexedDB. Both `autoSave` and `stableSalt` default to `false`. Enable `stableSalt` to preserve the salt across rebuilds at the same permalink; the nonce stays random.

## Can I use this with `hexo-renderer-pug` / a non-marked renderer?

Yes — the plugin operates on the rendered HTML output, after Hexo's renderer is done. Any renderer Hexo supports works. The only constraint is that your renderer must produce valid HTML.

## Does this work with Hexo's `--draft` flag?

Yes. Drafts are rendered like normal posts; the encrypt filter runs the same way.

## Can I encrypt a page (not a post)?

The filter is registered on `after_post_render`. Pages render through a different pipeline. It's possible in principle but not currently wired up. PRs welcome.

## How do I get syntax highlighting / MathJax / mermaid to work after decryption?

Use the [`hexo-blog-decrypt` event](Callbacks-and-MathJax). The page-load-time pass of those libraries skipped your encrypted post (they only saw ciphertext); you need to re-run them on the decrypted DOM. Worked examples on that page.

## Can I customize the prompt's HTML?

Yes — write a [theme](Themes). The wiki has instructions for adding a new theme by copying `lib/hbe.default.html`.

## Is there a Vue / React / Svelte component?

No. This plugin works at Hexo-build-time. The browser-side bundle is plain vanilla JS with no framework dependency.

## How large is the browser bundle?

The build test caps `lib/hbe.bundle.js` at **16 KiB (16384 bytes)** before transport compression. That is a budget, not a fixed transfer size. It includes JavaScript scrypt, the format 4/5 reader, UI and key cache; Web Crypto supplies HKDF, PBKDF2 and AES-GCM.

## What's the maintenance status?

Actively maintained. v4 was a 2026 redesign; minor releases land as needed. Issues and PRs are welcome.
