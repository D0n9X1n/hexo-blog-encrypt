# hexo-blog-encrypt

[简体中文](Home-zh-CN)

> Encrypt individual Hexo blog posts at build time. Readers enter a password and decrypt client-side via the Web Crypto API. No decryption server. Titles and abstracts remain public.

[**🔗 Live demo**](https://d0n9x1n.github.io/hexo-blog-encrypt/) · [**📦 npm**](https://www.npmjs.com/package/hexo-blog-encrypt) · [**📝 Source**](https://github.com/D0n9X1n/hexo-blog-encrypt) · [**📋 Releases**](https://github.com/D0n9X1n/hexo-blog-encrypt/releases)

---

## What you get in v4.2.0

| | |
|---|---|
| **Crypto** | Writes format 5 with scrypt by default, HKDF-SHA256 and AES-256-GCM. Older format 4 posts still unlock. |
| **Per-post salt + nonce** | By default each build picks a fresh 32-byte salt. The 12-byte nonce is always freshly randomized. |
| **11 themes** | `default`, `blink`, `flip`, `shrink`, `surge`, `up`, `wave`, `xray`, `minimal`, `card`, `terminal` — see the [Themes gallery](Themes). |
| **Optional Decrypt button** | Visible click-to-decrypt button alongside the password field. Configurable label. |
| **Optional `autoSave`** | Off by default. Saves a non-extractable key in IndexedDB so reloads can skip the prompt on a trusted device. |
| **Optional `stableSalt`** | Off by default. Derives the salt from the post permalink so it stays stable across clean rebuilds — keeps `autoSave` caches valid on Cloudflare Pages / Vercel / Netlify / GitHub Actions. Nonce stays random. See [Security Model](Security-Model#deterministic-salt-stablesalt-opt-in). |
| **Tag-based encryption** | Define a `{name, password}` registry in `_config.yml`; matching post tags get encrypted with the registry password. |
| **Decryption callback** | `window.addEventListener('hexo-blog-decrypt', fn)` — re-init MathJax / hljs / TOC / etc. after the post reveals. |
| **Claude Code skill** | [`hexo-encrypt-toc`](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/skills/hexo-encrypt-toc/SKILL.md) lets Claude Code fix any theme's table of contents for encrypted posts without leaking headings. See [Encrypted TOC](Encrypted-TOC). |
| **Tested** | Playwright exercises all 11 themes on Chromium, Firefox and WebKit with Hexo 7, and on Chromium with Hexo 8. The server suite has a 100% coverage gate (plain tests on Node 18). |

---

## Find a guide

Start with [Getting Started](Getting-Started) to lock your first post. The sidebar (`_Sidebar.md`) uses the same three groups as this index.

### User guide

- [Getting Started](Getting-Started) — install the plugin, encrypt a post and verify the generated site.
- [Configuration Reference](Configuration-Reference) — look up an option or default.
- [Tag-Based Encryption](Tag-Based-Encryption) — protect a group of posts with one rule.
- [Themes](Themes) — try all 11 password prompts.
- [Callbacks & MathJax](Callbacks-and-MathJax) — reinitialize scripts after the post opens.
- [Encrypted TOC](Encrypted-TOC) — build a table of contents without publishing private headings.
- [Troubleshooting](Troubleshooting) — diagnose a failed unlock or a stale asset.
- [FAQ](FAQ) — answers to common setup and hosting questions.

### How the plugin works

- [Architecture](Architecture) — follow a post from the Hexo build to the browser.
- [Security Model](Security-Model) — see what is protected, what stays public and when a saved key can be used.
- [Browser Support](Browser-Support) — check HTTPS, Web Crypto and tested engines.

### Build and contribute

- [Development](Development) — set up a checkout and run the tests.
- [Theme Authoring](Theme-Authoring) — write a compatible password prompt.
- [Release Process](Release-Process) — verify and publish a tagged release.
- [Wiki Publication](Wiki-Publication) — edit bilingual pages and publish the sidebar.

## 60-second taste

```yaml
# _config.yml
encrypt:
  abstract: 'This post is locked.'
  message: 'Password required.'
  theme: default
```

```markdown
---
title: My Diary
date: 2024-01-01
password: hello
---

Only the holder of the password "hello" can read this.

<!-- more -->

The secret is...
```

```bash
hexo clean && hexo generate
```

Open the post → prompt appears → type `hello` → click **Decrypt** → content reveals.

---

## License

MIT. See [LICENSE](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/LICENSE).
