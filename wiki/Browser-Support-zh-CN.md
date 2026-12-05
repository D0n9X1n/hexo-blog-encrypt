# 浏览器支持

[English](Browser-Support)

解密需要安全上下文中的 **Web Crypto API**（`crypto.subtle`）。格式 5 用 JavaScript 实现 scrypt，HKDF、PBKDF2 和 AES-GCM 使用 Web Crypto。内置脚本无需 `eval`、WebAssembly 或内联事件处理器；严格 CSP 只需允许加载对应的外部脚本和样式，不必为解密放宽到 `unsafe-eval` 或 `unsafe-inline`。

## 测试过的浏览器引擎

| Hexo 测试站点 | Playwright 引擎 |
| --- | --- |
| Hexo 7 | Chromium、Firefox、WebKit |
| Hexo 8 | Chromium |

Playwright 使用桌面浏览器配置；模拟的 WebKit 不是原生 Safari 版本测试。此矩阵不代表最低浏览器版本，也不代表已测试真实 iOS 设备。如果读者依赖某个浏览器或移动设备，请用生成的文章在目标环境中验证。

## 安全上下文

生产环境请用 HTTPS，本地测试可以用 `http://localhost:4000` 或 `http://127.0.0.1:4000`。普通 HTTP 的域名或局域网 IP 不是安全上下文。可在控制台检查 `window.isSecureContext` 和 `window.crypto?.subtle`；缺少 Web Crypto 时，插件会显示提示，而不会尝试派生密钥。

## 可选的密钥存储

只有 `autoSave` 需要 IndexedDB 和对不可导出 CryptoKey 的存储支持。浏览器禁用存储时，读者仍可输入密码手动解锁；插件不会回退到存储原始密钥。无需 service worker 或浏览器扩展。
