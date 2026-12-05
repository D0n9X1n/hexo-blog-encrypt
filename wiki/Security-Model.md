# Security Model

[简体中文](Security-Model-zh-CN)

Plain English: what `hexo-blog-encrypt` is and isn't designed to protect against.

## TL;DR

| | |
|---|---|
| **Designed for** | Hiding the *content* of specific posts from passive readers of your public site. |
| **Not designed for** | Protecting against motivated attackers who can run code on the reader's device, MITM the connection, or coerce you. |
| **Crypto strength** | Format 5 uses a memory-hard password KDF by default and AES-256-GCM. Neither protects a weak password or a compromised host. |

## What is protected

### The post body
After `hexo generate`, the plugin replaces the rendered body with an encrypted envelope and password form. Your source files still contain plaintext; check what other generators publish (see below).

### Tampering
The reader verifies a key commitment and the AES-GCM tag before revealing the body. Modified ciphertext and a wrong password both show `wrong_pass_message`. This authenticates the envelope, not the surrounding HTML.

### Replay across posts
Per-post salt and nonce mean:
- Two posts encrypted with the same password produce **different** ciphertexts.
- Knowing the plaintext of post A doesn't help you decrypt post B even if both use the same password.

### Build-time secrets
Your `_config.yml` `tags[].password` values **never appear in the published HTML**. They're only used during `hexo generate` to derive keys.

## What is NOT protected

### Your password
Anyone can download the envelope and guess passwords offline, without a rate limit. The KDF makes each guess expensive; it does not make a short or reused password safe.

### The page chrome
Title, date, tags, categories, `description`, `abstract` and the password prompt are plaintext in the published HTML. The whole rendered body is encrypted, including text above `<!-- more -->`; index pages show `abstract` instead. If the title is "My password to bank.example.com is hunter2", AES-GCM can't help.

### Other plugins that read the post
The plugin encrypts `post.content` and replaces `post.excerpt` / `post.more` with the abstract. Plaintext still exists on the post object while Hexo builds:

| Field | Holds | Who might publish it |
| --- | --- | --- |
| `post.origin` | rendered plaintext HTML | themes (TOC widgets), custom helpers |
| `post.raw`, `post._content` | Markdown source | search-index and JSON generators, some feed generators |
| `post.description` | front-matter description | `open_graph()` meta tags, feeds |

Any generator or theme helper that reads those fields publishes the post. Before deploying:

1. Configure search, feed and sitemap generators to use `content` or `excerpt`, never `raw`, `_content` or `origin`, or exclude encrypted posts (`encrypt: true`).
2. Don't put secrets in `description` or `abstract`.
3. Fix theme TOCs with [Encrypted TOC](Encrypted-TOC).
4. Run the leak checker after `hexo generate`; `--body` also checks every prose line:

   ```bash
   node check-toc-leak.js --source source/_posts --public public --body
   ```

   The checker is Appendix B of the [`hexo-encrypt-toc` skill](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/skills/hexo-encrypt-toc/SKILL.md#appendix-b-check-toc-leakjs); see [Encrypted TOC](Encrypted-TOC#let-claude-code-do-it).

### Reader-side attacks
- **Browser extensions, malware, screen scrapers** — once the reader decrypts, the plaintext lives in the DOM. Anything running in the reader's browser can read it.
- **Shared devices and XSS:** `autoSave` is off by default. When enabled, IndexedDB holds a non-extractable CryptoKey, not a password. Another user of the profile or a same-origin script can use it without exporting it. Leave caching off on shared devices.
- **Memory dumps / DevTools** — the password is briefly in JS memory during decryption. A motivated reader (or attacker who controls the reader's machine) can extract it.

### Network attacks
- **HTTPS is required** (except localhost). Without a secure context the bundle cannot use Web Crypto and shows an inline error.
- **Trust the host and page scripts.** A hostile host, network intermediary on HTTP, or injected script can replace the reader or capture input. SHA-384 subresource integrity checks JS and CSS bytes against *trusted HTML*; a host that can rewrite the HTML can rewrite the hashes.

### Forced disclosure
This plugin doesn't help if you're compelled (by law, by employer, by anyone with leverage over you) to reveal the password. There is no panic mode, no plausible deniability, no remote wipe. If you're in a threat model that includes coercion, you need a different tool.

### Search and crawlers
- Encrypted post content is invisible to search engines. That's the **point** but worth saying.
- The title, `description` and `abstract` are fully indexed. Don't put secrets there.
- Search-index plugins run at build time, not as crawlers. See [Other plugins that read the post](#other-plugins-that-read-the-post).

## Crypto details (for reviewers)

- **Password derivation.** The default is `scrypt` (`N=32768, r=8, p=3`); alternatives are `pbkdf2-sha256` (600000 iterations) and `pbkdf2-sha512` (220000). All use a 32-byte salt. See [Configuration Reference](Configuration-Reference) for valid costs.
- **Per-envelope keys.** HKDF-SHA256 uses the 16-byte header, salt and fresh random 12-byte nonce as context. Separate `enc` and `cmt` labels derive the AES-256-GCM key and a 32-byte key commitment. GCM authenticates 92 bytes of additional data (AAD): header, salt, nonce, commitment, in that order.
- **Length protection.** Before encryption the UTF-8 body gets a four-byte length prefix and zero padding to a Padmé size class (minimum 256 bytes). The envelope contains header, commitment, ciphertext and 16-byte tag, in order; salt and nonce travel separately. Padding is removed only after authentication. The size class remains visible.
- **Older posts.** Package v4.2.0 writes format 5 and still decrypts format 4 posts. With `autoSave`, the `keys` store in the `hexo-blog-encrypt` IndexedDB database holds an HKDF base key for format 5 or an AES-GCM key for format 4. Upgrading purges previously saved raw keys; returning readers enter their password once. There is no raw-key fallback.

### Deterministic salt (`stableSalt`, opt-in)

`stableSalt` is off by default: each build picks a random salt. Enabling [`stableSalt`](Configuration-Reference#stablesalt-v402) derives the salt from the permalink. This lets `autoSave` survive clean builds on Cloudflare Pages, Vercel, Netlify and GitHub Actions, but also lets offline guessing work against the same salt carry over. Changing the permalink invalidates the cache. Every encryption still gets a fresh random nonce. The browser uses the cached base key against the **current** envelope; a commitment mismatch or GCM authentication failure evicts the key and prompts again.

## Recommendations

Use a strong, unique password, serve over HTTPS, and enable `autoSave` only on trusted devices. Audit generated files and keep secrets out of titles and `abstract`. If a password is compromised, rotate it and regenerate. You cannot revoke an older copy someone already downloaded.

## Private vulnerability reporting

Report suspected vulnerabilities privately using the [security policy](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/SECURITY.md). Do not disclose details in a public issue.
