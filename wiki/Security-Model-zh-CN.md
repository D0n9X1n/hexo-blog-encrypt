# 安全模型

[English](Security-Model)

用直白的话说明 `hexo-blog-encrypt` 设计上能防什么、不能防什么。

## 简要结论

| | |
|---|---|
| **设计目标** | 对公开站点的被动读者隐藏特定文章的*内容*。 |
| **不在设计范围内** | 防御能在读者设备上运行代码、对连接进行中间人 (MITM) 攻击或胁迫你的蓄意攻击者。 |
| **加密强度** | 格式 5 默认采用内存密集型密码派生算法和 AES-256-GCM。它们不能保护弱密码，也不能抵御已被控制的主机。 |

## 受保护的内容

### 文章正文
执行 `hexo generate` 后，插件用加密信封和密码表单替换渲染后的正文。源文件仍包含明文；也要检查其他生成器的输出（见下文）。

### 篡改
浏览器先验证密钥承诺值和 AES-GCM 标签，再显示正文。密文被修改和密码错误都会显示 `wrong_pass_message`。这只验证信封，不验证外围 HTML。

### 跨文章重放
每篇文章独立的 salt 和 nonce 意味着:
- 两篇使用相同密码加密的文章会生成**不同的**密文。
- 即使两篇文章使用相同密码, 知道文章 A 的明文也无助于解密文章 B。

### 构建时的机密
`_config.yml` 中的 `tags[].password` 值**永远不会出现在发布的 HTML 中**。它们只在 `hexo generate` 期间用于派生密钥。

## 不受保护的内容

### 你的密码
任何人都能下载信封并离线猜测密码，不受尝试次数限制。KDF 提高了每次猜测的成本，但不能让短密码或重复使用的密码变得安全。

### 页面外围信息
标题、日期、标签、分类、`description`、`abstract` 以及密码输入框在发布的 HTML 中都是明文。整个渲染后的正文都会被加密, 包括 `<!-- more -->` 之前的文字; 索引页显示的是 `abstract`。如果标题是 "My password to bank.example.com is hunter2", AES-GCM 也帮不了你。

### 读取文章的其他插件
插件会加密 `post.content`, 并用摘要替换 `post.excerpt` / `post.more`。但在 Hexo 构建期间, 文章对象上仍然存在明文:

| 字段 | 内容 | 可能发布它的组件 |
| --- | --- | --- |
| `post.origin` | 渲染后的明文 HTML | 主题 (目录 (TOC) 组件)、自定义 helper |
| `post.raw`, `post._content` | Markdown 源文本 | 搜索索引和 JSON 生成器、部分 feed 生成器 |
| `post.description` | 文章信息头中的 description | `open_graph()` meta 标签、feed |

任何读取这些字段的生成器或主题 helper 都会把文章内容发布出去。部署之前:

