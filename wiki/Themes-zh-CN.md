# 主题

[English](Themes)

插件自带 11 种密码提示框。它们共用解密器、表单和错误处理，只改变文章解锁前的外观。

## 主题展示 (在线演示)

每个链接都指向一篇在线演示文章，密码是 `hello`。你也可以在[演示站点的主题展示页](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/themes/)查看完整列表。有些样式的标签会在输入密码时移动；开启减少动态效果后，状态会直接切换，没有动画。

| 主题 | 演示 |
|---|---|
| `blink`   | [hello → 显示](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/blink/) |
| `card`    | [hello → 显示](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/card/) |
| `default` | [hello → 显示](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/default/) |
| `flip`    | [hello → 显示](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/flip/) |
| `minimal`    | [hello → 显示](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/minimal/) |
| `shrink`  | [hello → 显示](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/shrink/) |
| `surge`   | [hello → 显示](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/surge/) |
| `terminal`    | [hello → 显示](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/terminal/) |
| `up`      | [hello → 显示](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/up/) |
| `wave`    | [hello → 显示](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/wave/) |
| `xray`    | [hello → 显示](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/xray/) |

## 选择主题

### 全站

```yaml
# _config.yml
encrypt:
  theme: wave
```

### 单篇文章

```markdown
---
title: This one uses xray
password: hello
theme: xray
---
```

单篇文章的设置会覆盖全站设置.

## 调整主题外观

提示框使用 `lib/hbe.<theme>.html` 和共用的样式表。可在站点 CSS 中覆盖 `--hbe-accent`、`--hbe-ink`、`--hbe-surface` 等自定义属性，例如 `.hbe-container { --hbe-radius: 0.5rem; }`。主题不会改变加密格式、表单配置或解锁后正文的样式。

调色板默认跟随系统的 `prefers-color-scheme`，也支持 `[data-theme="dark"]`、`.dark`、`.dark-mode` 和 `[data-user-color-scheme="dark"]`。用 `[data-theme="light"]` 或 `[data-user-color-scheme="light"]` 可指定浅色。默认颜色在预期背景上经过对比度测试；自定义颜色后请重新检查。保留 `:focus-visible` 焦点指示和 `prefers-reduced-motion` 减少动态效果的设置。

## 添加自己的主题

复制 `lib/hbe.default.html` 为 `lib/hbe.<name>.html`，在配置中指定 `theme: <name>`。保留 [`src/server/template.js`](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/src/server/template.js) 的 `PLACEHOLDERS` 表识别的全部占位符：

- `{{hbeFormat}}`, `{{hbeWrongPassMessage}}`, `{{hbeWrongHashMessage}}`, `{{hbeKdfIterations}}`, `{{hbeAutoSave}}`
- `{{hbeMessage}}`, `{{hbeButtonClass}}`, `{{hbeButtonText}}`
- `{{hbeSalt}}`, `{{hbeNonce}}`, `{{hbeEncryptedData}}`

## 主题契约测试

`tests/helpers/buildSite.js` 按文件名发现主题并为每个主题创建测试文章。运行 `npm test` 验证格式 5 的加密、解锁和表单契约。各属性的含义和无障碍要求见[主题开发](Theme-Authoring-zh-CN)。
