'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const packageVersion = require('../package.json').version;
const themesDoc = path.join(repoRoot, 'wiki', 'Theme-Authoring.md');
const contributing = path.join(repoRoot, '.github', 'CONTRIBUTING.md');
const codeowners = path.join(repoRoot, '.github', 'CODEOWNERS');
const prTemplate = path.join(repoRoot, '.github', 'PULL_REQUEST_TEMPLATE.md');

const REQUIRED_PLACEHOLDERS = [
  '{{hbeFormat}}',
  '{{hbeWrongPassMessage}}',
  '{{hbeWrongHashMessage}}',
  '{{hbeKdfIterations}}',
  '{{hbeAutoSave}}',
  '{{hbeMessage}}',
  '{{hbeButtonClass}}',
  '{{hbeButtonText}}',
  '{{hbeSalt}}',
  '{{hbeNonce}}',
  '{{hbeEncryptedData}}'
];

const REQUIRED_DATA_ATTR_NAMES = [
  'data-hbe-format',
  'data-wpm',
  'data-whm',
  'data-salt',
  'data-nonce',
  'data-kdf-iterations',
  'data-auto-save'
];

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

require('./helpers/release-contracts').registerReleaseContracts({
  test, assert, fs, path, repoRoot, read, load: require('js-yaml').load,
});

test('wiki/Theme-Authoring.md exists and encodes the one-file theme drop contract', () => {
  assert.ok(fs.existsSync(themesDoc), 'wiki/Theme-Authoring.md must exist');
  const body = read(themesDoc);
  assert.ok(
    body.includes('`lib/hbe.<name>.html`'),
    'wiki/Theme-Authoring.md must reference the literal `lib/hbe.<name>.html` drop path'
  );
  assert.ok(
    /^##\s+Required placeholders\s*$/m.test(body),
    'wiki/Theme-Authoring.md must contain a "## Required placeholders" heading'
  );
  for (const placeholder of REQUIRED_PLACEHOLDERS) {
    assert.ok(
      body.includes(placeholder),
      `wiki/Theme-Authoring.md must list placeholder ${placeholder}`
    );
  }
  for (const attrName of REQUIRED_DATA_ATTR_NAMES) {
    assert.ok(
      body.includes(attrName),
      `wiki/Theme-Authoring.md must reference data attribute "${attrName}"`
    );
  }
  // The v3 IIFE was removed in v4; the doc must NOT advertise it as the
  // browser-side asset path or theme authors will follow a dead link.
  assert.ok(
    !/`lib\/hbe\.js`/.test(body),
    'wiki/Theme-Authoring.md must not reference the deleted v3 `lib/hbe.js` asset'
  );
  // Likewise the v3-only HMAC/CBC placeholders must not be re-introduced.
  for (const stale of ['{{hbeHmacDigest}}', '{{hbeKeySalt}}', '{{hbeIvSalt}}']) {
    assert.ok(
      !body.includes(stale),
      `wiki/Theme-Authoring.md must not reference removed v3 placeholder ${stale}`
    );
  }
});

test('wiki/Theme-Authoring.md stays focused (≤ 200 lines)', () => {
  const lines = read(themesDoc).split('\n').length;
  assert.ok(
    lines <= 200,
    `wiki/Theme-Authoring.md must be ≤ 200 lines (found ${lines})`
  );
});

