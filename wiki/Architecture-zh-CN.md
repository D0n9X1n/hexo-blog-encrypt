# 架构

[English](Architecture)

一个在构建时加密博客文章的 Hexo 插件。读者在浏览器中输入密码, 通过 **Web
Crypto API** 在客户端解密内容。纯 Node.js, 使用 Hexo 的 filter/generator 钩子;
浏览器端脚本由 esbuild 构建 (运行时无需打包工具)。

## 仓库结构

| 路径 | 作用 |
| --- | --- |
| `index.js` | Hexo 入口。注册配置默认值、挂在 `after_post_render` 上的 `hexo-blog-encrypt` filter, 以及输出 `css/hbe.<hex10>.css` + `lib/hbe.<hex10>.js` 的资源生成器。是 `src/server/index.js` 的一层薄封装。 |
| `src/server/` | 服务端组装。见下方 [服务端模块](#服务端模块-srcserver)。 |
| `src/browser/` | 浏览器端组装。单个 esbuild 产物输出到 `lib/hbe.bundle.js`; 部署时以 `lib/hbe.<hex10>.js` 输出, 用于缓存失效。 |
| `lib/hbe.<theme>.html` | 每个主题的 HTML 包装模板。**一个文件 = 一个主题**, 在 filter 执行时自动发现。参见 [主题开发](Theme-Authoring-zh-CN)。 |
| `lib/hbe.style.css` | 所有主题共用的单个样式表。 |
| `tests/` | 基于真实 Hexo + Playwright 的 e2e 测试框架。`npm test` 运行 lint + 服务端测试 + e2e。 |
| `wiki/` | 唯一的文档来源: 英文 `<Page>.md` 和中文 `<Page>-zh-CN.md`, 由 `publish-wiki.yml` 同步到 GitHub wiki (也就是你现在看到的)。 |
| `.github/workflows/` | CI: `test.yml` (每个 PR, 以及推送到 `master`)、`release.yml` (npm)、`publish-gh-packages.yml` (GH Packages 镜像)、`deploy-demo.yml` (Pages)。 |
| `demo/` | 发布到 GitHub Pages 的在线演示 Hexo 站点。引用已发布的 npm 包, 而**不是** `file:..` 路径。 |
| `ReadMe.md` / `ReadMe.zh.md` | 面向用户的英文 / 中文 README。用户可见的行为变化时**两者都必须更新**。 |
| `scripts/` | 发布工具 (不包含在 tarball 中): `release-notes.sh` 根据已解决的 issue + commit 生成 GitHub Release notes; `release-issues.py` 收集 issue 来源。发布历史见 [GitHub Releases](https://github.com/D0n9X1n/hexo-blog-encrypt/releases); 没有 CHANGELOG 文件。 |

## 服务端模块 (`src/server/`)

| 模块 | 职责 |
| --- | --- |
| `index.js` | 组装根: 把 config + crypto + template + generator 连接到 Hexo filter 回调中。 |
| `config.js` | 将 `hexo.config.encrypt` 与每篇文章的文章信息头深度合并; 按算法继承 KDF 成本并校验范围; 严格的布尔选项; `{ env: NAME }` 密码解析; 根据文章/站点语言提供本地化默认值; `wrong_hash_message` → `wrong_pass_message` 默认值处理。标签注册表查找 (以及缺少标签密码时 fail-closed 的检查) 位于 `index.js`。 |
| `crypto.js` | 执行异步密码派生、HKDF 和 AES-256-GCM 加密。`format.js` 定义头、KDF 参数范围和填充规则，浏览器也用它解析信封。 |
| `template.js` | 11 个 `{{hbe…}}` 占位符的唯一白名单 + 每个占位符的渲染模式 (属性转义 / 文本转义 / hex 校验)。是每个主题 HTML 都要满足的契约。 |
| `generator.js` | 对 `lib/hbe.style.css` 和 `lib/hbe.bundle.js` 取 SHA-256，缩短为十位十六进制资源名。JS 名称末位的最低位标识是否有 source map；据此改写或删除 `sourceMappingURL`，可选 map 名为 `lib/hbe.<hex10>.js.map`。HTML 的 `integrity` 是对最终输出的 CSS 和 JS 字节分别计算的 SHA-384，而不是文件名中的哈希。 |
| `logger.js` | 带详细程度开关的 Hexo logger 适配器; 警告和错误始终可见。 |

## 浏览器端脚本 (`src/browser/`)

由 esbuild (`build/build.js`) 构建为单个 IIFE bundle。输出文件
**不**提交到仓库; 它在 `npm run build` 和 `prepack` 时重新生成。入口: `src/browser/main.js`。

| 层 | 作用 |
| --- | --- |
| `wire.js` | 读取并验证包装属性和信封头，在派生密钥前拒绝无效的 KDF 或大小。 |
| `crypto.js` | 格式 5 使用内置 JavaScript scrypt 或 Web Crypto PBKDF2，再用 HKDF 和 AES-GCM；格式 4 使用 PBKDF2-SHA256 和 AES-GCM。 |
| `main.js` / `storage.js` | 每个表单只初始化一次。手动或缓存解锁成功后显示正文并派发 `hexo-blog-decrypt`，`detail.mode` 区分两种方式。 |
| `swapInDecryptedDOM()` | 挂载惰性 (inert) 内容, 按文档顺序恢复脚本, 并在触发解密回调前等待外部脚本的 load/error 事件 (每个最多 15 秒)。显式 `async` 的脚本独立加载。内联 module 保留原生的异步执行, 不会延迟回调。 |

## 数据格式与密钥缓存

v4.2.0 写入 `data-hbe-format="5"`，仍能读取格式 4 的文章。七个包装属性及 `#hbeData` 的占位符见[主题开发](Theme-Authoring-zh-CN)。格式 5 的十六进制信封依次包含 16 字节头、32 字节承诺值、密文和 16 字节 GCM 标签；32 字节 salt 和 12 字节 nonce 在属性中单独传递。

写入时先在 UTF-8 正文前加上长度，再用 Padmé 填充。密码派生的基础密钥经 HKDF-SHA256，按信封分别生成加密密钥和承诺值。GCM 的 92 字节 AAD 按顺序绑定头、salt、nonce 和承诺值。浏览器验证承诺值及标签后才去除填充并显示正文。

`autoSave` 默认关闭。开启后，IndexedDB（`hexo-blog-encrypt` / `keys`）按文章 id、格式、salt 和 KDF 参数存储不可导出的 CryptoKey。id 为路径加查询串；同页第二篇起还带位置后缀。格式 5 保存 HKDF 基础密钥，格式 4 保存 AES-GCM 密钥。升级时删除旧版保存的原始密钥，不迁移。

`stableSalt` 只影响服务端，默认关闭。开启后按 permalink 派生 salt；permalink 改变时原缓存失效。每次加密仍使用新随机 nonce。浏览器用缓存密钥解锁当前信封，不复用旧 nonce 或旧密文；承诺值不匹配或认证失败时清除缓存，保留密码表单。

## 代码约定

- 服务端使用 **Node CommonJS** (`require` / `module.exports`); 不做转译。
  浏览器端源码也使用 CommonJS; esbuild 输出 IIFE。
- **ESLint** flat config 位于 `eslint.config.js`; **EditorConfig** 位于 `.editorconfig`;
  遵循现有风格。
- **配置向后兼容。** 新选项必须有安全的默认值。
  已发布的加密文章必须能用相同密码在新 bundle 下解密, 否则必须提升数据格式版本号。
- **两份 README 同步更新。** `ReadMe.md` 和 `ReadMe.zh.md` 以相同顺序包含相同的标题。
- **Tarball 白名单。** `package.json` 的 `files` 字段将 npm
  tarball 限制为 `index.js` + `src/server/` + `lib/`, 以及包元数据、
  README 和许可证文件。服务端源码在运行时需要。不要发布
  `src/browser/`、`build/`、`tests/`、`demo/` 或 `.github/`。

## 另请参阅

- [主题开发](Theme-Authoring-zh-CN): 单文件主题的放置契约。
- [发布流程](Release-Process-zh-CN): 发布步骤。
- [开发](Development-zh-CN): 工作流规则 + 命令。
