# hexo-blog-encrypt

> 为单篇 Hexo 文章设置密码。包 v4.2.0 在构建时写入格式 5；浏览器可以用密码解锁格式 5 和旧格式 4 的文章。无需解密服务器，标题和摘要仍然公开。

**[▶ 在线演示](https://d0n9x1n.github.io/hexo-blog-encrypt/)**: 所有演示密码都是 `hello`.

[![GitHub release](https://img.shields.io/github/v/release/D0n9X1n/hexo-blog-encrypt?include_prereleases&logo=github&label=release&color=brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/releases)
[![npm](https://img.shields.io/npm/v/hexo-blog-encrypt?logo=npm&color=brightgreen)](https://www.npmjs.com/package/hexo-blog-encrypt)
[![npm downloads](https://img.shields.io/npm/dm/hexo-blog-encrypt?logo=npm&label=downloads)](https://www.npmjs.com/package/hexo-blog-encrypt)
[![License](https://img.shields.io/npm/l/hexo-blog-encrypt?color=brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/LICENSE)
[![Tests](https://github.com/D0n9X1n/hexo-blog-encrypt/actions/workflows/test.yml/badge.svg?branch=master)](https://github.com/D0n9X1n/hexo-blog-encrypt/actions/workflows/test.yml)
[![Coverage](https://img.shields.io/badge/server%20coverage-100%25-brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Development-zh-CN)
[![Live Demo](https://img.shields.io/badge/demo-online-brightgreen?logo=github)](https://d0n9x1n.github.io/hexo-blog-encrypt/)
[![Node](https://img.shields.io/node/v/hexo-blog-encrypt?logo=node.js&color=brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/package.json)
[![Hexo](https://img.shields.io/npm/dependency-version/hexo-blog-encrypt/peer/hexo?logo=hexo&label=hexo)](https://hexo.io/)
[![Dependencies](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/package.json)
[![npm provenance](https://img.shields.io/badge/npm-provenance-blue?logo=npm)](https://www.npmjs.com/package/hexo-blog-encrypt#provenance)
[![GitHub stars](https://img.shields.io/github/stars/D0n9X1n/hexo-blog-encrypt?style=flat&logo=github)](https://github.com/D0n9X1n/hexo-blog-encrypt/stargazers)

[English](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/ReadMe.md) · 中文说明 · [Wiki](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki) · [Releases](https://github.com/D0n9X1n/hexo-blog-encrypt/releases)

## 目录

- [主要特性](#主要特性)
- [在线演示](#在线演示)
- [安装](#安装)
- [快速开始](#快速开始)
- [配置](#配置)
- [主题集成](#主题集成)
- [浏览器支持](#浏览器支持)
- [参与贡献](#参与贡献)
- [许可](#许可)

## 主要特性

| | |
| --- | --- |
| **认证加密** | 默认用 scrypt 派生基础密钥，HKDF-SHA256 为每个信封分别生成加密密钥和承诺值。[AES-256-GCM](https://csrc.nist.gov/pubs/sp/800/38/d/final) 认证经 Padmé 填充的正文。 |
| **运行时无依赖** | 构建时使用 Node.js [`crypto`](https://nodejs.org/api/crypto.html)，浏览器使用随包提供的 JavaScript scrypt 和 [Web Crypto](https://developer.mozilla.org/zh-CN/docs/Web/API/Web_Crypto_API)，兼容严格 CSP。 |
| **每篇文章独立密钥** | 默认每篇文章使用随机的 32 字节 salt；每次加密均生成新的 12 字节随机 nonce。 |
| **文章密码或标签密码** | 在文章信息头写 `password:`, 或在 `_config.yml` 中为标签配置密码. |
| **11 个主题** | `default`, `blink`, `flip`, `shrink`, `surge`, `up`, `wave`, `xray`, `minimal`, `card`, `terminal`. 放入一个 HTML 文件即可新增主题. |
| **脚本照常运行** | 解密后文章中的脚本按文档顺序执行. 文章显示后触发 `hexo-blog-decrypt` 事件. |
| **默认保护隐私** | 插件不保存读者的密码。只有启用 `autoSave` 时才会在浏览器中保存派生密钥。 |
| **Claude Code skill** | [`hexo-encrypt-toc`](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/skills/hexo-encrypt-toc/SKILL.md) 为任意主题修复加密文章的目录, 且不泄露标题. |
| **完整测试** | 服务端 100% 行 / 分支 / 函数覆盖, 并用 Playwright 对每个主题做端到端测试. |

## 在线演示

打开 **[演示站点](https://d0n9x1n.github.io/hexo-blog-encrypt/)**, 所有密码都是 `hello`.

- [主题展示](https://d0n9x1n.github.io/hexo-blog-encrypt/tags/theme-demo/)
- [解密回调](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/callback/)
- [脚本加载顺序与缓存密钥](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/script-order/)

## 安装

```bash
npm install --save hexo-blog-encrypt
```

需要 Node.js 18 及以上, Hexo 5 及以上. npm 包带有
[provenance](https://docs.npmjs.com/generating-provenance-statements) 证明,
并镜像发布到 GitHub Packages (`@d0n9x1n/hexo-blog-encrypt`).

## 快速开始

在文章信息头中加入 `password`:

```markdown
---
title: Hello World
date: 2016-03-30 21:18:02
password: hello
---
```

然后重新生成并预览:

```bash
hexo clean && hexo generate && hexo server
```

文章正文会被替换为密码输入框. 首页等列表页显示 `abstract` 文本, 而不是正文.

## 配置

配置按以下顺序生效:

**文章信息头 > `_config.yml` 中的 `encrypt:` > 内置默认值**

文章信息头中的 `password` 优先于标签密码.

### 文章信息头

```markdown
---
title: Hello World
tags:
- 作为日记加密
date: 2016-03-30 21:12:21
password: mikemessi
abstract: 有东西被加密了, 请输入密码查看.
message: 您好, 这里需要密码.
wrong_pass_message: 抱歉, 这个密码看着不太对, 请再试试.
theme: xray
---
```

### 全站 `_config.yml`

```yaml
encrypt: # hexo-blog-encrypt
  abstract: 有东西被加密了, 请输入密码查看.
  message: 您好, 这里需要密码.
  wrong_pass_message: 抱歉, 这个密码看着不太对, 请再试试.
  theme: default
  silent: false

  # 加密所有带有以下标签的文章.
  tags:
  - {name: 作为日记加密, password: 密码A}
  - {name: 作为提示加密, password: 密码B}

  # 在密码框旁显示 "解密" 按钮. 默认: true.
  decryptButton:
    show: true
    text: 解密

  # 在可信设备上记住此文章的密钥。默认: false。
  autoSave: false

  # 让同一 permalink 的 salt 在干净重建后保持不变。默认: false。
  stableSalt: false

  kdf:
    algorithm: scrypt
    N: 32768
    r: 8
    p: 3
```

**干净重建。** 在 Cloudflare Pages、Vercel、Netlify 或 GitHub Actions 上部署时，`stableSalt: true` 可以让 `autoSave` 缓存跨构建生效。permalink 改变会使原缓存失效。每次加密的 nonce 仍然随机。浏览器用缓存密钥解锁当前信封；承诺值不匹配或 AES-GCM 认证失败时会清除缓存，提示重新输入密码。

**已保存的密钥。** `autoSave` 在 IndexedDB（`hexo-blog-encrypt` / `keys`）保存不可导出的 CryptoKey：格式 5 保存 HKDF 基础密钥，格式 4 保存 AES-GCM 密钥。升级会清除旧版 localStorage 中的原始密钥；之前自动解锁的读者需重新输入一次密码。没有原始密钥回退；存储不可用时仍可手动解锁。同源脚本无需导出即可使用密钥，所以请在共享设备上保持关闭，并只加载可信脚本。

通过缓存解锁后可点击“忘记已保存的密钥”。主题也可以调用 `window.hexoBlogEncrypt.forget(target?)`；默认清除当前页面第一篇文章的密钥，也可传入非空存储 id 或仍连接在文档中的文章节点。返回的 `Promise<boolean>` 只有在删除事务完成后才为 `true`。关闭 `autoSave` 会在下次访问时清除该文章的缓存。

### 配置项一览

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `password` | 无 | 加密该文章. `""` 表示不加密, 包括不使用标签加密. 匹配到的标签条目若没有密码, 构建会失败. |
| `password: { env: NAME }` | 无 | 构建时从环境变量 `NAME` 读取密码 (可用于文章信息头或 `encrypt.tags[].password`). 变量缺失或为空时构建失败; 密码值不会被打印或渲染. 这只能让密码不出现在配置文件中, 不能保护公开提交的明文 Markdown. |
| `abstract` | `Here's something encrypted…` | 首页和归档页显示的摘要. |
| `message` | `Hey, password is required here.` | 密码输入框的提示文字. |
| `wrong_pass_message` | `Oh, this is an invalid password…` | 密码错误时的行内提示. |
| `theme` | `default` | 11 个内置主题之一. 未知名称会回退到 `default` 并打印 warning. |
| `tags` | `[]` | 仅限 `_config.yml`. 标签加密使用的 `{name, password}` 列表. |
| `decryptButton.show` / `.text` | `true` / `Decrypt` | 是否显示解密按钮及其文字. |
| `autoSave` | `false` | 将不可导出的密钥缓存到 IndexedDB。 |
| `stableSalt` | `false` | 由 permalink 派生 salt, 让缓存密钥在 clean build 后仍然有效. |
| `kdf.algorithm` | `scrypt` | 默认 `N=32768, r=8, p=3`。[PBKDF2](https://www.rfc-editor.org/rfc/rfc8018) 可选 `pbkdf2-sha256`（默认 `iterations: 600000`）或 `pbkdf2-sha512`（默认 `iterations: 220000`）。 |
| `silent` | `false` | 隐藏构建时的 info 日志. warning 和 error 仍会输出. |
| `wrong_hash_message` | `wrong_pass_message` | 已废弃的别名. AES-GCM 对错误密码和篡改给出同样的结果. |
| `template` | 无 | `theme` 的已废弃别名. |

算法切换、有效的 `kdf.N` / `r` / `p` 组合和 `kdf.iterations` 范围见[配置参考](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Configuration-Reference-zh-CN)。

布尔配置项 (`autoSave`、`stableSalt`、`silent`、`decryptButton.show`) 必须是 `true` 或 `false`. 带引号的 `"true"`/`"false"` 会被接受并打印 warning; 其他值会使构建失败.

`abstract`、`message`、`wrong_pass_message` 和 `decryptButton.text` 的默认值跟随文章的 `lang`/`language`, 否则跟随站点 `language`. `zh`、`zh-CN` 和 `zh-Hans` 使用简体中文, 其他语言使用英文. 显式配置始终优先.

### 对单篇文章禁用标签加密

在该文章的信息头中设置空密码:

```markdown
---
title: 带有加密标签的公开文章
tags:
    - A Tag should be encrypted
password: ""
---
```

## 主题集成

### 解密后事件

每篇文章显示后, 插件会在 `window` 上触发一次 `hexo-blog-decrypt`.
`event.detail.mode` 为 `manual` (输入密码) 或 `cached` (已缓存的密钥),
`event.detail.element` 是显示出的容器 (首页同时展示多篇加密文章时可用来区分).
监听它来重新执行需要扫描正文的代码:

```js
window.addEventListener('hexo-blog-decrypt', function (event) {
  // 重新初始化主题的目录、代码高亮等.
  console.log('Decrypted:', event.detail.mode, event.detail.element);
});
```

### PJAX 与单页应用主题

脚本会初始化页面上的每一篇加密文章, 且每篇只初始化一次. 在 `document` 上触发
`pjax:complete`, `pjax:success`, `swup:contentReplaced` 或 `turbo:load` 时会自动
重新扫描. 其他路由方案可在替换内容后调用幂等的初始化函数:

```js
window.hexoBlogEncrypt.init();          // 整个文档
window.hexoBlogEncrypt.init(container); // 仅某个子树
```

### 加密文章中的脚本

文章中的脚本会在解密后执行. 自 **4.0.3** 起, 普通外部脚本会按文档顺序加载,
再执行其后的内联脚本, 因此 DPlayer 等依赖库的代码可以正确初始化. 解密事件会等待
恢复的外部脚本加载完成、加载失败或达到 **每个脚本 15 秒** 的期限. 超时不会取消
脚本, 它之后仍可能执行. 原有的 `onload` / `onerror` 处理函数会被保留. 显式
`async` 的脚本仍独立加载, 恢复的 `defer` 脚本不会重建文档解析阶段. 内联
`type="module"` 脚本及脚本中的异步任务保留原生调度, 可能在解密事件之后才完成.

```markdown
<script>
  // 文章解密后执行.
  console.log('Hello from an encrypted post');
</script>
```

### 目录 (TOC)

**不要把加密文章的 `post.origin` 渲染到生成的 HTML 中.** 它保存的是为旧版 Hexo
集成保留的明文. 用 `display:none` 隐藏的 TOC 仍然会公开标题. 搜索、订阅和站点地图
插件也必须排除加密文章的明文字段.

只为未加密文章生成服务端 TOC:

```ejs
<% if (post.toc === true && !post.encrypt) { %>
  <div class="toc-article"><%- toc(post.content, {list_number: true}) %></div>
<% } %>
<%- post.content %>
```

对加密文章, 在 `hexo-blog-decrypt` 回调中根据解密后的 `#hexo-blog-encrypt`
内容在浏览器端生成目录.

#### 让 Claude Code 修复你的主题

[`hexo-encrypt-toc`](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/skills/hexo-encrypt-toc/SKILL.md) skill 适用于任意 Hexo 主题: 找到主题的目录实现,
移除明文来源, 在解密后重建目录, 并对生成的站点做泄露检查. 它只是一个文件,
保存为 [Claude Code](https://claude.com/claude-code) skill 即可:

```bash
mkdir -p ~/.claude/skills/hexo-encrypt-toc
curl -fsSL https://raw.githubusercontent.com/D0n9X1n/hexo-blog-encrypt/master/skills/hexo-encrypt-toc/SKILL.md \
  -o ~/.claude/skills/hexo-encrypt-toc/SKILL.md
```

然后在博客目录中让 Claude Code *"修复我主题中加密文章的目录"*, 或运行
`/hexo-encrypt-toc`. 详见 [wiki: Encrypted TOC](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Encrypted-TOC-zh-CN)。

### 加密主题

通过文章信息头的 `theme:` 为单篇文章选择主题, 或在 `_config.yml` 中为全站设置.
八个经典主题沿用原来的名称，并保留获得焦点和已填写时的交互效果；另可选择 `minimal`、`card` 和 `terminal`。在线预览:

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

新增主题请参阅 [主题开发](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Theme-Authoring-zh-CN).

## 浏览器支持

解密使用 Web Crypto (`crypto.subtle`), 需要 **安全上下文**: HTTPS 或
`http://localhost`.

CI 在 Hexo 7 上使用 Playwright Chromium、Firefox 和 WebKit，在 Hexo 8 上使用 Chromium。这些是浏览器引擎测试，不代表原生 Safari 最低版本或真实 iOS 设备的验证结果。

HTML 引用的 `css/hbe.<hex10>.css` 和 `lib/hbe.<hex10>.js` 都带有 SHA-384 子资源完整性校验。JS 路径区分有无 source map 的版本。请同时部署 HTML 和对应资源，不要改写输出的字节。校验以可信 HTML 为前提，不能保护被恶意主机替换的页面。

在非 localhost 的纯 HTTP 站点上, `crypto.subtle` 为 `undefined`, 无法解密;
文章会提示 "请通过 HTTPS 打开此页面", 而不是显示密码错误.
生产环境请始终使用 HTTPS.

## 参与贡献

疑似安全漏洞请按[安全策略](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/SECURITY.md)私下报告，不要在公开 issue 中披露。

欢迎提交 issue 和 pull request. 请先阅读
[CONTRIBUTING.md](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/.github/CONTRIBUTING.md). 报告 bug 时请附上复现步骤、日志和
配置, 信息不完整的 issue 可能会被关闭.

- [架构](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Architecture-zh-CN)
- [开发](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Development-zh-CN)
- [发布](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Release-Process-zh-CN)
- [主题](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Theme-Authoring-zh-CN)

## 许可

[MIT](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/LICENSE)

## 感谢

协作者: [xiazeyu](https://github.com/xiazeyu)
