# Theme Authoring

[简体中文](Theme-Authoring-zh-CN)

A **theme** in `hexo-blog-encrypt` is the HTML wrapper that surrounds an
encrypted post. The plugin auto-discovers themes by reading `lib/hbe.<name>.html`
at filter time, so adding a theme is **a single-file drop** — no
edits to `index.js` or any browser-side source required.

This contract is enforced by `tests/docs.test.js`.

The 11 themes that ship today are: `default`, `blink`, `flip`, `shrink`,
`surge`, `up`, `wave`, `xray`, `minimal`, `card`, `terminal`.

## Adding a theme

1. Create `lib/hbe.<name>.html` containing:
   - All 11 `{{hbe...}}` placeholders (see below) — the server-side filter
     substitutes them at render time.
   - A wrapper element with `id="hexo-blog-encrypt"` and class
     `hbe-container`, carrying the seven `data-*` attributes listed below.
     The bundle initializes **every** `[data-hbe-format]` / `.hbe-container`
     on the page once, so index pages may show several encrypted posts.
   - A form `<form id="hbeForm" class="hbe hbe-form">` containing:
     - A password input `<input id="hbePass" class="hbe-input-field" type="password">`
       and a `<label for="hbePass">`. Lookups are scoped to the wrapper; when
       several posts share a page the bundle renames duplicate input ids and
       re-points that post's label. Wrap the input and label in an
       `.hbe-input` element: the bundle toggles `hbe-input--filled` on it
       while the field has a value (style the filled state with that class).
     - A submit button with class `hbe-button`.
     - An empty alert region: `<div class="hbe hbe-error" role="alert"></div>`.
     - **No inline event handlers** (`onsubmit`, `onclick`, …). The bundle
       attaches a `submit` listener that calls `preventDefault()`. Inline
       handlers are blocked by a strict Content-Security-Policy
       (`script-src` / `script-src-attr` without `'unsafe-inline'`), and the
       e2e CSP test fails on them.
   - A `<script id="hbeData" type="hbeData">{{hbeEncryptedData}}</script>`
     element containing the complete hex envelope, not just its ciphertext.
2. Run `npm run test`. The auto-discovery + e2e harness picks up the new file
   and runs the encrypt/decrypt round-trip against it (per-theme matrix in
   `tests/e2e/decryption.spec.js` + `tests/e2e/theme-contract.spec.js`).
3. Reference it from a post’s front-matter as `theme: <name>` and you’re done.

There is **no registry** to update, no enum to extend, no build step. The
filename is the source of truth.

## Required placeholders

Every `lib/hbe.<name>.html` MUST contain these 11 placeholders verbatim. They
are string-substituted by `src/server/template.js` for each encrypted post:

| Placeholder                | Field          | Render mode       | Meaning                                                                        |
| -------------------------- | -------------- | ----------------- | ------------------------------------------------------------------------------ |
| `{{hbeFormat}}`            | `format`       | attr-escaped      | Writer emits `"5"`; reader also accepts `"4"`. |
| `{{hbeWrongPassMessage}}`  | `wpm`          | attr-escaped      | Inline error text for any decrypt failure (including commitment mismatch or GCM authentication failure). |
| `{{hbeWrongHashMessage}}`  | `whm`          | attr-escaped      | Legacy alias, defaults to `wpm`; retained for template compatibility. |
| `{{hbeKdfIterations}}`     | `kdfIterations`| attr-escaped      | scrypt `N` or PBKDF2 iterations, in decimal. Must agree with the format 5 header. |
| `{{hbeAutoSave}}`          | `autoSave`     | attr-escaped      | `"true"` opts into IndexedDB key caching. Default `"false"`. |
| `{{hbeMessage}}`           | `message`      | attr-escaped      | Password field label. |
| `{{hbeButtonClass}}`       | `buttonClass`  | attr-escaped      | Optional extra class suffix for the submit button (currently used to hide it when `decryptButton.show: false`). |
| `{{hbeButtonText}}`        | `buttonText`   | text-escaped      | Visible label for the decrypt submit button.                                   |
| `{{hbeSalt}}`              | `salt`         | hex (validated)   | 32-byte KDF salt as 64 hex digits. |
| `{{hbeNonce}}`             | `nonce`        | hex (validated)   | Per-post 12-byte AES-GCM nonce as 24 hex chars.                                |
| `{{hbeEncryptedData}}`     | `ciphertext`   | hex (validated)   | Format 5: header (16 bytes), key commitment (32), padded-body ciphertext, tag (16), in order. |