test('.github/CONTRIBUTING.md documents the staged branch-protection rollout', () => {
  assert.ok(fs.existsSync(contributing), '.github/CONTRIBUTING.md must exist');
  const body = read(contributing);
  assert.ok(
    /^##\s+Branch protection rollout\s*$/m.test(body),
    '.github/CONTRIBUTING.md must contain a "## Branch protection rollout" section'
  );

  const sectionStart = body.search(/^##\s+Branch protection rollout\s*$/m);
  assert.ok(sectionStart >= 0, 'rollout section start not found');
  // Skip past the heading line so "Branch protection rollout" itself doesn't
  // match the body-step searches below.
  const afterHeading = body.indexOf('\n', sectionStart) + 1;
  const section = body.slice(afterHeading);

  const idxWorkflow = section.search(/\bworkflow/i);
  const idxGreen = section.search(/3\s+(?:consecutive\s+)?green/i);
  // The "required check" step must come AFTER the green-PRs step, so anchor
  // the search past idxGreen to avoid matching the intro "required checks safely" line.
  const tailFromGreen = idxGreen >= 0 ? section.slice(idxGreen) : '';
  const requiredOffset = tailFromGreen.search(/requir(?:e|ed)\s+(?:status\s+)?check/i);
  const idxRequired = idxGreen >= 0 && requiredOffset >= 0 ? idxGreen + requiredOffset : -1;
  const idxProtection = section.search(/branch\s+protection\s+rule/i);

  assert.ok(idxWorkflow >= 0, 'rollout section must mention the workflow merge step');
  assert.ok(idxGreen > idxWorkflow, 'rollout section must mention 3 green PR runs after workflow merge');
  assert.ok(idxRequired > idxGreen, 'rollout section must mention requiring the status check after 3 green runs');
  assert.ok(idxProtection > idxWorkflow, 'rollout section must mention the branch protection rule');
  assert.ok(
    idxRequired > idxGreen && idxProtection >= idxGreen,
    'rollout steps must appear in order: workflow → 3 green PRs → required check → branch protection rule'
  );
});

test('.github/CODEOWNERS exists and assigns @D0n9X1n as default owner', () => {
  assert.ok(fs.existsSync(codeowners), '.github/CODEOWNERS must exist');
  const body = read(codeowners).trim();
  assert.ok(body.length > 0, 'CODEOWNERS must not be empty');
  assert.ok(
    /^\s*\*\s+@D0n9X1n\b/m.test(body),
    'CODEOWNERS must contain a `* @D0n9X1n` default rule'
  );
});

test('.github/PULL_REQUEST_TEMPLATE.md adds an `npm run test` checklist item', () => {
  assert.ok(fs.existsSync(prTemplate), '.github/PULL_REQUEST_TEMPLATE.md must exist');
  const body = read(prTemplate);
  assert.ok(
    /-\s+\[\s?\]\s+.*`npm run test`/.test(body),
    'PR template must contain a checklist line referencing `npm run test`'
  );
});

test('the security wiki documents saved keys and rebuilds in both languages', () => {
  wikiPair('Security-Model', (body, zh) => {
    documents(body, 'autoSave', 'stableSalt', 'IndexedDB', 'permalink', 'Cloudflare Pages', 'Vercel', 'Netlify', 'GitHub Actions',
      ...(zh ? ['默认关闭', '不可导出的 CryptoKey', 'HKDF 基础密钥', '格式 4 保存 AES-GCM 密钥', 'permalink 改变', '随机 nonce', '承诺值不匹配或 GCM 认证失败时清除缓存']
        : ['off by default', 'non-extractable CryptoKey', 'HKDF base key for format 5', 'AES-GCM key for format 4',
          'Changing the permalink invalidates the cache', 'fresh random nonce', 'commitment mismatch or GCM authentication failure evicts the key']));
  });
});

test('Both READMEs use only valid, this-repo badges (no stale legacy-fork pointers)', () => {
  // The README header lists badges. Every badge must:
  //   (1) point at THIS repository or this npm package — not the
  //       upstream legacy `MikeCoder/hexo-blog-encrypt` fork that
  //       hasn't been rebuilt since 2023; and
  //   (2) actually exist as a render-able shield (shields.io URL or
  //       a GitHub workflow badge SVG).
  // Concretely we forbid the two stale Scrutinizer badges and require
  // the four core "always-green" badges (release / npm / license /
  // Tests workflow). This test fails closed if any future contributor
  // re-adds the dead badges or drops a core one.
  const FORBIDDEN_BADGE_HOSTS = [
    'scrutinizer-ci.com',
    'MikeCoder/hexo-blog-encrypt'
  ];
  const REQUIRED_BADGE_PATTERNS = [
    /img\.shields\.io\/github\/v\/release\/D0n9X1n\/hexo-blog-encrypt/, // release
    /img\.shields\.io\/npm\/v\/hexo-blog-encrypt/,                       // npm version
    /img\.shields\.io\/npm\/(?:l|dm)\/hexo-blog-encrypt/,                // license / downloads (npm)
    /actions\/workflows\/test\.yml\/badge\.svg/,                         // CI workflow badge
    /badge\/demo-online-brightgreen/                                     // live-demo static badge
  ];
  for (const readme of ['ReadMe.md', 'ReadMe.zh.md']) {
    const body = read(path.join(repoRoot, readme));
    // Restrict the check to actual badge lines — `[![alt](shield-url)](link)`.
    // The intro area legitimately references the upstream repo and historical
    // issues there for context; we only forbid stale badges, not all mentions.
    const badgeLines = body
      .split('\n')
      .filter((line) => /^\[!\[[^\]]+\]\([^)]+\)\]\(/.test(line));
    assert.ok(
      badgeLines.length >= REQUIRED_BADGE_PATTERNS.length,
      `${readme} must have at least ${REQUIRED_BADGE_PATTERNS.length} badge lines, found ${badgeLines.length}`
    );
    const header = badgeLines.join('\n');

    for (const forbidden of FORBIDDEN_BADGE_HOSTS) {
      assert.ok(
        !header.includes(forbidden),
        `${readme} badges must not reference ${forbidden} (legacy fork or dead service)`
      );
    }
    for (const required of REQUIRED_BADGE_PATTERNS) {
      assert.ok(
        required.test(header),
        `${readme} badges must contain one matching ${required}`
      );
    }
  }
});

