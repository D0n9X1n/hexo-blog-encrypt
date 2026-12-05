# hexo-blog-encrypt

> Password-protect individual Hexo posts. Package v4.2.0 writes wire format 5 at build time; readers can unlock both new and older format 4 posts in the browser. No decryption server is required. Titles and abstracts remain public.

**[▶ Live demo](https://d0n9x1n.github.io/hexo-blog-encrypt/)**: every demo password is `hello`.

[![GitHub release](https://img.shields.io/github/v/release/D0n9X1n/hexo-blog-encrypt?include_prereleases&logo=github&label=release&color=brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/releases)
[![npm](https://img.shields.io/npm/v/hexo-blog-encrypt?logo=npm&color=brightgreen)](https://www.npmjs.com/package/hexo-blog-encrypt)
[![npm downloads](https://img.shields.io/npm/dm/hexo-blog-encrypt?logo=npm&label=downloads)](https://www.npmjs.com/package/hexo-blog-encrypt)
[![License](https://img.shields.io/npm/l/hexo-blog-encrypt?color=brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/LICENSE)
[![Tests](https://github.com/D0n9X1n/hexo-blog-encrypt/actions/workflows/test.yml/badge.svg?branch=master)](https://github.com/D0n9X1n/hexo-blog-encrypt/actions/workflows/test.yml)
[![Coverage](https://img.shields.io/badge/server%20coverage-100%25-brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Development)
[![Live Demo](https://img.shields.io/badge/demo-online-brightgreen?logo=github)](https://d0n9x1n.github.io/hexo-blog-encrypt/)
[![Node](https://img.shields.io/node/v/hexo-blog-encrypt?logo=node.js&color=brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/package.json)
[![Hexo](https://img.shields.io/npm/dependency-version/hexo-blog-encrypt/peer/hexo?logo=hexo&label=hexo)](https://hexo.io/)
[![Dependencies](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/package.json)
[![npm provenance](https://img.shields.io/badge/npm-provenance-blue?logo=npm)](https://www.npmjs.com/package/hexo-blog-encrypt#provenance)
[![GitHub stars](https://img.shields.io/github/stars/D0n9X1n/hexo-blog-encrypt?style=flat&logo=github)](https://github.com/D0n9X1n/hexo-blog-encrypt/stargazers)

English · [中文说明](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/ReadMe.zh.md) · [Wiki](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki) · [Releases](https://github.com/D0n9X1n/hexo-blog-encrypt/releases)

## Contents

- [Highlights](#highlights)
- [Live demo](#live-demo)
- [Install](#install)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Theme integration](#theme-integration)
- [Browser support](#browser-support)
- [Contributing](#contributing)
- [License](#license)

## Highlights

| | |
| --- | --- |
| **Authenticated encryption** | scrypt derives the base key by default. HKDF-SHA256 separates per-envelope encryption and commitment outputs; [AES-256-GCM](https://csrc.nist.gov/pubs/sp/800/38/d/final) authenticates the Padmé-padded body. |
| **No runtime dependencies** | Node.js [`crypto`](https://nodejs.org/api/crypto.html) at build time; bundled, strict-CSP-compatible JavaScript scrypt and [Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API) in the browser. |
| **Per-post keys** | Each post gets a random 32-byte salt by default. The 12-byte nonce is freshly randomized for every encryption. |
| **Front-matter or tag passwords** | Set `password:` on a post, or map tags to passwords in `_config.yml`. |
| **Eleven themes** | `default`, `blink`, `flip`, `shrink`, `surge`, `up`, `wave`, `xray`, `minimal`, `card`, `terminal`. Add your own by dropping in one HTML file. |
| **Scripts keep working** | Scripts inside a decrypted post run in document order. A `hexo-blog-decrypt` event fires when the post is revealed. |
| **Privacy by default** | The plugin never saves the reader’s password. It persists a derived key in the browser only if `autoSave` is enabled. |
| **Claude Code skill** | [`hexo-encrypt-toc`](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/skills/hexo-encrypt-toc/SKILL.md) fixes any theme's table of contents for encrypted posts without leaking headings. |
| **Tested** | 100% server line, branch and function coverage, plus Playwright end-to-end tests across every theme. |

## Live demo

Open the **[demo site](https://d0n9x1n.github.io/hexo-blog-encrypt/)**. All passwords are `hello`.

- [Theme gallery](https://d0n9x1n.github.io/hexo-blog-encrypt/tags/theme-demo/)
- [Decrypt callback](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/callback/)
- [Script loading order and cached keys](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/script-order/)

## Install

```bash
npm install --save hexo-blog-encrypt
```

Requires Node.js 18 or later and Hexo 5 or later. The package is published to
npm with [provenance](https://docs.npmjs.com/generating-provenance-statements)
and mirrored to GitHub Packages as `@d0n9x1n/hexo-blog-encrypt`.

## Quick start

Add a `password` to a post's front matter:

```markdown
---
title: Hello World
date: 2016-03-30 21:18:02
password: hello
---
```

Then rebuild and preview:

```bash
hexo clean && hexo generate && hexo server
```

The post body is replaced by a password form. Index pages show the `abstract`
text instead of the content.

## Configuration

Settings are resolved in this order:

**post front matter > `_config.yml` `encrypt:` block > built-in defaults**

A front-matter `password` takes precedence over a tag password.

### Front matter

```markdown
---
title: Hello World
tags:
- encryptAsDiary
date: 2016-03-30 21:12:21
password: mikemessi
abstract: Here's something encrypted, password is required to continue reading.
message: Hey, password is required here.
wrong_pass_message: Oh, this is an invalid password. Check and try again, please.
theme: xray
---
```

### Site-wide `_config.yml`

```yaml
encrypt: # hexo-blog-encrypt
  abstract: Here's something encrypted, password is required to continue reading.
  message: Hey, password is required here.
  wrong_pass_message: Oh, this is an invalid password. Check and try again, please.
  theme: default
  silent: false

  # Encrypt every post that carries one of these tags.
  tags:
  - {name: encryptAsDiary, password: passwordA}
  - {name: encryptAsTips, password: passwordB}

  # Show a visible "Decrypt" button next to the password field.
  # Default: true.
  decryptButton:
    show: true
    text: Decrypt

  # Remember this post's key on trusted devices. Default: false.
  autoSave: false

  # Keep the salt for a permalink across clean builds. Default: false.
  stableSalt: false

  kdf:
    algorithm: scrypt
    N: 32768
    r: 8
    p: 3
```

**Clean rebuilds.** On Cloudflare Pages, Vercel, Netlify or GitHub Actions, `stableSalt: true` can keep an `autoSave` entry usable across builds. If the permalink changes, the cache is invalidated. The nonce stays random for every encryption. The browser tries the cached key against the current envelope. If there is a commitment mismatch or AES-GCM authentication fails, the cache is cleared and the reader is prompted again.

**Saved keys.** `autoSave` stores a non-extractable CryptoKey in IndexedDB (`hexo-blog-encrypt` / `keys`): format 5 saves an HKDF base key; format 4 saves an AES-GCM key. Upgrading purges old raw keys from localStorage; previously remembered readers enter their password once. There is no raw-key fallback. Manual unlock still works when storage is blocked. Same-origin scripts can use a key without exporting it, so leave caching off on shared devices and load only scripts you trust.

After a cached unlock, use **Forget saved key**. Themes can also call `window.hexoBlogEncrypt.forget(target?)`, which defaults to the first post on the current page or accepts a nonempty storage id or connected post node. Its `Promise<boolean>` resolves to `true` only after the deletion transaction completes. Turning `autoSave` off clears the saved key for that post on the next visit.

### Option reference

| Option | Default | Description |
| --- | --- | --- |
| `password` | none | Encrypts the post. `""` disables encryption, including tag encryption. A matching tag entry without a password fails the build. |
| `password: { env: NAME }` | none | Reads the password from environment variable `NAME` at build time (front matter or `encrypt.tags[].password`). A missing or empty variable fails the build; the value is never logged or rendered. This keeps passwords out of config files, not out of plaintext Markdown you commit publicly. |
| `abstract` | `Here's something encrypted…` | Excerpt shown on index and archive pages. |
| `message` | `Hey, password is required here.` | Label of the password field. |
| `wrong_pass_message` | `Oh, this is an invalid password…` | Inline error after a failed attempt. |
| `theme` | `default` | One of the 11 bundled themes. Unknown names fall back to `default` with a warning. |
| `tags` | `[]` | `_config.yml` only. `{name, password}` pairs for tag encryption. |
| `decryptButton.show` / `.text` | `true` / `Decrypt` | Visible submit button and its label. |
| `autoSave` | `false` | Cache a non-extractable key in IndexedDB. |
| `stableSalt` | `false` | Derive the salt from the permalink so cached keys survive clean rebuilds. |
| `kdf.algorithm` | `scrypt` | Defaults to `N=32768, r=8, p=3`. [PBKDF2](https://www.rfc-editor.org/rfc/rfc8018) alternatives: `pbkdf2-sha256` (`iterations: 600000`) or `pbkdf2-sha512` (`iterations: 220000`). |
| `silent` | `false` | Suppress build-time info logs. Warnings and errors still print. |
| `wrong_hash_message` | `wrong_pass_message` | Deprecated alias. AES-GCM reports wrong passwords and tampering the same way. |
| `template` | none | Deprecated alias of `theme`. |

See [Configuration Reference](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Configuration-Reference) for algorithm inheritance, valid `kdf.N` / `r` / `p` combinations and `kdf.iterations` bounds.

Boolean options (`autoSave`, `stableSalt`, `silent`, `decryptButton.show`) must be `true` or `false`. Quoted `"true"`/`"false"` are accepted with a warning; any other value fails the build.

The default `abstract`, `message`, `wrong_pass_message` and `decryptButton.text` follow the post's `lang`/`language`, else the site `language`. `zh`, `zh-CN` and `zh-Hans` use Simplified Chinese; everything else uses English. Explicit values always win.

### Disable tag encryption for one post

Set an empty password in that post's front matter:

```markdown
---
title: Public post with an encrypted tag
tags:
    - A Tag should be encrypted
password: ""
---
```

## Theme integration

### After-decrypt event

The plugin dispatches `hexo-blog-decrypt` once on `window` after each post is
revealed. `event.detail.mode` is `manual` (password entered) or `cached`
(saved key), and `event.detail.element` is the revealed container (useful when
an index page shows several encrypted posts). Listen for it to re-run anything
that scans the post body:

```js
window.addEventListener('hexo-blog-decrypt', function (event) {
  // Reinitialize your theme's table of contents, syntax highlighting, etc.
  console.log('Decrypted:', event.detail.mode, event.detail.element);
});
```

### PJAX and SPA themes

The bundle initializes every encrypted post on the page once. It re-scans
automatically on `pjax:complete`, `pjax:success`, `swup:contentReplaced` and
`turbo:load` (dispatched on `document`). For other routers, call the idempotent
initializer after swapping content:

```js
window.hexoBlogEncrypt.init();          // whole document
window.hexoBlogEncrypt.init(container); // only a subtree
```

### Scripts inside encrypted posts

Scripts in a post run after it is decrypted. Since **4.0.3**, ordinary external
scripts load in document order before later inline scripts run, so
library-dependent code such as DPlayer initializes correctly. The decrypt event
waits until restored external scripts load, fail, or reach a **15-second
per-script deadline**. A timeout does not cancel a script; it can still execute
later. Existing `onload` and `onerror` handlers are preserved. Explicit `async`
scripts still load independently, and restored `defer` scripts do not recreate a
document parsing phase. Inline `type="module"` scripts and asynchronous work
inside scripts keep native scheduling and may finish after the decrypt event.

```markdown
<script>
  // Runs after this post is decrypted.
  console.log('Hello from an encrypted post');
</script>
```

### Table of contents

**Never render an encrypted post's `post.origin` into generated HTML.** It
holds plaintext for legacy Hexo integrations. A TOC hidden with
`display:none` still publishes its headings. Search, feed and sitemap
integrations must also exclude plaintext fields from encrypted posts.

Render a server-side TOC only for unencrypted posts:

```ejs
<% if (post.toc === true && !post.encrypt) { %>
  <div class="toc-article"><%- toc(post.content, {list_number: true}) %></div>
<% } %>
<%- post.content %>
```

For encrypted posts, build the TOC in the browser inside the
`hexo-blog-decrypt` handler from the revealed `#hexo-blog-encrypt` content.

#### Let Claude Code fix your theme

The [`hexo-encrypt-toc`](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/skills/hexo-encrypt-toc/SKILL.md) skill does this for any Hexo theme: it finds
the theme's TOC, removes plaintext sources, rebuilds the TOC after decryption,
and runs a leak check on the generated site. It is a single file. Save it as a
[Claude Code](https://claude.com/claude-code) skill:

```bash
mkdir -p ~/.claude/skills/hexo-encrypt-toc
curl -fsSL https://raw.githubusercontent.com/D0n9X1n/hexo-blog-encrypt/master/skills/hexo-encrypt-toc/SKILL.md \
  -o ~/.claude/skills/hexo-encrypt-toc/SKILL.md
```

Then, in your blog's directory, ask Claude Code to *"fix the TOC for encrypted
posts in my theme"* or run `/hexo-encrypt-toc`. Details:
[wiki: Encrypted TOC](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Encrypted-TOC).

### Encryption themes

Pick a theme per post with `theme:` in front matter, or for the whole site in
`_config.yml`. The eight classic names keep their original focus and filled
interactions; `minimal`, `card` and `terminal` are additional choices. Preview each one:

[default](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/default/) ·
[blink](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/blink/) ·
[flip](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/flip/) ·
[shrink](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/shrink/) ·
[surge](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/surge/) ·
[up](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/up/) ·
[wave](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/wave/) ·
[xray](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/xray/) ·
[minimal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/minimal/) ·
[card](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/card/) ·
[terminal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/terminal/)

To add a theme, see [Theme Authoring](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Theme-Authoring).

## Browser support

Decryption uses Web Crypto (`crypto.subtle`), which requires a **secure
context**: HTTPS or `http://localhost`.

CI exercises Playwright Chromium, Firefox and WebKit with Hexo 7, and Chromium with Hexo 8. These are engine tests, not a minimum-version guarantee for native Safari or tests on physical iOS devices.

HTML references `css/hbe.<hex10>.css` and `lib/hbe.<hex10>.js`, both with SHA-384 subresource integrity. The JS path distinguishes builds with and without a source map. Deploy HTML and assets together without rewriting their bytes. Integrity assumes trusted HTML; it cannot protect a page replaced by a hostile host.

On plain HTTP from a non-localhost host, `crypto.subtle` is `undefined`, so
decryption cannot run; the post shows an "open this page over HTTPS" message
instead of the wrong-password error. Always serve production sites over HTTPS.

## Contributing

Report suspected vulnerabilities privately using the [security policy](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/SECURITY.md), not in a public issue.

Issues and pull requests are welcome. Please read
[CONTRIBUTING.md](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/.github/CONTRIBUTING.md) and include reproduction steps,
logs and your configuration when reporting a bug.

- [Architecture](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Architecture)
- [Development](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Development)
- [Releasing](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Release-Process)
- [Themes](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Theme-Authoring)

## License

[MIT](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/LICENSE)

## Thanks

Collaborator: [xiazeyu](https://github.com/xiazeyu)
