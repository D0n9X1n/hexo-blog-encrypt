# 浏览器支持

[English](Browser-Support)

解密需要安全上下文中的 **Web Crypto API**（`crypto.subtle`）。格式 5 用 JavaScript 实现 scrypt，HKDF、PBKDF2 和 AES-GCM 使用 Web Crypto。内置脚本无需 `eval`、WebAssembly 或内联事件处理器；严格 CSP 只需允许加载对应的外部脚本和样式，不必为解密放宽到 `unsafe-eval` 或 `unsafe-inline`。

## 测试过的浏览器引擎

| Hexo 测试站点 | Playwright 引擎 |
| --- | --- |
| Hexo 7 | Chromium、Firefox、WebKit |
| Hexo 8 | Chromium |

Playwright 使用桌面浏览器配置；模拟的 WebKit 不是原生 Safari 版本测试。此矩阵不代表最低浏览器版本，也不代表已测试真实 iOS 设备。如果读者依赖某个浏览器或移动设备，请用生成的文章在目标环境中验证。

## v4.2.1 中的密码解锁

当作者选择 scrypt（默认值）时，首次用密码解锁会有意消耗内存和计算时间，以提高离线猜测密码的成本。在支持相关 API 的浏览器中，读者打开的可见标签页会使用 `scheduler.yield()` 和 `requestAnimationFrame`，让浏览器有机会绘制画面，而不必在每个计算片段后都等待定时器。隐藏页面和缺少这些 API 的浏览器仍使用定时器回退。scrypt 参数、派生的密钥和加密格式均未改变。

在一台桌面设备上，对同一演示文章进行了六组与 v4.2.0 配对的手动解锁测试：Chromium 的中位耗时从 1.04 秒降至 0.56 秒，Firefox 从 1.67 秒降至 1.35 秒。WebKit 使用原有回退方式。缓存解锁会跳过密码派生，因此不应期待这项改动带来提速。其他浏览器和设备的实际耗时会有所不同。

## 安全上下文

生产环境请用 HTTPS，本地测试可以用 `http://localhost:4000` 或 `http://127.0.0.1:4000`。普通 HTTP 的域名或局域网 IP 不是安全上下文。可在控制台检查 `window.isSecureContext` 和 `window.crypto?.subtle`；缺少 Web Crypto 时，插件会显示提示，而不会尝试派生密钥。

## 可选的密钥存储

只有 `autoSave` 需要 IndexedDB 和对不可导出 CryptoKey 的存储支持。浏览器禁用存储时，读者仍可输入密码手动解锁；插件不会回退到存储原始密钥。无需 service worker 或浏览器扩展。