test('release.yml uses npm OIDC trusted publishing (no long-lived NPM_TOKEN secret)', () => {
  // Trusted publishing exchanges a short-lived GitHub Actions OIDC
  // token for npm publish authority — no NPM_TOKEN to rotate, leak,
  // or accidentally print. This test fails closed if a future commit
  // re-introduces the long-lived secret pattern.
  const releaseYml = path.join(repoRoot, '.github', 'workflows', 'release.yml');
  assert.ok(fs.existsSync(releaseYml), '.github/workflows/release.yml must exist');
  const body = read(releaseYml);

  // The workflow must NOT pass the legacy token to the publish step.
  // Comments mentioning the names are fine (they explain we're not using
  // them); we look only at non-comment lines.
  const codeLines = body
    .split('\n')
    .filter((line) => !line.trim().startsWith('#'));
  const code = codeLines.join('\n');

  assert.ok(
    !/secrets\.NPM_TOKEN/.test(code),
    'release.yml must not reference secrets.NPM_TOKEN — use OIDC trusted publishing instead'
  );
  assert.ok(
    !/NODE_AUTH_TOKEN\s*:/.test(code),
    'release.yml must not set NODE_AUTH_TOKEN env on the publish step — OIDC supersedes it'
  );

  // Required positive markers: id-token: write permission and a publish
  // command with --provenance (provenance + OIDC are the trusted-publish
  // contract).
  assert.ok(
    /id-token:\s*write/.test(body),
    'release.yml must grant `id-token: write` for OIDC token exchange'
  );
  assert.ok(
    /npm publish.*--provenance/.test(body),
    'release.yml must publish with --provenance'
  );
});

test('publish-gh-packages.yml uses GITHUB_TOKEN, not a long-lived PAT', () => {
  // The GitHub Packages mirror workflow must rely solely on the
  // auto-provided GITHUB_TOKEN (with permissions: packages: write
  // declared inline). A future contributor must not be able to silently
  // swap in a personal-access-token-shaped secret.
  const ghPkgYml = path.join(repoRoot, '.github', 'workflows', 'publish-gh-packages.yml');
  assert.ok(fs.existsSync(ghPkgYml), '.github/workflows/publish-gh-packages.yml must exist');
  const body = read(ghPkgYml);

  // Required positive markers.
  assert.ok(
    /packages:\s*write/.test(body),
    'publish-gh-packages.yml must grant `packages: write` for GH Packages publish'
  );
  assert.ok(
    /id-token:\s*write/.test(body),
    'publish-gh-packages.yml must grant `id-token: write` for --provenance'
  );
  assert.ok(
    /secrets\.GITHUB_TOKEN/.test(body),
    'publish-gh-packages.yml must use the auto-provided secrets.GITHUB_TOKEN for npm auth'
  );
  assert.ok(
    /npm publish.*--provenance/.test(body),
    'publish-gh-packages.yml must publish with --provenance'
  );
  assert.ok(
    /@d0n9x1n\/hexo-blog-encrypt/.test(body),
    'publish-gh-packages.yml must publish under the @d0n9x1n scope (GH Packages requires owner-scoped names)'
  );

  // Forbid PAT-shaped secret names. GH Packages publish should never
  // need a long-lived token because GITHUB_TOKEN already has the
  // packages: write scope when declared above.
  const codeLines = body
    .split('\n')
    .filter((line) => !line.trim().startsWith('#'));
  const code = codeLines.join('\n');
  for (const forbidden of [
    /secrets\.NPM_TOKEN/,
    /secrets\.GH_PACKAGES_TOKEN/,
    /secrets\.PAT/,
    /secrets\.PERSONAL_ACCESS_TOKEN/
  ]) {
    assert.ok(
      !forbidden.test(code),
      `publish-gh-packages.yml must not reference ${forbidden} — GITHUB_TOKEN with packages: write is enough`
    );
  }
});

test('wiki/ is the only documentation source and CLAUDE.md points at it', () => {
  // The repo's contract: wiki/ at the repository root is the only
  // documentation source (no docs/ folder). CLAUDE.md is a thin pointer that
  // orients Claude Code to the English wiki pages and lists the
  // non-negotiables. Pairs, links and Home navigation are checked by
  // scripts/check-wiki.py.
  assert.ok(!fs.existsSync(path.join(repoRoot, 'docs')), 'docs/ must not exist; use wiki/');
  const wikiDir = path.join(repoRoot, 'wiki');
  const required = ['Architecture.md', 'Release-Process.md', 'Development.md', 'Theme-Authoring.md'];
  for (const name of required) {
    const p = path.join(wikiDir, name);
    assert.ok(fs.existsSync(p), `wiki/${name} must exist (source-of-truth page)`);
    const body = read(p);
    assert.ok(
      body.length > 500,
      `wiki/${name} must contain real content (> 500 bytes), got ${body.length}`
    );
    const chinese = name.replace(/\.md$/, '-zh-CN.md');
    assert.ok(fs.existsSync(path.join(wikiDir, chinese)), `wiki/${chinese} must exist`);
  }

  const claudeMd = path.join(repoRoot, 'CLAUDE.md');
  assert.ok(fs.existsSync(claudeMd), 'CLAUDE.md must exist');
  const body = read(claudeMd);

  // Must link to each core English page, and never to Chinese pages
  // (routine agent context loads English only).
  for (const name of required) {
    assert.ok(
      body.includes(`wiki/${name}`),
      `CLAUDE.md must link to wiki/${name}`
    );
  }
  assert.doesNotMatch(body.split('**Canonical')[0], /-zh-CN\.md/, 'CLAUDE.md read-first list must be English only');

  // Must stay a pointer, not a duplicate. ≤ 100 lines keeps it skimmable
  // and forces details into wiki/.
  const lines = body.split('\n').length;
  assert.ok(
    lines <= 100,
    `CLAUDE.md must stay ≤ 100 lines (a pointer file), got ${lines}`
  );
});

