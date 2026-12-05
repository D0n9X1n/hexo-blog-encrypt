# 配置参考

[English](Configuration-Reference)

所有选项的默认值, 类型以及可设置的位置.

## 在哪里设置选项

共有三处, 优先级依次升高:

1. **内置默认值** (位于 `src/server/config.js#DEFAULTS`)
2. **站点配置**: `_config.yml` → `encrypt:` 块, 作用于所有加密文章
3. **文章信息头**: 只对该篇文章覆盖站点配置

`decryptButton` 按字段合并。数组（如 `encrypt.tags`）整体替换；KDF 成本参数按算法继承（见下文）。

## 全部选项

### 必填

| 键 | 类型 | 位置 | 说明 |
|---|---|---|---|
| `password` | 字面值或 `{ env: NAME }` | 文章信息头或 `tags[].password` | 空字符串禁用该文章的加密。环境变量在构建时读取，缺失或为空会导致构建失败。 |

### 显示

| 键 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `abstract` | string | `Here's something encrypted, password is required to continue reading.` | 首页和归档页的公开摘要，而非正文开头。 |
| `message` | string | `Hey, password is required here.` | 显示在密码输入框旁边. |
| `theme` | string | `default` | 可选值: `default`, `blink`, `flip`, `shrink`, `surge`, `up`, `wave`, `xray`, `minimal`, `card`, `terminal`. 参见 [主题](Themes-zh-CN). |
| `wrong_pass_message` | string | `Oh, this is an invalid password. Check and try again, please.` | 解密失败时显示的行内错误 (密码错误、承诺值不匹配和 GCM 认证失败均使用同一提示). |

### 解密按钮 (v4)

```yaml
decryptButton:
  show: true        # boolean
  text: 'Decrypt'   # string
```

| 键 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `decryptButton.show` | boolean | `true` | 在密码输入框旁渲染一个可点击的解密按钮. 设为 `false` 则只保留回车提交. |
| `decryptButton.text` | string | `'Decrypt'` | 按钮文字. 可设为本地化用语. |

所有内置主题都支持这两个选项。

### autoSave (v4)

```yaml
autoSave: false     # boolean
```

| 键 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `autoSave` | boolean | `false` | 在 IndexedDB 中按文章缓存不可导出的 CryptoKey（不保存密码或明文）。共享设备请保持关闭。见[安全模型](Security-Model-zh-CN)。 |

### stableSalt (v4.0.2+)

```yaml
stableSalt: false   # boolean
```

| 键 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `stableSalt` | boolean | `false` | 按非空 permalink 派生 salt，而不是随机生成，使 `autoSave` 能在干净重建后继续解锁。permalink 改变会使缓存失效。每次加密仍使用新随机 nonce，并验证当前信封。 |

### KDF (v4)

```yaml
kdf:
  algorithm: scrypt
  N: 32768
  r: 8
  p: 3
```

| `kdf.algorithm` | 默认成本 | 有效范围（均为整数，含端点） |
| --- | --- | --- |
| `scrypt`（默认） | `N=32768, r=8, p=3` | `N` 为 8192–262144 的二次幂；`r` 为 1–32，`p` 为 1–16。 |
| `pbkdf2-sha256` | `iterations: 600000` | 100000–10000000 |
| `pbkdf2-sha512` | `iterations: 220000` | 100000–10000000 |

scrypt 还须同时满足 `log2(N) < 16*r`、`128*r*N ≤ 128 MiB` 和 `N*r*p ≤ 1048576`。越界或混用两种算法的参数会导致构建失败。低于所选 PBKDF2 预设值，或 scrypt 的 `r < 8` 或 `N*r*p < 655360`，都会触发成本警告。

插件依次解析站点和文章的 `kdf`。算法不变时继承未覆盖的成本；切换算法时从新算法的预设值开始。未指定 `algorithm` 时，只写 `iterations` 会沿用已有 PBKDF2 哈希，若原为 scrypt 则改用 SHA-256。指定 `N`、`r` 或 `p` 则选择 scrypt。

### 日志

| 键 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `silent` | boolean | `false` | 屏蔽构建时的信息日志，仍显示警告和错误。 |

### 标签注册表

```yaml
tags:
  - { name: diary, password: 'diary-secret' }
  - { name: drafts, password: 'draft-secret' }
```

| 键 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `tags` | `{name, password}` 数组 | `[]` | 仅限站点配置. 文章的 `tags:` 中包含任一注册表名称时, 会用该注册表密码加密, 无需在文章信息头中设置 `password:`. 参见 [按标签加密](Tag-Based-Encryption-zh-CN). |

### 已弃用

| 键 | 状态 | 说明 |
|---|---|---|
| `wrong_hash_message` | v4.2.0 中仍支持，已弃用 | 请改用 `wrong_pass_message`。该别名默认跟随最终的密码错误提示；显式设置会触发警告，不会单独显示篡改提示。 |
| `template` | v4.2.0 中仍支持，已弃用 | `theme` 的旧名称。 |

## 示例

### 最简配置 (全站默认值, 按文章设置密码)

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

### 本地化 + 自定义按钮 + 慢速 KDF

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

### 单篇文章覆盖某个站点默认值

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

全站都使用 `theme: default`, 这篇文章使用 `theme: xray` 并隐藏按钮.

### 只在部分文章开启 autoSave

```yaml
# _config.yml — 全站关闭 autoSave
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

## 解析规则详解

插件为每篇文章计算:

```
DEFAULTS
  + _config.yml: encrypt
  + 文章信息头（优先级最高）
= effective config for this post
```

选定的键 (允许列表) 为: `password`, `abstract`, `message`, `theme`, `template`, `wrong_pass_message`, `wrong_hash_message`, `silent`, `autoSave`, `stableSalt`, `decryptButton`, `kdf`, 以及仅来自站点配置的 `tags`。过滤器只在文章有非空密码或匹配标签时加密，仅设置全站密码不会触发加密。

文章信息头中的其它字段都会被本插件**忽略** (Hexo 的其它过滤器仍能看到它们).

## 以源码为准

上述默认值与 `src/server/config.js#DEFAULTS` 一致. 如果两者不一致, 以该文件为准, 请提交 issue.
