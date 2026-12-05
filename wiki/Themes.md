# Themes

[简体中文](Themes-zh-CN)

The plugin ships 11 password prompts. They share a decryptor, form and error handling; your choice changes the look of the locked post.

## Gallery (live demo)

Each link goes to a live demo post. Password is `hello`. The first eight names retain their classic gestures: focus the empty field, type, then move focus away to see the label stay in its filled position. Clear the field and leave it to return to the idle prompt. With reduced motion, the prompt changes state without animating.

| Theme | Demo |
|---|---|
| `default` | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/default/) |
| `blink`   | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/blink/) |
| `flip`    | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/flip/) |
| `shrink`  | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/shrink/) |
| `surge`   | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/surge/) |
| `up`      | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/up/) |
| `wave`    | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/wave/) |
| `xray`    | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/xray/) |
| `minimal`    | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/minimal/) |
| `card`    | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/card/) |
| `terminal`    | [hello → reveal](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/terminal/) |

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