test('wiki/Release-Process.md documents both registries and the OIDC + GH Packages flows', () => {
  // Release-Process.md is the single maintainer-facing reference. It must
  // cover BOTH publish targets (npmjs canonical + GH Packages mirror)
  // and call out the OIDC trusted-publishing setup that release.yml
  // depends on. Reviewers should be able to reach for one doc, not two.
  const body = read(path.join(repoRoot, 'wiki', 'Release-Process.md'));
  const required = [
    /npmjs\.com/i,
    /github packages/i,
    /OIDC|trusted publish/i,
    /provenance/i,
    /@d0n9x1n\/hexo-blog-encrypt/,
    /publish-gh-packages\.yml/,
    /release\.yml/
  ];
  for (const re of required) {
    assert.ok(
      re.test(body),
      `wiki/Release-Process.md must mention ${re}`
    );
  }
});

test('maintainer docs describe the actual production package and IIFE bundle', () => {
  for (const file of ['wiki/Architecture.md', 'CLAUDE.md']) {
    const body = read(path.join(repoRoot, file));
    const section = body.slice(body.search(/Tarball whitelist|Don't ship dev-only/));
    assert.ok(section.includes('`src/server/`'), `${file} must retain server runtime sources`);
    assert.ok(section.includes('`src/browser/`'), `${file} must distinguish browser build sources`);
  }
  const architecture = read(path.join(repoRoot, 'wiki/Architecture.md'));
  assert.match(architecture, /IIFE/);
  assert.doesNotMatch(architecture, /single ESM bundle|Browser side is ESM/);
});

test('PR checklist matches the current theme and crypto module contract', () => {
  const body = read(prTemplate);
  assert.ok(body.includes(REQUIRED_PLACEHOLDERS.length + ' `{{hbe...}}`'));
  assert.match(body, /7 `data-\*`/);
  assert.doesNotMatch(body, /`lib\/hbe\.js`/);
  assert.ok(body.includes('src/server/crypto.js'));
  assert.ok(body.includes('src/browser/crypto.js'));
});

test('release guidance follows the automated GitHub Release job', () => {
  const body = read(path.join(repoRoot, 'wiki/Release-Process.md'));
  assert.match(body, /automatically (?:creates|create).*GitHub Release|GitHub Release.*automatically/i);
  assert.doesNotMatch(body, /gh release create|workflow only publishes/);
  assert.match(body, /re-?run[^\n]*same (?:tagged )?commit|same (?:tagged )?commit[^\n]*re-?run/i);
});

test('the callback guide documents script ordering and links the working demo', () => {
  wikiPair('Callbacks-and-MathJax', body => documents(body, '/demo/script-order/', 'hexo-blog-decrypt', 'async', '15', 'type="module"'));
});

test('Claude Code config is limited to CLAUDE.md and the user-facing skill', () => {
  // Only CLAUDE.md configures Claude Code in this repo. No committed
  // settings, plugin manifests, or other coding-CLI instruction files.
  for (const rel of [
    '.claude/settings.json',
    '.claude-plugin',
    'plugins',
    '.github/copilot-instructions.md',
    'AGENTS.md',
    '.cursorrules',
    'GEMINI.md',
  ]) {
    assert.ok(!fs.existsSync(path.join(repoRoot, rel)), `${rel} must not be committed`);
  }
  assert.deepEqual(fs.readdirSync(path.join(repoRoot, 'skills')), ['hexo-encrypt-toc']);
  assert.deepEqual(fs.readdirSync(path.join(repoRoot, 'skills', 'hexo-encrypt-toc')), ['SKILL.md']);
});

test('SP4: eleven shipped theme wrapper contracts', () => {
  const names = 'blink card default flip minimal shrink surge terminal up wave xray'.split(' ');
  assert.deepEqual(require('./helpers/buildSite').discoverThemes(), names);
  for (const name of names) {
    const h = read(path.join(repoRoot, `lib/hbe.${name}.html`));
    const w = h.match(/<div class="hbe hbe-container" id="hexo-blog-encrypt"[^>]*>/)[0];
    assert.deepEqual([...new Set(h.match(/\{\{hbe\w+\}\}/g))].sort(), [...REQUIRED_PLACEHOLDERS].sort());
    assert.deepEqual(w.match(/\bdata-[\w-]+(?==)/g).sort(), [...REQUIRED_DATA_ATTR_NAMES].sort());
    for (const [a, t] of Object.entries({
      'hbe-format': 'Format',
      wpm: 'WrongPassMessage',
      whm: 'WrongHashMessage',
      salt: 'Salt',
      nonce: 'Nonce',
      'kdf-iterations': 'KdfIterations',
      'auto-save': 'AutoSave',
    })) {
      assert.ok(w.includes(`data-${a}="{{hbe${t}}}"`));
    }
    for (const slot of [
      '<form id="hbeForm" class="hbe hbe-form">',
      `class="hbe hbe-input hbe-input-${name}${['minimal', 'card', 'terminal'].includes(name) ? '' : ' hbe-classic'}"`,
      `class="hbe hbe-input-field hbe-input-field-${name}" type="password" id="hbePass"`,
      `<label class="hbe hbe-input-label hbe-input-label-${name}" for="hbePass">`,
      `<span class="hbe hbe-input-label-content hbe-input-label-content-${name}">{{hbeMessage}}</span>`,
      '<button class="hbe hbe-button{{hbeButtonClass}}" type="submit"><span class="hbe hbe-button-text">{{hbeButtonText}}</span></button>',
      '<div class="hbe hbe-error" role="alert"></div>',
    ]) {
      assert.ok(h.includes(slot), `${name}: ${slot}`);
    }
    assert.match(h, /<script id="hbeData" type="hbeData">\s*\{\{hbeEncryptedData\}\}\s*<\/script>/);
    assert.doesNotMatch(h, /\s(?:on\w+|style|aria-live|data-content)\s*=/i);
    const svgs = h.match(/<svg\b[^>]*>/g) || [];
    assert.equal(svgs.length, Number(['wave', 'surge', 'xray'].includes(name)));
    for (const tag of svgs) {
      assert.match(tag, /\bwidth="300%"/);
      assert.match(tag, /viewBox="0 0 1200 60"/);
      assert.match(tag, /aria-hidden="true"/);
      assert.match(tag, /focusable="false"/);
    }
  }
  assert.doesNotMatch(read(path.join(repoRoot, 'tests/fixtures/themes/hbe.default.html')), /aria-live=/);
});

const THEME_NAMES = require('./helpers/buildSite').discoverThemes();
for (const n of THEME_NAMES) {
  test('theme demo source ' + n, () => {
    const md = read(path.join(repoRoot, `demo/source/_posts/theme-${n}.md`));
    const parts = md.split('<!-- more -->');
    assert.equal(parts.length, 2);
    for (const line of [`permalink: /demo/theme/${n}/`, `theme: ${n}`, '  - theme-demo', 'encrypt: true', 'password: hello']) {
      assert.ok(parts[0].split('\n').includes(line));
    }
    assert.ok(parts[0].includes('public preview text'));
    assert.ok(!parts[0].includes('the eagle has landed'));
    assert.match(parts[1], /the eagle has landed/);
    assert.doesNotMatch(md, /PBKDF2|\bv4\b|250[ ,_]000|animates the unlock|reveals the content with|blinking-cursor/i);
    if (n === 'blink' || n === 'flip') assert.doesNotMatch(md, /stepped lift|tilts the password label/i);
    if (n === 'default') documents(md, 'scrypt', 'HKDF', 'AES-256-GCM');
  });
}

// Check each translation against the same wire, asset and navigation contracts.
const THEME_LABELS = THEME_NAMES.map(n => `\`${n}\``);
const POLICY = 'https://github.com/D0n9X1n/hexo-blog-encrypt/blob/master/SECURITY.md';
const SERVED = ['css/hbe.<hex10>.css', 'lib/hbe.<hex10>.js', 'SHA-384'];
const KDF_DEFAULTS = ['scrypt', '32768', 'pbkdf2-sha256', '600000', 'pbkdf2-sha512', '220000'];
const GALLERY = THEME_NAMES.map(n => `](https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/${n}/)`);

function documents(body, ...facts) {
  for (const fact of facts) assert.ok(body.includes(fact), `missing ${fact}`);
}

function wikiPair(page, check) {
  for (const suffix of ['', '-zh-CN']) {
    const file = `${page}${suffix}.md`;
    try {
      check(read(path.join(repoRoot, 'wiki', file)), suffix);
    } catch (cause) {
      throw new Error(`${file}: ${cause.message}`, { cause });
    }
  }
}

test('SonicTerm-style sidebar and both Home pages share three ordered topic groups', () => {
  const groups = [
    ['User guide', '用户手册', ['Getting-Started', 'Configuration-Reference', 'Tag-Based-Encryption', 'Themes', 'Callbacks-and-MathJax', 'Encrypted-TOC', 'Troubleshooting', 'FAQ']],
    ['How the plugin works', '插件原理', ['Architecture', 'Security-Model', 'Browser-Support']],
    ['Build and contribute', '构建与贡献', ['Development', 'Theme-Authoring', 'Release-Process', 'Wiki-Publication', 'Home']],
  ];
  const blocks = read(path.join(repoRoot, 'wiki/_Sidebar.md')).trim().split('</details>');
  wikiPair('Home', (body, suffix) => {
    const lang = suffix ? 1 : 0;
    const headings = [...blocks[lang].matchAll(/^\*\*([^*]+)\*\*$/gm)];
    assert.deepEqual(headings.map(h => h[1]), groups.map(g => g[lang]));
    const homeHeadings = [...body.matchAll(/^### (.+)$/gm)];
    assert.deepEqual(homeHeadings.map(h => h[1]), groups.map(g => g[lang]));
    const links = s => [...s.matchAll(/^- \[[^\]]+\]\(([^)]+)\)/gm)].map(m => m[1]);
    groups.forEach((group, i) => {
      const expected = group[2].map(stem => stem + suffix);
      const section = blocks[lang].slice(headings[i].index, headings[i + 1]?.index);
      assert.deepEqual(links(section), expected);
      const homeSection = body.slice(homeHeadings[i].index, homeHeadings[i + 1]?.index).split('\n## ')[0];
      assert.deepEqual(links(homeSection), expected.filter(stem => stem !== 'Home' + suffix));
    });
  });
});

test('both quick starts feature only the hero image and terminal demo', () => {
  const image = 'https://raw.githubusercontent.com/D0n9X1n/hexo-blog-encrypt/master/assets/readme/hero.webp';
  const demo = 'https://d0n9x1n.github.io/hexo-blog-encrypt/demo/theme/terminal/';
  for (const name of ['ReadMe.md', 'ReadMe.zh.md']) {
    const body = read(path.join(repoRoot, name));
    const screenshots = [...body.matchAll(/\[!\[([^\]]+)\]\(([^)]+\.webp)\)\]\(([^)]+)\)/g)];
    assert.deepEqual(screenshots.map(([, , src, href]) => [src, href]), [[image, demo]], name);
    assert.match(screenshots[0][1], name === 'ReadMe.md' ? /locked.+unlocked/i : /锁定.+解锁/, name);
    assert.ok(body.indexOf(demo) < screenshots[0].index && screenshots[0].index < body.indexOf('npm install'), name);
    assert.match(body, /^theme: terminal$/m);
    assert.ok(body.indexOf('npm install') < body.indexOf(name === 'ReadMe.md' ? '## Before you deploy' : '## 部署前检查'), name);
  }
  const bytes = fs.readFileSync(path.join(repoRoot, 'assets/readme/hero.webp'));
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  // Extended (VP8X) WebP: alpha keeps the rounded corners clean on light and dark GitHub pages.
  assert.equal(bytes.toString('ascii', 12, 16), 'VP8X');
  assert.ok(bytes[20] & 0x10, 'hero.webp has an alpha channel');
  assert.deepEqual([bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1], [1920, 960]);
  assert.ok(bytes.length < 150 * 1024, `hero.webp is ${bytes.length} bytes`);
  assert.equal(fs.existsSync(path.join(repoRoot, 'assets/readme/terminal.webp')), false);
});

