# Themes

[简体中文](Themes-zh-CN)

The plugin ships 11 password prompts. They share a decryptor, form and error handling; your choice changes the look of the locked post.

## Gallery (live demo)

Each link opens a demo post. Browse the [theme gallery](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/themes/) to see the list on the demo site. The password is `hello`. Some prompts move the label when you type; with reduced motion, their state changes without animation.

| Theme | Demo |
|---|---|
| `blink`   | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/blink/) |
| `card`    | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/card/) |
| `default` | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/default/) |
| `flip`    | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/flip/) |
| `minimal`    | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/minimal/) |
| `shrink`  | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/shrink/) |
| `surge`   | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/surge/) |
| `terminal`    | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/terminal/) |
| `up`      | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/up/) |
| `wave`    | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/wave/) |
| `xray`    | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/xray/) |

## Selecting a theme

### Site-wide

```yaml
# _config.yml
encrypt:
  theme: wave
```

### Per post

```markdown
---
title: This one uses xray
password: hello
theme: xray
---
```

Per-post setting overrides site-wide.

## Styling the prompt

The prompts use `lib/hbe.<theme>.html` and one shared stylesheet. Override custom properties such as `--hbe-accent`, `--hbe-ink` or `--hbe-surface` in your site's CSS; for example, `.hbe-container { --hbe-radius: 0.5rem; }`. Theme selection does not change the wire format, form options or styling of the unlocked body.

The palette follows the OS `prefers-color-scheme`, and honors `[data-theme="dark"]`, `.dark`, `.dark-mode` and `[data-user-color-scheme="dark"]`. Force light colors with `[data-theme="light"]` or `[data-user-color-scheme="light"]`. Default colors are contrast-tested on their intended surfaces; check again if you change them. Preserve the `:focus-visible` indicator and `prefers-reduced-motion` behavior.

## Adding your own theme

Copy `lib/hbe.default.html` to `lib/hbe.<name>.html` and select `theme: <name>`. Preserve every token in the `PLACEHOLDERS` table in [`src/server/template.js`](https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/src/server/template.js):

- `{{hbeFormat}}`, `{{hbeWrongPassMessage}}`, `{{hbeWrongHashMessage}}`, `{{hbeKdfIterations}}`, `{{hbeAutoSave}}`
- `{{hbeMessage}}`, `{{hbeButtonClass}}`, `{{hbeButtonText}}`
- `{{hbeSalt}}`, `{{hbeNonce}}`, `{{hbeEncryptedData}}`

## Theme contract testing

`tests/helpers/buildSite.js` discovers themes by filename and creates a fixture post for each one. Run `npm test` to exercise format 5 encryption, unlocking and the wrapper contract. See [Theme Authoring](Theme-Authoring) for attribute meanings and accessibility requirements.
