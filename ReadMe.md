# hexo-blog-encrypt

[![GitHub release](https://img.shields.io/github/v/release/D0n9X1n/hexo-blog-encrypt)](https://github.com/D0n9X1n/hexo-blog-encrypt/releases)
[![npm version](https://img.shields.io/npm/v/hexo-blog-encrypt)](https://www.npmjs.com/package/hexo-blog-encrypt)
[![Monthly npm downloads](https://img.shields.io/npm/dm/hexo-blog-encrypt)](https://www.npmjs.com/package/hexo-blog-encrypt)
[![Tests on master](https://github.com/D0n9X1n/hexo-blog-encrypt/actions/workflows/test.yml/badge.svg?branch=master)](https://github.com/D0n9X1n/hexo-blog-encrypt/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/npm/l/hexo-blog-encrypt)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/LICENSE)
[![Verify npm provenance](https://img.shields.io/badge/npm%20provenance-verify-blue)](https://www.npmjs.com/package/hexo-blog-encrypt#provenance)

[![Supported Node.js versions](https://img.shields.io/node/v/hexo-blog-encrypt?label=Node.js)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/package.json)
[![Supported Hexo versions](https://img.shields.io/npm/dependency-version/hexo-blog-encrypt/peer/hexo?label=Hexo)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/package.json)
[![Zero runtime dependencies](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/package.json)
[![Server coverage gate: 100%](https://img.shields.io/badge/server%20coverage%20gate-100%25-brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Development)
[![11 built-in themes](https://img.shields.io/badge/themes-11-blue)](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Themes)
[![Live demo](https://img.shields.io/badge/demo-online-brightgreen)](https://d0n9x1n.github.io/hexo-blog-encrypt/)

Keep a post on your static Hexo blog, but share its contents only with readers who know the password. Hexo encrypts the body when you build; readers unlock it in their browser. No accounts or decryption server needed.

**[Try a locked post](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/card/)** (demo password: `hello`) · [Read the guide](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Getting-Started) · [简体中文](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/ReadMe.zh.md)

[![A Card password prompt beside the excerpt it reveals after a successful unlock](https://raw.githubusercontent.com/D0n9X1n/hexo-blog-encrypt/master/assets/readme/unlock.webp)](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/card/)

## Lock your first post

From your Hexo site directory (Node.js 18+, Hexo 5+):

```sh
npm install --save hexo-blog-encrypt
```

The simplest option is to put `password:` directly in the YAML front matter at the top of your Markdown post. Replace the example below with a long, unique passphrase and keep the source file private.

```yaml
---
title: Field notes
theme: wave
password: "your-own-long-passphrase"
abstract: Notes from the trip. Ask me for the password.
---
```

**Optional: keep the password out of source control.** Set `POST_PASSWORD` in your build environment (for example, a CI secret) and replace just the `password:` line above with:

```yaml
password: { env: POST_PASSWORD }
```

With either option, run `npx hexo clean && npx hexo generate && npx hexo server`. Open the post, type the actual passphrase and press **Enter**. Deploy the generated site over **HTTPS**. To protect multiple posts with one rule, use [tag-based encryption](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Tag-Based-Encryption).

**What stays public:** the title, the abstract, and any source Markdown or original media you publish separately. Keep private source out of public repositories. A visitor can download the ciphertext and try passwords offline; this is not a substitute for access-controlled hosting. [Security model →](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Security-Model)

## Choose a look

| [Wave](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/wave/) | [Terminal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/terminal/) |
| --- | --- |
| [![Wave’s curved underline sweeps across the focused password field](https://raw.githubusercontent.com/D0n9X1n/hexo-blog-encrypt/master/assets/readme/wave.webp)](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/wave/) | [![Terminal’s dark password prompt with a monospace label and a command-line caret](https://raw.githubusercontent.com/D0n9X1n/hexo-blog-encrypt/master/assets/readme/terminal.webp)](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/terminal/) |

Set `theme:` per post or site-wide. All 11 prompts use the same encryption; the eight classics keep their distinct focus and filled states.

**Classic:** [default](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/default/) · [blink](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/blink/) · [flip](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/flip/) · [shrink](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/shrink/) · [surge](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/surge/) · [up](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/up/) · [wave](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/wave/) · [xray](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/xray/)

**Modern:** [minimal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/minimal/) · [card](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/card/) · [terminal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/terminal/)

## Before you deploy

```sh
npx hexo clean && npx hexo generate
# upload ALL of public/ (HTML + css/ + lib/), not just the .html files
```

- **Use HTTPS.** ✅ `https://blog.example.com/` and `http://localhost:4000/` unlock; ❌ `http://blog.example.com/` does not.
- **Passwords are not remembered** unless you set `autoSave: true`. Keep it off if readers use shared computers.
- **After upgrading the plugin,** run the two commands above again. Not sure which version built a page? See [What are format 4 and format 5?](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/FAQ#what-are-format-4-and-format-5)

<details>
<summary><strong>Passwords, saved keys and rebuilds</strong></summary>

| Front matter | Effect |
| --- | --- |
| `password: "your-own-long-passphrase"` | Use a password directly from this post’s private Markdown source. |
| `password: { env: NAME }` | Read the password from the build environment. Also supported in `encrypt.tags[].password`. A missing or empty variable fails the build. |
| `password: ""` | Keep this post public even if a tag would otherwise encrypt it. |

`autoSave` stores a non-extractable CryptoKey in IndexedDB, not the password: format 5 uses an HKDF base key; format 4 uses an AES-GCM key. Upgrading purges legacy raw keys, so readers may need to enter their password once. Same-origin code can still use the saved key. A reader can choose **Forget saved key**; `window.hexoBlogEncrypt.forget(target?)` confirms deletion only when the storage transaction completes.

`stableSalt` and `autoSave` default to false. On Cloudflare Pages, Vercel, Netlify or GitHub Actions, `stableSalt: true` can preserve that cache across clean builds. If the permalink changes, the old entry is invalidated. Each encryption still uses a random nonce. A commitment mismatch clears the entry; if AES-GCM authentication fails, the cache is cleared too.

</details>

<details>
<summary><strong>Encryption, asset integrity and theme integrations</strong></summary>

Package **v4.2.1** encrypts with scrypt and AES-256-GCM and has no runtime npm dependencies. The default is `scrypt` (`N=32768, r=8, p=3`); alternatives are `pbkdf2-sha256` (600000 iterations) and `pbkdf2-sha512` (220000). HKDF-SHA256 separates encryption and commitment values per envelope. Older bundles cannot read new posts: deploy HTML together with `css/hbe.<hex10>.css` and `lib/hbe.<hex10>.js`. SHA-384 checks cover the emitted bytes, assuming trusted HTML.

Listen for `hexo-blog-decrypt` to rebuild a TOC or rerender MathJax. Never generate a TOC, feed or search index from private plaintext. The [encrypted TOC guide](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Encrypted-TOC) includes the `hexo-encrypt-toc` skill. Ordinary external scripts run in document order, with a 15-second wait per script; `async` scripts and inline `type="module"` keep their native scheduling. [Try the script-order demo](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/script-order/).

</details>

**[Browse the wiki](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki)** · [Configuration](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Configuration-Reference) · [Create a theme](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Theme-Authoring) · [Troubleshooting](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Troubleshooting)

[Contribute](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/.github/CONTRIBUTING.md) · [Report a vulnerability privately](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/SECURITY.md) · [MIT license](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/LICENSE) · Thanks to [xiazeyu](https://github.com/xiazeyu).
