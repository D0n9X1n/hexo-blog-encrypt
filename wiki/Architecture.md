# Architecture

[简体中文](Architecture-zh-CN)

A Hexo plugin that encrypts blog posts at build time. Readers enter a
password in the browser to decrypt content client-side via the **Web
Crypto API**. Plain Node.js — uses Hexo's filter/generator hooks; the
browser bundle is built with esbuild (no runtime bundler).

## Repository map

| Path | Role |
| --- | --- |
| `index.js` | Hexo entry point. Registers config defaults, the `hexo-blog-encrypt` filter on `after_post_render`, and the asset generators that emit `css/hbe.<hex10>.css` + `lib/hbe.<hex10>.js`. Thin shim over `src/server/index.js`. |
| `src/server/` | Server-side composition. See [Server modules](#server-modules-srcserver) below. |
| `src/browser/` | Browser-side composition. Single esbuild bundle output to `lib/hbe.bundle.js`; emitted at deploy time as `lib/hbe.<hex10>.js` for cache-busting. |
| `lib/hbe.<theme>.html` | Per-theme HTML wrappers. **One file = one theme** — auto-discovered at filter time. See [Theme Authoring](Theme-Authoring). |
| `lib/hbe.style.css` | Single stylesheet shared by every theme. |
| `tests/` | Real-Hexo + Playwright e2e harness. `npm test` runs lint + server tests + e2e. |
| `wiki/` | The only documentation source: English `<Page>.md` and Chinese `<Page>-zh-CN.md`, mirrored to the GitHub wiki by `publish-wiki.yml` (you are here). |
| `.github/workflows/` | CI: `test.yml` (every PR, and pushes to `master`), `release.yml` (npm), `publish-gh-packages.yml` (GH Packages mirror), `deploy-demo.yml` (Pages). |
| `demo/` | Live-demo Hexo site published to GitHub Pages. References the published npm package, NOT a `file:..` path. |
| `ReadMe.md` / `ReadMe.zh.md` | User-facing README in English / 中文. **Both must be updated** when user-facing behavior changes. |
| `scripts/` | Release tooling (not shipped in the tarball): `release-notes.sh` builds GitHub Release notes from resolved issues + commits; `release-issues.py` collects issue provenance. Release history lives in [GitHub Releases](https://github.com/D0n9X1n/hexo-blog-encrypt/releases); there is no CHANGELOG file. |

## Server modules (`src/server/`)

| Module | Responsibility |
| --- | --- |
| `index.js` | Composition root — wires config + crypto + template + generator into the Hexo filter callback. |
| `config.js` | Deep-merge of `hexo.config.encrypt` with per-post front-matter; algorithm-aware KDF cost inheritance and bounds; strict boolean options; `{ env: NAME }` password resolution; localized defaults from post/site language; `wrong_hash_message` → `wrong_pass_message` defaulting. Tag-registry lookup (and the fail-closed missing-tag-password check) lives in `index.js`. |
| `crypto.js` | Runs asynchronous password derivation, HKDF and AES-256-GCM encryption. `format.js` defines the header, bounded KDF profiles and padding rules used by both writer and reader. |
| `template.js` | Single allowlist of 11 `{{hbe…}}` placeholders + per-placeholder render mode (attr-escape / text-escape / hex-validated). The contract every theme HTML satisfies. |
| `generator.js` | Hashes `lib/hbe.style.css` and `lib/hbe.bundle.js` with SHA-256 for ten-hex-digit asset names. The low bit of the JS name distinguishes builds with/without a source map; `sourceMappingURL` is rewritten to `hbe.<hex10>.js.map` or stripped. HTML `integrity` values are SHA-384 over the **emitted CSS and JS bytes**, not the filename hashes. |
| `logger.js` | Hexo logger adapter with a verbosity gate; warnings and errors remain visible. |

## Browser bundle (`src/browser/`)

Built into a single IIFE bundle with esbuild (`build/build.js`). The output
file is **not** committed; it's regenerated on `npm run build` and on
`prepack`. Entry: `src/browser/main.js`.

| Layer | What it does |
| --- | --- |
| `wire.js` | Validates wrapper fields and the envelope header; rejects invalid costs or sizes before derivation. |
| `crypto.js` | Format 5 uses bundled JavaScript scrypt or Web Crypto PBKDF2, followed by HKDF and AES-GCM. Format 4 uses PBKDF2-SHA256 and AES-GCM. |
| `main.js` / `storage.js` | Initialize each form once. A successful manual or cached unlock reveals the post and dispatches `hexo-blog-decrypt` with `detail.mode`. |
| `swapInDecryptedDOM()` | Attaches inert content, restores scripts in document order, and waits for external load/error events (15-second deadline each) before the decrypt callback. Explicit `async` scripts load independently. Inline modules retain native asynchronous execution and do not delay the callback. |

## Wire format and key cache

Package v4.2.0 writes `data-hbe-format="5"` and still reads format 4 posts. [Theme Authoring](Theme-Authoring) maps the seven wrapper attributes and `#hbeData` to their placeholders. The format 5 hex envelope contains, in order, a 16-byte header, 32-byte commitment, ciphertext and 16-byte GCM tag. The 32-byte salt and 12-byte nonce travel in separate attributes.

The writer length-prefixes the UTF-8 body and applies Padmé padding before encryption. From the password-derived base key, HKDF-SHA256 derives independent encryption and commitment outputs per envelope. GCM binds 92 bytes of AAD: header, salt, nonce and commitment, in that order. The reader checks the commitment and tag before stripping padding or revealing text.

`autoSave` is off by default. When enabled, IndexedDB (`hexo-blog-encrypt` / `keys`) stores a non-extractable CryptoKey bound to the post id, format, salt and KDF parameters. The id is pathname plus query, with a position suffix for the second and subsequent posts on one page. Format 5 saves an HKDF base key; format 4 saves an AES-GCM key. Previously saved raw keys are purged, not migrated.

`stableSalt` affects only the server and defaults off. Enabling it derives the salt from the permalink; changing the permalink invalidates the cache. Every encryption still uses a fresh random nonce. The browser uses the cached key with the current envelope, not an old nonce or ciphertext; a commitment mismatch or authentication failure evicts it and leaves the password form visible.

## Code conventions

- **Node CommonJS** (`require` / `module.exports`) on the server side; no
  transpilation. Browser sources also use CommonJS; esbuild emits an IIFE.
- **ESLint** flat config at `eslint.config.js`; **EditorConfig** at `.editorconfig`
  — match existing style.
- **Backward-compatible config.** New options must default safely.
  Existing encrypted posts in the wild must still decrypt with the same
  password against the new bundle, OR the wire-format byte must bump.
- **Both READMEs in lockstep.** `ReadMe.md` and `ReadMe.zh.md` carry the
  same headings in the same order.
- **Tarball whitelist.** `package.json`'s `files` field limits the npm
  tarball to `index.js` + `src/server/` + `lib/`, plus package metadata,
  README and license files. Server sources are required at runtime. Do not ship
  `src/browser/`, `build/`, `tests/`, `demo/`, or `.github/`.

## See also

- [Theme Authoring](Theme-Authoring) — the one-file theme drop contract.
- [Release Process](Release-Process) — release procedure.
- [Development](Development) — workflow rules + commands.
