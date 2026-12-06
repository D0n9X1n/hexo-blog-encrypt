# hexo-blog-encrypt

[![GitHub 发布版本](https://img.shields.io/github/v/release/D0n9X1n/hexo-blog-encrypt)](https://github.com/D0n9X1n/hexo-blog-encrypt/releases)
[![npm 版本](https://img.shields.io/npm/v/hexo-blog-encrypt)](https://www.npmjs.com/package/hexo-blog-encrypt)
[![npm 月下载量](https://img.shields.io/npm/dm/hexo-blog-encrypt)](https://www.npmjs.com/package/hexo-blog-encrypt)
[![主分支测试](https://github.com/D0n9X1n/hexo-blog-encrypt/actions/workflows/test.yml/badge.svg?branch=master)](https://github.com/D0n9X1n/hexo-blog-encrypt/actions/workflows/test.yml)
[![MIT 许可证](https://img.shields.io/npm/l/hexo-blog-encrypt)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/LICENSE)
[![验证 npm 构建来源](https://img.shields.io/badge/npm%20provenance-verify-blue)](https://www.npmjs.com/package/hexo-blog-encrypt#provenance)

[![支持的 Node.js 版本](https://img.shields.io/node/v/hexo-blog-encrypt?label=Node.js)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/package.json)
[![支持的 Hexo 版本](https://img.shields.io/npm/dependency-version/hexo-blog-encrypt/peer/hexo?label=Hexo)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/package.json)
[![运行时依赖为零](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/package.json)
[![服务端覆盖率门槛：100%](https://img.shields.io/badge/server%20coverage%20gate-100%25-brightgreen)](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Development-zh-CN)
[![11 个内置主题](https://img.shields.io/badge/themes-11-blue)](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Themes-zh-CN)
[![在线演示](https://img.shields.io/badge/demo-online-brightgreen)](https://d0n9x1n.github.io/hexo-blog-encrypt/)

在静态 Hexo 博客上发布文章，用密码分享正文。Hexo 在构建时加密，读者在浏览器中解锁。无需注册账号，也不需要解密服务器。

**[体验一篇加密文章](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/card/)**（演示密码：`hello`） · [入门指南](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Getting-Started-zh-CN) · [English](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/ReadMe.md)

[![左侧为 Card 主题的密码框，右侧为输入正确密码后显示的文章摘录](https://raw.githubusercontent.com/D0n9X1n/hexo-blog-encrypt/master/assets/readme/unlock.webp)](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/card/)

## 给第一篇文章加密

在 Hexo 站点目录下安装插件（需要 Node.js 18+、Hexo 5+）：

```sh
npm install --save hexo-blog-encrypt
```

最简单的方法是直接在 Markdown 文章顶部的 YAML 文件头中填写 `password:`。请将下面的示例值换成足够长且不重复的口令，并妥善保管源文件，不要公开。

```yaml
---
title: 旅行手记
theme: wave
password: "your-own-long-passphrase"
abstract: 这次旅行的记录。想读正文，可以向我索取密码。
---
```

**可选：不要把密码提交到版本库。** 在构建环境中设置 `POST_PASSWORD`（例如使用 CI 的密钥设置），然后只将上面的 `password:` 一行替换为：

```yaml
password: { env: POST_PASSWORD }
```

两种方式都使用相同的构建命令：`npx hexo clean && npx hexo generate && npx hexo server`。打开文章，输入实际口令，按 **Enter** 解锁。正式站点请使用 **HTTPS**。要一次为多篇文章加密，可使用[标签规则](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Tag-Based-Encryption-zh-CN)。

**哪些内容仍然公开？** 标题、摘要，以及你另外发布的 Markdown 源文件或原始媒体都不会因此保密。请勿把私密源文件提交到公开仓库。访客可以下载密文后离线猜测密码；若需要按账号限制访问，请使用具备访问控制的托管服务。[了解安全模型 →](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Security-Model-zh-CN)

## 选择喜欢的样式

| [Wave](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/wave/) | [Terminal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/terminal/) |
| --- | --- |
| [![Wave 主题：密码框获得焦点时，一道弧形下划线从右向左滑过](https://raw.githubusercontent.com/D0n9X1n/hexo-blog-encrypt/master/assets/readme/wave.webp)](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/wave/) | [![Terminal 主题：深色密码框搭配等宽文字和命令行提示符](https://raw.githubusercontent.com/D0n9X1n/hexo-blog-encrypt/master/assets/readme/terminal.webp)](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/terminal/) |

例如，在文章顶部加上 `theme: wave` 即可更换密码框样式。所有主题的解锁方式都相同。[体验主题展示页](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/themes/)（密码：`hello`）。

[blink](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/blink/) · [card](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/card/) · [default](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/default/) · [flip](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/flip/) · [minimal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/minimal/) · [shrink](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/shrink/) · [surge](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/surge/) · [terminal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/terminal/) · [up](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/up/) · [wave](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/wave/) · [xray](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/xray/)

## 部署前检查

```sh
npx hexo clean && npx hexo generate
```

上传整个 `public/` 文件夹。例如，正式站点使用 `https://blog.example.com/`，本地预览可以用 `http://localhost:4000/`。普通 HTTP 网站无法解锁。

共享电脑请保持 `autoSave: false`（默认值）。开启后，插件会在当前设备上保存这篇文章的解锁密钥，而不是密码。

升级后遇到旧文章无法解锁？见[格式 4 和格式 5 是什么？](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/FAQ-zh-CN#格式-4-和格式-5-是什么)。

**[浏览中文 Wiki](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Home-zh-CN)** · [配置参考](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Configuration-Reference-zh-CN) · [编写主题](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Theme-Authoring-zh-CN) · [故障排查](https://github.com/D0n9X1n/hexo-blog-encrypt/wiki/Troubleshooting-zh-CN)

[参与贡献](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/.github/CONTRIBUTING.md) · [私下报告安全漏洞](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/SECURITY.md) · [MIT 许可证](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/LICENSE) · 感谢 [xiazeyu](https://github.com/xiazeyu)。