test('wiki publication describes the unpaired bilingual navigation mirror', () => {
  wikiPair('Wiki-Publication', (body, zh) => {
    documents(body, '_Sidebar.md', '<details open>', '<details>', 'Home', 'Home-zh-CN', zh ? '逐字节' : 'byte-identical');
  });
});

test('security model separates envelope authentication from host and offline threats', () => {
  wikiPair('Security-Model', (body, zh) => {
    documents(body, POLICY, ...KDF_DEFAULTS, 'HKDF-SHA256', '92', 'Padmé', 'XSS', 'IndexedDB', 'CryptoKey', zh ? '离线' : 'offline');
    assert.doesNotMatch(body, /please open a GitHub issue|请提交 GitHub issue/i);
  });
});

test('architecture distinguishes package inputs, integrity of emitted assets, and the two readers', () => {
  wikiPair('Architecture', body => documents(body, ...SERVED, 'lib/hbe.style.css', 'lib/hbe.bundle.js', 'sourceMappingURL', 'IIFE',
    'data-hbe-format="5"', 'HKDF', 'Padmé', 'IndexedDB', 'CryptoKey', 'AES-GCM', '92'));
});

test('configuration reference lists bounded KDF profiles and still-supported aliases', () => {
  wikiPair('Configuration-Reference', (body, zh) => {
    documents(body, ...KDF_DEFAULTS, '8192–262144', '1–32', '1–16', '100000–10000000', 'log2(N) < 16*r', '128*r*N ≤ 128 MiB', 'N*r*p ≤ 1048576', ...THEME_LABELS, 'IndexedDB', 'v4.2.0');
    for (const [old, current] of [['wrong_hash_message', 'wrong_pass_message'], ['template', 'theme']]) {
      const row = body.split('\n').find(l => l.startsWith(`| \`${old}\` |`));
      assert.ok(row?.includes(`\`${current}\``));
      assert.match(row, zh ? /弃用/ : /deprecated/i);
      assert.doesNotMatch(row, /removed|移除/);
    }
  });
});

