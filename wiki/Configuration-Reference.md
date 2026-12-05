# Configuration Reference

[简体中文](Configuration-Reference-zh-CN)

Every option, default, type, and where it can be set.

## Where to set options

There are three places, in increasing precedence:

1. **Built-in defaults** (in `src/server/config.js#DEFAULTS`)
2. **Site config**: `_config.yml` → `encrypt:` block — applies to every encrypted post
3. **Post front matter** — overrides site config for that one post

`decryptButton` merges by field. Arrays such as `encrypt.tags` are replaced; KDF cost inheritance depends on the algorithm (see below).

## All options

### Required

| Key | Type | Where | Notes |
|---|---|---|---|
| `password` | literal or `{ env: NAME }` | front matter or `tags[].password` | An empty string disables encryption for that post. Environment variables are read at build time; a missing or empty variable fails the build. |

### Display

| Key | Type | Default | Notes |
|---|---|---|---|
| `abstract` | string | `Here's something encrypted, password is required to continue reading.` | Public excerpt for indexes and archives, not an extract of the body. |
| `message` | string | `Hey, password is required here.` | Shown next to the password field. |
| `theme` | string | `default` | One of: `default`, `blink`, `flip`, `shrink`, `surge`, `up`, `wave`, `xray`, `minimal`, `card`, `terminal`. See [Themes](Themes). |
| `wrong_pass_message` | string | `Oh, this is an invalid password. Check and try again, please.` | Inline error shown when decryption fails (wrong password, commitment mismatch and GCM authentication failure use the same message). |

### Decrypt button (v4)

```yaml
decryptButton:
  show: true        # boolean
  text: 'Decrypt'   # string
```

| Key | Type | Default | Notes |
|---|---|---|---|
| `decryptButton.show` | boolean | `true` | Render a clickable Decrypt button next to the password field. Set `false` to keep only Enter-to-submit. |
| `decryptButton.text` | string | `'Decrypt'` | Button label. Set to your localized term. |

All shipped themes honor both options.

### autoSave (v4)

```yaml
autoSave: false     # boolean
```

| Key | Type | Default | Notes |
|---|---|---|---|
| `autoSave` | boolean | `false` | Cache a non-extractable CryptoKey per post in IndexedDB, never the password or body. Leave this off on shared devices. See [Security Model](Security-Model). |

### stableSalt (v4.0.2+)

```yaml
stableSalt: false   # boolean
```

| Key | Type | Default | Notes |
|---|---|---|---|
| `stableSalt` | boolean | `false` | Derive the salt from a nonempty permalink instead of choosing it randomly, so `autoSave` can survive clean rebuilds. A permalink change invalidates the cache. Each encryption still uses a fresh random nonce; the current envelope is always authenticated. |

### KDF (v4)

```yaml
kdf:
  algorithm: scrypt
  N: 32768
  r: 8
  p: 3
```

| `kdf.algorithm` | Default cost | Valid range (inclusive integers) |
| --- | --- | --- |
| `scrypt` (default) | `N=32768, r=8, p=3` | `N` is a power of two from 8192–262144; `r` is 1–32 and `p` is 1–16. |
| `pbkdf2-sha256` | `iterations: 600000` | 100000–10000000 |
| `pbkdf2-sha512` | `iterations: 220000` | 100000–10000000 |

All three scrypt constraints must also hold: `log2(N) < 16*r`, `128*r*N ≤ 128 MiB`, and `N*r*p ≤ 1048576`. Out-of-range or mixed-family costs fail the build. Costs below the selected PBKDF2 preset warn, as does scrypt with `r < 8` or `N*r*p < 655360`.

The plugin resolves site and then post `kdf` settings. Staying with the same algorithm inherits unspecified costs; switching starts from the new algorithm's preset. Without `algorithm`, bare `iterations` retains the inherited PBKDF2 hash or selects SHA-256 when switching from scrypt. Supplying `N`, `r` or `p` selects scrypt.

### Logging

| Key | Type | Default | Notes |
|---|---|---|---|
| `silent` | boolean | `false` | Suppress build-time info logs; warnings and errors remain visible. |

### Tag registry

```yaml
tags:
  - { name: diary, password: 'diary-secret' }
  - { name: drafts, password: 'draft-secret' }
```

| Key | Type | Default | Notes |
|---|---|---|---|
| `tags` | array of `{name, password}` | `[]` | Site-config-only. Posts whose `tags:` include any registry name are encrypted with that registry password — no need to set `password:` in front matter. See [Tag-Based Encryption](Tag-Based-Encryption). |

### Deprecated

| Key | Status | Notes |
|---|---|---|
| `wrong_hash_message` | Deprecated, still accepted in v4.2.0 | Use `wrong_pass_message`. This deprecated alias defaults to the resolved password error. Setting it warns; the reader does not show a separate tampering message. |
| `template` | Deprecated, still accepted in v4.2.0 | Old name for `theme`. |

## Worked examples

### Minimal (site-wide defaults, per-post passwords)

```yaml
# _config.yml
encrypt:
  theme: default
```

```markdown
---
title: Locked
date: 2024-01-01
password: hello
---
```

### Localized + custom button + slow KDF

```yaml
# _config.yml
encrypt:
  abstract: 'この投稿は暗号化されています。'
  message: 'パスワードを入力してください。'
  wrong_pass_message: 'パスワードが間違っています。'
  theme: wave
  decryptButton:
    show: true
    text: '復号'
  kdf:
    algorithm: pbkdf2-sha256
    iterations: 1000000
```

### Per-post override of one site default

```markdown
---
title: This One Uses xray
date: 2024-01-01
password: hello
theme: xray
decryptButton:
  show: false
---
```

The site uses `theme: default` everywhere, this post uses `theme: xray` and hides the button.

### autoSave only on certain posts

```yaml
# _config.yml — autoSave OFF site-wide
encrypt:
  theme: default
```

```markdown
---
title: Long Reading List (autosaved so reloads stay decrypted)
date: 2024-01-01
password: hello
autoSave: true
---
```

## Resolution rules in detail

For each post the plugin computes:

```
DEFAULTS
  + _config.yml: encrypt
  + post front matter (highest precedence)
= effective config for this post
```

Selected keys (the allow-list) are: `password`, `abstract`, `message`, `theme`, `template`, `wrong_pass_message`, `wrong_hash_message`, `silent`, `autoSave`, `stableSalt`, `decryptButton`, `kdf`, plus `tags` from the site config only. The filter runs for a nonempty post password or a matching tag, not for a site-wide password alone.

Anything else in front matter is **ignored** by this plugin (Hexo's other filters still see it).

## Source of truth

The defaults above mirror `src/server/config.js#DEFAULTS`. If they ever drift, that file wins — please file an issue.
