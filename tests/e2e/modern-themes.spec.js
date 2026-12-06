'use strict';

// Readiness checks for every modern (non-classic) prompt, in both color
// schemes: labelled field, readable text and boundaries on the theme's own
// surface, long translated text at 300 px and 200%, RTL, forced colors, and
// a real wrong-then-right unlock.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('./fixtures');
const { discoverThemes } = require('../helpers/buildSite');

const lib = path.join(__dirname, '..', '..', 'lib');
const modern = discoverThemes().filter(
  (name) => !fs.readFileSync(path.join(lib, `hbe.${name}.html`), 'utf8').includes('hbe-classic'),
);
const kdfWait = { timeout: 15000 };
const long = 'Enter the password your friend sent you to read this article '.repeat(3);

function ratio(a, b) {
  const lum = (s) =>
    s.match(/[\d.]+/g).slice(0, 3)
      .map((n) => n / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test('modern themes are discovered', () => {
  expect(modern.length).toBeGreaterThanOrEqual(3);
  for (const name of ['minimal', 'card', 'terminal']) expect(modern).toContain(name);
});

for (const theme of modern) {
  for (const scheme of ['light', 'dark']) {
    test(`modern ${theme} ${scheme}: readable, labelled, unlocks`, async ({ page }) => {
      test.setTimeout(60000);
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(`/encrypted-${theme}/`);
      const canvas = scheme === 'dark' ? 'rgb(32, 42, 52)' : 'rgb(255, 255, 255)';
      await page.evaluate((bg) => { document.body.style.background = bg; }, canvas);
      const field = page.getByLabel(await page.locator('.hbe-input-label').innerText());
      await expect(field).toHaveAttribute('id', 'hbePass');

      // Every pair is measured against the color actually painted behind it.
      const pairs = await page.evaluate((bg) => {
        const css = (s) => getComputedStyle(document.querySelector(s));
        const behind = (s) => {
          for (let e = document.querySelector(s); e; e = e.parentElement) {
            const c = getComputedStyle(e).backgroundColor;
            if (c !== 'rgba(0, 0, 0, 0)') return c;
          }
          return bg;
        };
        const err = document.querySelector('.hbe-error');
        err.textContent = 'Wrong password';
        const out = {
          label: [css('.hbe-input-label').color, behind('.hbe-input-label'), 4.5],
          text: [css('#hbePass').color, behind('#hbePass'), 4.5],
          edge: [css('#hbePass').borderBottomColor, behind('.hbe-input'), 3],
          button: [css('.hbe-button').color, css('.hbe-button').backgroundColor, 4.5],
          buttonEdge: [css('.hbe-button').backgroundColor, behind('.hbe-form'), 3],
          error: [css('.hbe-error').color, behind('.hbe-error'), 4.5],
          errorEdge: [css('.hbe-error').borderTopColor, behind('.hbe-form'), 3],
        };
        err.textContent = '';
        return out;
      }, canvas);
      // Keyboard focus: the ring must stand out from what is behind the field.
      await page.locator('#hbePass').focus();
      pairs.focus = await page.evaluate((bg) => {
        const f = document.querySelector('#hbePass');
        let e = f.closest('.hbe-container');
        let c = getComputedStyle(e).backgroundColor;
        if (c === 'rgba(0, 0, 0, 0)') c = bg;
        return [getComputedStyle(f).outlineColor, c, 3];
      }, canvas);
      for (const [name, [fg, bg, min]] of Object.entries(pairs)) {
        expect(ratio(fg, bg), `${theme} ${scheme} ${name}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(min);
      }

      const input = page.locator('#hbePass');
      await input.fill('wrong');
      await input.press('Enter');
      const wpm = await page.locator('#hexo-blog-encrypt').getAttribute('data-wpm');
      await expect(page.getByRole('alert')).toHaveText(wpm, kdfWait);
      await input.fill('hello');
      await input.press('Enter');
      await expect(page.locator('.hbe-decrypted-content')).toBeVisible(kdfWait);
    });
  }

  for (const dir of ['ltr', 'rtl']) {
    test(`modern ${theme} ${dir}: long text fits 300px at 200%`, async ({ page }) => {
      await page.setViewportSize({ width: 300, height: 900 });
      await page.goto(`/encrypted-${theme}/`);
      const result = await page.evaluate(({ dir, long }) => {
        document.documentElement.dir = dir;
        document.documentElement.style.fontSize = '200%';
        document.body.style.margin = '0';
        const q = (s) => document.querySelector(s);
        q('.hbe-input-label-content').textContent = long;
        q('.hbe-button-text').textContent = long;
        q('.hbe-error').textContent = long;
        const box = q('.hbe-container').getBoundingClientRect();
        const inside = (s) => {
          const r = q(s).getBoundingClientRect();
          return r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
        };
        const field = q('#hbePass').getBoundingClientRect();
        const label = q('.hbe-input-label').getBoundingClientRect();
        return {
          scroll: document.documentElement.scrollWidth <= innerWidth,
          parts: ['.hbe-input-label', '#hbePass', '.hbe-button', '.hbe-error'].every(inside),
          apart: label.bottom <= field.top + 0.5,
          button: q('.hbe-button').getBoundingClientRect().height >= 44,
          align: getComputedStyle(q('.hbe-input-label')).textAlign,
        };
      }, { dir, long });
      expect(result).toEqual({ scroll: true, parts: true, apart: true, button: true, align: 'start' });
    });
  }

  test(`modern ${theme}: forced colors keep every boundary`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto(`/encrypted-${theme}/`);
    const sides = await page.locator('#hbePass').evaluate((e) => {
      const s = getComputedStyle(e);
      return ['Top', 'Right', 'Bottom', 'Left'].map((k) => s[`border${k}Style`]);
    });
    expect(sides).toEqual(['solid', 'solid', 'solid', 'solid']);
    await expect(page.locator('.hbe-button')).not.toHaveCSS('border-top-style', 'none');
  });
}