test('theme gallery links every shipped prompt and documents actual template tokens', () => {
  wikiPair('Themes', body => {
    documents(body, ...GALLERY, ...REQUIRED_PLACEHOLDERS, 'PLACEHOLDERS', 'src/server/template.js', '--hbe-accent',
      'prefers-color-scheme', '[data-theme="dark"]', '.dark-mode', '[data-user-color-scheme="dark"]', '[data-theme="light"]', 'prefers-reduced-motion');
    assert.doesNotMatch(body, /__abstract__|__message__|__decrypt_button__|ALLOWED_SLOTS/);
  });
});

test('theme authoring describes the format 5 wrapper and accessible styling in both languages', () => {
  wikiPair('Theme-Authoring', body => {
    documents(body, ...REQUIRED_PLACEHOLDERS, ...REQUIRED_DATA_ATTR_NAMES, ...THEME_LABELS,
      'scrypt', 'PBKDF2', 'IndexedDB', 'role="alert"', 'aria-hidden="true"', ':focus-visible', 'prefers-reduced-motion');
    assert.doesNotMatch(body, /aria-live="polite"|250000/);
    assert.ok(body.split('\n').length <= 200);
  });
});

test('home introduces the sidebar, current defaults and tested engines without losing navigation', () => {
  wikiPair('Home', (body, suffix) => {
    documents(body, '`_Sidebar.md`', 'scrypt', 'IndexedDB', ...THEME_LABELS, 'Chromium', 'Firefox', 'WebKit', 'Hexo 7', 'Hexo 8',
      `](Wiki-Publication${suffix})`, 'hexo-encrypt-toc');
    assert.doesNotMatch(body, /\]\(_Sidebar/);
  });
});