The seven `data-*` attributes the browser bundle reads from the
`#hexo-blog-encrypt` wrapper are:

| Attribute              | Source placeholder          | Used for                                            |
| ---------------------- | --------------------------- | --------------------------------------------------- |
| `data-hbe-format`      | `{{hbeFormat}}`             | Emits `"5"`; older format 4 posts remain readable. |
| `data-wpm`             | `{{hbeWrongPassMessage}}`   | Inline alert text on any decrypt failure.           |
| `data-whm`             | `{{hbeWrongHashMessage}}`   | Reserved for compatibility; does not select a separate error.                 |
| `data-salt`            | `{{hbeSalt}}`               | Password KDF salt. |
| `data-nonce`           | `{{hbeNonce}}`              | AES-GCM nonce.                                      |
| `data-kdf-iterations`  | `{{hbeKdfIterations}}`      | scrypt `N` or PBKDF2 iterations. |
| `data-auto-save`       | `{{hbeAutoSave}}`           | Whether to save a non-extractable CryptoKey in IndexedDB. |

The `stableSalt` option deliberately does not add a `data-*` attribute.
It only changes how the server chooses `{{hbeSalt}}` when rendering the
page. The browser uses `data-salt` to validate cached `autoSave` keys,
then always decrypts with the current page's `data-nonce` and
ciphertext. If the commitment or AES-GCM authentication fails, the cache is cleared.

## Styling and accessibility

Keep `.hbe-button-text` so long labels can wrap alongside the busy spinner. Preserve `:focus-visible`, `prefers-reduced-motion` and the collapsed empty alert; do not add a second live-region setting to `role="alert"`. Mark decorative SVGs `aria-hidden="true"` and `focusable="false"`. Use `--hbe-*` properties to adapt the palette. Default text and controls are contrast-tested on their intended surfaces, not a WCAG certification for the site. See [Themes](Themes) for light and dark overrides.

## PJAX / SPA themes

The bundle is injected once per encrypted post (`<script data-pjax>`), so it
may execute many times; each wrapper is initialized only once. The first
execution exposes `window.hexoBlogEncrypt.init(root = document)`, which is
idempotent, and re-runs it on `pjax:complete`, `pjax:success`,
`swup:contentReplaced` and `turbo:load` (listened for on `document`). Routers
that fire other events (or jQuery-only events) should call
`window.hexoBlogEncrypt.init()` after swapping content.

## Forbidden

To keep the one-file-drop contract intact:

- **Don’t** introduce new `data-*` attributes without updating BOTH the
  server filter (`src/server/template.js`'s `PLACEHOLDERS` table + the
  config flow in `src/server/config.js`) AND the browser bundle
  (`src/browser/main.js`'s `readWireFormat`). These two halves share an
  implicit wire format and the version is bumped via `{{hbeFormat}}`.
- **Don’t** rename or remove any of the 11 placeholders. Existing themes —
  and every encrypted post in the wild — depend on them.
- **Don’t** move or rename the `#hexo-blog-encrypt` / `.hbe-container`
  wrapper, the `#hbeForm` / `.hbe-form` form, the `#hbePass` /
  `.hbe-input-field` input, the `.hbe-button` submit button, or the
  `[role="alert"]` region. The bundle selects them inside each wrapper by
  id / class / role.
- **Don’t** ship a theme without running `npm run test`. The harness guards
  the contract; CI will reject regressions.

## See also

- Server-side filter: `src/server/index.js` (composition root) + `src/server/template.js` (placeholder table)
- Browser bundle source: `src/browser/` — built via `npm run build` (esbuild) into `lib/hbe.bundle.js`. The served filename is content-hashed at deploy time as `lib/hbe.<hex10>.js` so cache busts are automatic across releases.
- Existing themes: `lib/hbe.*.html`
