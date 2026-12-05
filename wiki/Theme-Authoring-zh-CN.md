# 主题开发

[English](Theme-Authoring)

`hexo-blog-encrypt` 中的**主题**是包裹加密文章的 HTML 外壳。插件在过滤阶段读取
`lib/hbe.<name>.html` 自动发现主题，因此新增主题只需
**放入一个文件**——无需修改 `index.js` 或任何浏览器端源码。

这一约定由 `tests/docs.test.js` 强制检查。

目前自带的 11 个主题是：`default`、`blink`、`flip`、`shrink`、
`surge`、`up`、`wave`、`xray`、`minimal`、`card`、`terminal`。

## 新增主题

1. 创建 `lib/hbe.<name>.html`，其中包含：
   - 全部 11 个 `{{hbe...}}` 占位符（见下文）——服务端过滤器在渲染时
     替换它们。
   - 一个 `id="hexo-blog-encrypt"`、class 为 `hbe-container` 的包装元素，
     带有下文列出的七个 `data-*` 属性。浏览器脚本会对页面上**每个**
     `[data-hbe-format]` / `.hbe-container` 各初始化一次，因此首页等页面
     可以同时显示多篇加密文章。
   - 一个表单 `<form id="hbeForm" class="hbe hbe-form">`，其中包含：
     - 一个密码输入框 `<input id="hbePass" class="hbe-input-field" type="password">`
       和一个 `<label for="hbePass">`。查找范围限定在包装元素内；多篇文章
       共处一页时，浏览器脚本会重命名重复的输入框 id，并让该文章的 label
       指向新 id。把输入框和 label 包在一个 `.hbe-input` 元素中：输入框有值时
       浏览器脚本会在其上切换 `hbe-input--filled`（用这个 class 设置已填写状态的样式）。
     - 一个 class 为 `hbe-button` 的提交按钮。
     - 一个空的提示区域：`<div class="hbe hbe-error" role="alert"></div>`。
     - **不要使用内联事件处理器**（`onsubmit`、`onclick`……）。浏览器脚本
       会挂载一个调用 `preventDefault()` 的 `submit` 监听器。严格的
       Content-Security-Policy（不含 `'unsafe-inline'` 的 `script-src` /
       `script-src-attr`）会拦截内联处理器，e2e CSP 测试也会因此失败。
   - 一个 `<script id="hbeData" type="hbeData">{{hbeEncryptedData}}</script>`
     元素，内容是完整信封的十六进制表示，而非单独的密文。
2. 运行 `npm run test`。自动发现与 e2e 测试框架会识别新文件，并对其执行
   加密/解密往返测试（按主题矩阵运行，见
   `tests/e2e/decryption.spec.js` + `tests/e2e/theme-contract.spec.js`）。
3. 在文章信息头中用 `theme: <name>` 引用它即可。

**没有注册表**需要更新，没有枚举需要扩展，也没有构建步骤。文件名
就是唯一依据。

## 必需的占位符

每个 `lib/hbe.<name>.html` 都必须原样包含以下 11 个占位符。
`src/server/template.js` 会针对每篇加密文章对它们做字符串替换：

| 占位符                     | 字段           | 渲染方式          | 含义                                                                           |
| -------------------------- | -------------- | ----------------- | ------------------------------------------------------------------------------ |
| `{{hbeFormat}}`            | `format`       | 属性转义          | 写入 `"5"`，浏览器也能读取 `"4"`。 |
| `{{hbeWrongPassMessage}}`  | `wpm`          | 属性转义          | 任何解密失败时的内联错误文本（包括承诺值不匹配或 GCM 认证失败）。 |
| `{{hbeWrongHashMessage}}`  | `whm`          | 属性转义          | 旧别名，默认取 `wpm`，保留用于兼容模板。 |
| `{{hbeKdfIterations}}`     | `kdfIterations`| 属性转义          | 十进制 scrypt `N` 或 PBKDF2 迭代次数，须与格式 5 的头一致。 |
| `{{hbeAutoSave}}`          | `autoSave`     | 属性转义          | `"true"` 表示启用 IndexedDB 密钥缓存，默认 `"false"`。 |
| `{{hbeMessage}}`           | `message`      | 属性转义          | 密码输入框的标签文字。 |
| `{{hbeButtonClass}}`       | `buttonClass`  | 属性转义          | 提交按钮可选的额外 class 后缀（目前用于在 `decryptButton.show: false` 时隐藏按钮）。 |
| `{{hbeButtonText}}`        | `buttonText`   | 文本转义          | 解密提交按钮的可见文字。                                                       |
| `{{hbeSalt}}`              | `salt`         | 十六进制（校验）  | 32 字节 KDF salt，以 64 个十六进制字符表示。 |
| `{{hbeNonce}}`             | `nonce`        | 十六进制（校验）  | 每篇文章 12 字节的 AES-GCM nonce，表示为 24 个十六进制字符。                   |
| `{{hbeEncryptedData}}`     | `ciphertext`   | 十六进制（校验）  | 格式 5 依次为头（16 字节）、密钥承诺值（32 字节）、填充后正文的密文、认证标签（16 字节）。 |