test('troubleshooting diagnoses stale assets and forgets keys without exporting them', () => {
  wikiPair('Troubleshooting', body => {
    documents(body, 'data-hbe-format="5"', ...SERVED, 'IndexedDB', '`keys`', 'window.hexoBlogEncrypt.forget(target?)', 'Promise<boolean>', POLICY);
    assert.doesNotMatch(body, /localStorage\.getItem|exportKey\s*\(/);
  });
});

test('FAQ distinguishes encrypted body from metadata and bundle budget from transfer size', () => {
  wikiPair('FAQ', (body, zh) => {
    documents(body, ...KDF_DEFAULTS, ...SERVED, '16 KiB', 'abstract', '<!-- more -->', zh ? '前后' : 'both sides', 'IndexedDB');
    assert.doesNotMatch(body, /250[ ,_]000|\b30 ms|5 KB/);
  });
});

test('getting started verifies an encrypted format 5 build and points to its eleven-theme gallery', () => {
  wikiPair('Getting-Started', (body, suffix) => documents(body, 'v4.2.0', 'data-hbe-format="5"', suffix ? '格式 4' : 'format 4',
    'grep', 'public/', 'abstract', '<!-- more -->', '11', `](Themes${suffix})`, `](Configuration-Reference${suffix})`));
});

test('development documents the release tooling and independent CI matrices', () => {
  wikiPair('Development', body => documents(body, 'release-tooling', 'scripts/test-resolve-gh-pkg-ref.sh', 'Node 18', 'node --test',
    'Chromium', 'Firefox', 'WebKit', 'Hexo 7', 'Hexo 8', '11'));
});

test('browser support describes tested engines, CSP-safe scrypt and optional storage', () => {
  wikiPair('Browser-Support', body => {
    documents(body, 'Chromium', 'Firefox', 'WebKit', 'Hexo 7', 'Hexo 8', 'JavaScript', 'scrypt', 'CSP', 'IndexedDB', 'HTTPS', 'Web Crypto');
    assert.doesNotMatch(body, /Safari[^\n]*14\+|iOS Safari ≥/);
  });
});

test('browser support describes the frame-aware scheduler without promising a cached speedup', () => {
  wikiPair('Browser-Support', (body, zh) => {
    documents(body, 'scheduler.yield()', 'requestAnimationFrame', zh ? '定时器' : 'timer', zh ? '缓存' : 'cached');
  });
});

test('release procedure retries only matching tags and documents the active demo verification gate', () => {
  wikiPair('Release-Process', body => {
    documents(body, 'Node 24', 'npm@11.21.3', '22.14.0', '11.5.1', 'gh workflow run publish-gh-packages.yml --ref vX.Y.Z',
      '-f tag=vX.Y.Z', 'gh workflow run deploy-demo.yml --ref master', 'node scripts/verify-demo.js demo/public',
      'demo/source/assets/script-order-widget.js', '#279', ...SERVED, '11', 'data-hbe-format="5"', 'forget(root)');
    assert.doesNotMatch(body, /gh workflow run publish-gh-packages\.yml --ref master|npm@\^11/);
  });
});

test('both READMEs list shipped themes together and link to the reference pages', () => {
  for (const [name, suffix] of [['ReadMe.md', ''], ['ReadMe.zh.md', '-zh-CN']]) {
    const body = read(path.join(repoRoot, name));
    const line = body.split('\n').find(l => l.includes('/demo/theme/default/') && l.includes('/demo/theme/xray/'));
    assert.deepEqual([...(line || '').matchAll(/\/demo\/theme\/([a-z-]+)\//g)].map(m => m[1]), THEME_NAMES);
    documents(body, ...GALLERY, POLICY, ...['Security-Model', 'Configuration-Reference', 'Troubleshooting'].map(p => `wiki/${p}${suffix})`));
    assert.doesNotMatch(body, /<details>|\*\*(?:Classic|Legacy|Modern|经典|旧版|现代)[:：]|HKDF|IndexedDB|toc\(post\.origin/);
  }
});

test('agent pointer distinguishes package and wire versions and names the sole pair exception', () => {
  documents(read(path.join(repoRoot, 'CLAUDE.md')), packageVersion, 'wire format 5', 'scrypt', 'AES-256-GCM', '_Sidebar.md');
});

test('upgrade guidance separates legacy read limits from new build limits', () => {
  wikiPair('Getting-Started', (body, zh) => {
    documents(body, '2147483647', '100000–10000000', '16 MiB', 'IndexedDB', zh ? '旧版脚本' : 'Older bundles');
  });
});

test('password guidance does not advertise encrypt.password alone as a filter trigger', () => {
  wikiPair('Configuration-Reference', body => {
    const passwordRow = body.split('\n').find(line => line.startsWith('| `password` |'));
    assert.ok(passwordRow?.includes('tags[].password'));
    assert.ok(!passwordRow.includes('encrypt.password'), 'filter requires a post password or a matching tag');
  });
  for (const name of ['ReadMe.md', 'ReadMe.zh.md']) {
    const body = read(path.join(repoRoot, name));
    assert.match(body, /password: "your-own-long-passphrase"[\s\S]*?password: \{ env: POST_PASSWORD \}/);
    assert.doesNotMatch(body, /`encrypt\.password`/);
  }
});

test('both READMEs keep a short plain deploy checklist that links the format FAQ', () => {
  const cases = [
    { name: 'ReadMe.md', heading: '## Before you deploy', old: 'What to know before publishing', faq: 'wiki/FAQ#what-are-format-4-and-format-5' },
    { name: 'ReadMe.zh.md', heading: '## 部署前检查', old: '发布前须知', faq: 'wiki/FAQ-zh-CN#格式-4-和格式-5-是什么' },
  ];
  for (const { name, heading, old, faq } of cases) {
    const body = read(path.join(repoRoot, name));
    assert.ok(!body.includes(old), `${name}: unclear heading removed`);
    const start = body.indexOf(heading);
    assert.ok(start > 0, `${name}: ${heading}`);
    const intro = body.slice(start).split(/\n\*\*\[/, 1)[0];
    assert.ok(intro.trim().split('\n').length <= 20, `${name}: short`);
    assert.match(intro, /```sh\nnpx hexo clean && npx hexo generate\n```[\s\S]*`public\/`/, `${name}: build-and-upload example`);
    assert.match(intro, /`https:\/\/blog\.example\.com\/`[\s\S]*`http:\/\/localhost:4000\/`/, `${name}: HTTPS example`);
    assert.ok(intro.includes('autoSave'), `${name}: shared-device setting`);
    assert.match(intro, name === 'ReadMe.md' ? /key, not (?:the |your )?password/ : /密钥[，、]而不是密码/);
    assert.ok(intro.includes(faq), `${name}: links the format FAQ`);
    assert.doesNotMatch(intro, /scrypt|AES-256-GCM|HKDF|\| --- \|/, `${name}: no jargon or tables up front`);
  }
});

test('FAQ explains format 4 and format 5 with a version table and a check command', () => {
  wikiPair('FAQ', (body, zh) => {
    const heading = zh ? '## 格式 4 和格式 5 是什么' : '## What are format 4 and format 5';
    const at = body.indexOf(heading);
    assert.ok(at > 0, heading);
    const section = body.slice(at, body.indexOf('\n## ', at + 3));
    assert.match(section, /v4\.0[^\n]*\| 4 \|[^\n]*\n[^\n]*v4\.2[^\n]*\| 5 \|/);
    assert.match(section, /v3[^\n]*\n/);
    documents(section, 'data-hbe-format', 'grep', 'hexo clean', 'v4.1.0', 'v4.2.1');
    assert.match(section, zh ? /没有.*格式标记/ : /no numbered format marker/i);
    assert.doesNotMatch(section, /v4\.2 and later|v4\.2 及以后|always writes the newest|总会.*最新格式/i);
  });
});

test('demo gallery page links every theme demo and stays public', () => {
  const md = read(path.join(repoRoot, 'demo/source/themes/index.md'));
  assert.match(md.split('\n---\n', 1)[0], /^permalink: demo\/themes\/$/m, 'publish at the gallery URL linked from the READMEs');
  assert.doesNotMatch(md, /^(password|encrypt):/m);
  assert.doesNotMatch(md, /the eagle has landed/);
  const entries = [...md.matchAll(/^\| \[`([a-z-]+)`\]\(\/hexo-blog-encrypt\/demo\/theme\/([a-z-]+)\/\)/gm)];
  assert.deepEqual(entries.map(([, label, target]) => [label, target]), THEME_NAMES.map(n => [n, n]));
  assert.ok(md.includes('hello'));
});