1. 将搜索、feed 和 sitemap 生成器配置为使用 `content` 或 `excerpt`, 绝不使用 `raw`、`_content` 或 `origin`; 或者排除加密文章 (`encrypt: true`)。
2. 不要在 `description` 或 `abstract` 中放机密信息。
3. 用 [加密目录](Encrypted-TOC-zh-CN) 修复主题的目录 (TOC)。
4. 在 `hexo generate` 之后运行泄露检查器; `--body` 还会检查每一行正文:

   ```bash
   node check-toc-leak.js --source source/_posts --public public --body
   ```

   该检查器是 [`hexo-encrypt-toc` skill](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/skills/hexo-encrypt-toc/SKILL.md#appendix-b-check-toc-leakjs) 的附录 B; 参见 [加密目录](Encrypted-TOC-zh-CN)。

### 读者端攻击
- **浏览器扩展、恶意软件、屏幕抓取工具**: 读者解密后, 明文就存在于 DOM 中。读者浏览器中运行的任何东西都能读到它。
- **共享设备和 XSS：** `autoSave` 默认关闭。开启后，IndexedDB 保存不可导出的 CryptoKey，而非密码。使用同一浏览器配置的人或同源脚本无需导出就能使用密钥。共享设备上请保持关闭。
- **内存转储 / DevTools**: 解密期间密码会短暂存在于 JS 内存中。有意为之的读者 (或控制了读者机器的攻击者) 可以把它提取出来。

### 网络攻击
- **必须使用 HTTPS**（localhost 除外）。没有安全上下文，脚本无法使用 Web Crypto，会显示行内错误。
- **必须信任主机和页面脚本。** 恶意主机、HTTP 中间人或被注入的脚本可以替换解密器或截获输入。SHA-384 子资源完整性校验以可信 HTML 为前提；能改写 HTML 的主机也能改写哈希。

### 被迫泄露
如果你被迫 (被法律、被雇主、被任何能对你施压的人) 交出密码, 本插件帮不了你。没有紧急模式, 没有合理否认, 没有远程擦除。如果你的威胁模型包含胁迫, 你需要别的工具。

### 搜索与爬虫
- 加密文章的内容对搜索引擎不可见。这正是**目的所在**, 但值得说明。
- 标题、`description` 和 `abstract` 会被完整索引。不要在其中放机密信息。
- 搜索索引插件在构建时运行, 而不是作为爬虫运行。参见 [读取文章的其他插件](#读取文章的其他插件)。

## 密码学细节 (供审阅者参考)

- **密码派生。** 默认 `scrypt`（`N=32768, r=8, p=3`）；可选 `pbkdf2-sha256`（600000 次）或 `pbkdf2-sha512`（220000 次）。三者均使用 32 字节 salt。有效参数范围见[配置参考](Configuration-Reference-zh-CN)。
- **每个信封独立派生。** HKDF-SHA256 以 16 字节头、salt 和新的 12 字节随机 nonce 作为上下文，用 `enc` 和 `cmt` 两个标签分别派生 AES-256-GCM 密钥与 32 字节密钥承诺值。GCM 的 92 字节附加认证数据（AAD）依次为头、salt、nonce 和承诺值。
- **保护长度。** 加密前在 UTF-8 正文前写入 4 字节长度，再用零填充到 Padmé 长度档位（至少 256 字节）。信封依次包含头、承诺值、密文与 16 字节认证标签；salt 和 nonce 单独存放。验证成功后才去填充。填充不隐藏长度档位。
- **读取旧文章。** v4.2.0 写入格式 5，仍能解密格式 4 的文章。启用 `autoSave` 时，IndexedDB 数据库 `hexo-blog-encrypt` 的 `keys` 仓库为格式 5 保存 HKDF 基础密钥，为格式 4 保存 AES-GCM 密钥。升级会删除旧版保存的原始密钥；原来自动解锁的读者需重新输入一次密码，不会回退到原始密钥。

### 确定性 salt (`stableSalt`, 需手动开启)

`stableSalt` 默认关闭：每次构建都随机生成 salt。开启 [`stableSalt`](Configuration-Reference-zh-CN#stablesalt-v402) 后，salt 由 permalink 派生，使 `autoSave` 可以在 Cloudflare Pages、Vercel、Netlify 和 GitHub Actions 的干净重建后继续使用；同时，针对同一 salt 的离线猜测结果也能复用。permalink 改变会使该缓存失效。每次加密仍会生成新的随机 nonce。浏览器用缓存的基础密钥验证**当前**信封；承诺值不匹配或 GCM 认证失败时清除缓存并提示重新输入密码。

## 建议

使用强且唯一的密码，始终通过 HTTPS 发布，只在可信设备上启用 `autoSave`。检查所有生成的文件，不要在标题或 `abstract` 中写入秘密。怀疑密码泄露时请更换密码并重新生成；无法撤销别人已下载的旧版本。

## 私下报告漏洞

请按[安全策略](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/SECURITY.md)私下报告疑似漏洞，不要在公开 issue 中披露细节。