浏览器脚本从 `#hexo-blog-encrypt` 包装元素读取的七个 `data-*` 属性是：

| 属性                   | 来源占位符                  | 用途                                                |
| ---------------------- | --------------------------- | --------------------------------------------------- |
| `data-hbe-format`      | `{{hbeFormat}}`             | 写入 `"5"`；旧格式 4 文章仍可读取。 |
| `data-wpm`             | `{{hbeWrongPassMessage}}`   | 任何解密失败时的内联提示文本。                      |
| `data-whm`             | `{{hbeWrongHashMessage}}`   | 为兼容性保留，不单独选择错误提示。                      |
| `data-salt`            | `{{hbeSalt}}`               | 用于密码派生的 salt。 |
| `data-nonce`           | `{{hbeNonce}}`              | AES-GCM nonce。                                     |
| `data-kdf-iterations`  | `{{hbeKdfIterations}}`      | scrypt `N` 或 PBKDF2 迭代次数。 |
| `data-auto-save`       | `{{hbeAutoSave}}`           | 是否在 IndexedDB 中保存不可导出的 CryptoKey。 |

`stableSalt` 选项刻意不新增 `data-*` 属性。它只改变服务端渲染页面时
选择 `{{hbeSalt}}` 的方式。浏览器用 `data-salt` 校验缓存的 `autoSave`
密钥，然后始终使用当前页面的 `data-nonce` 和密文解密。如果承诺值不匹配或 AES-GCM 认证失败，缓存会被清除。

## 样式与无障碍

沿用 `.hbe-button-text` 让长按钮文字自动换行，给忙碌指示器留出空间。保留 `:focus-visible`、`prefers-reduced-motion` 和可折叠的空提示区域；不要在 `role="alert"` 上再加 live 属性。装饰性 SVG 设置 `aria-hidden="true"`、`focusable="false"`。用 `--hbe-*` 属性适配站点配色；默认文字和控件在预期背景上经过对比度测试，并非对整个站点的 WCAG 认证。浅色、深色覆盖方式见[主题](Themes-zh-CN)。

## PJAX / 单页应用主题

浏览器脚本会随每篇加密文章注入一次（`<script data-pjax>`），因此可能被
执行多次；每个包装元素只初始化一次。首次执行会暴露幂等的
`window.hexoBlogEncrypt.init(root = document)`，并在 `pjax:complete`、
`pjax:success`、`swup:contentReplaced` 和 `turbo:load`（在 `document` 上监听）
时重新运行它。触发其他事件（或仅触发 jQuery 事件）的路由库应在替换内容后
调用 `window.hexoBlogEncrypt.init()`。

## 禁止事项

为保持“放入一个文件”的约定：

- **不要**新增 `data-*` 属性，除非同时更新服务端过滤器
  （`src/server/template.js` 的 `PLACEHOLDERS` 表 + `src/server/config.js`
  中的配置流程）**和**浏览器脚本（`src/browser/main.js` 的
  `readWireFormat`）。这两部分共享一个隐式的传输格式，其版本通过
  `{{hbeFormat}}` 递增。
- **不要**重命名或删除 11 个占位符中的任何一个。现有主题——以及外界
  所有已加密的文章——都依赖它们。
- **不要**移动或重命名 `#hexo-blog-encrypt` / `.hbe-container` 包装元素、
  `#hbeForm` / `.hbe-form` 表单、`#hbePass` / `.hbe-input-field` 输入框、
  `.hbe-button` 提交按钮或 `[role="alert"]` 区域。浏览器脚本在每个包装元素内
  按 id / class / role 选取它们。
- **不要**在未运行 `npm run test` 的情况下发布主题。测试框架守护这一约定；
  CI 会拒绝回归。

## 另请参阅

- 服务端过滤器：`src/server/index.js`（组合根）+ `src/server/template.js`（占位符表）
- 浏览器脚本源码：`src/browser/`——通过 `npm run build`（esbuild）构建为 `lib/hbe.bundle.js`。部署时实际提供的文件名会带内容哈希，形如 `lib/hbe.<hex10>.js`，因此每次发布都会自动刷新缓存。
- 现有主题：`lib/hbe.*.html`
