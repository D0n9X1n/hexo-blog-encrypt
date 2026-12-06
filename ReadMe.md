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

For example, set `theme: wave` at the top of a post to change the password prompt. Every theme unlocks the same way. [Try the theme gallery](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/themes/) (password: `hello`).

[blink](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/blink/) · [card](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/card/) · [default](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/default/) · [flip](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/flip/) · [minimal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/minimal/) · [shrink](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/shrink/) · [surge](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/surge/) · [terminal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/terminal/) · [up](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/up/) · [wave](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/wave/) · [xray](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/xray/)

## Before you deploy

```sh
npx hexo clean && npx hexo generate
```

Upload the whole `public/` folder. Use HTTPS for the live site (for example, `https://blog.example.com/`). For local previews, `http://localhost:4000/` also works. A public HTTP site cannot unlock posts.

On shared computers, leave `autoSave: false` (the default). Turning it on saves this post’s unlock key, not your password, on that device.

Trouble opening an old post after an upgrade? See [What are format 4 and format 5?](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/FAQ#what-are-format-4-and-format-5).

**[Browse the wiki](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki)** · [Configuration](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Configuration-Reference) · [Create a theme](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Theme-Authoring) · [Troubleshooting](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Troubleshooting)

[Contribute](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/.github/CONTRIBUTING.md) · [Report a vulnerability privately](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/SECURITY.md) · [MIT license](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/LICENSE) · Thanks to [xiazeyu](https://github.com/xiazeyu).
