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

// Composite CSS sRGB layers before computing their relative luminance. A
// transparent fill reveals the surface beneath it; it is not opaque black.
function ratio(foreground, backgrounds) {
  const paint = (color, under) => {
    const match = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(color);
    if (!match) throw new Error(`Unsupported computed sRGB color: ${color}`);
    const alpha = Number(match[4] ?? 1);
    return under.map((c, i) => Number(match[i + 1]) * alpha + c * (1 - alpha));
  };
  const bg = backgrounds.reduceRight((under, color) => paint(color, under), [255, 255, 255]);
  const lum = channels => channels.map(n => n / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const x = lum(paint(foreground, bg)), y = lum(bg);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test('contrast uses the painted color of transparent and translucent layers', () => {
  const white = 'rgb(255, 255, 255)', black = 'rgb(0, 0, 0)';
  const clear = 'rgba(0, 0, 0, 0)', halfBlack = 'rgba(0, 0, 0, 0.5)';
  expect(ratio(white, [clear, white])).toBe(1);
  expect(ratio(clear, [black])).toBe(1);
  expect(ratio(black, [halfBlack, white])).toBeCloseTo(5.28, 2);
  expect(ratio(halfBlack, [white])).toBeCloseTo(3.98, 2);
});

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
      const { pairs, borders, focusSurface } = await page.evaluate(() => {
        const css = (s) => getComputedStyle(document.querySelector(s));
        const behind = (selector) => {
          const layers = [];
          for (let el = document.querySelector(selector); el; el = el.parentElement) {
            layers.push(getComputedStyle(el).backgroundColor);
          }
          return layers;
        };
        const err = document.querySelector('.hbe-error');
        err.textContent = 'Wrong password';
        const out = {
          label: [css('.hbe-input-label').color, behind('.hbe-input-label'), 4.5],
          text: [css('#hbePass').color, behind('#hbePass'), 4.5],
          edge: [css('#hbePass').borderBottomColor, behind('.hbe-input'), 3],
          button: [css('.hbe-button').color, behind('.hbe-button'), 4.5],
          buttonEdge: [css('.hbe-button').backgroundColor, behind('.hbe-form'), 3],
          error: [css('.hbe-error').color, behind('.hbe-error'), 4.5],
          errorEdge: [css('.hbe-error').borderTopColor, behind('.hbe-form'), 3],
        };
        const border = (s, side) => [s[`border${side}Style`], parseFloat(s[`border${side}Width`])];
        const borders = { field: border(css('#hbePass'), 'Bottom'), alert: border(css('.hbe-error'), 'Top') };
        err.textContent = '';
        return { pairs: out, borders, focusSurface: behind('.hbe-input') };
      });
      for (const [name, [style, width]] of Object.entries(borders)) {
        expect(['none', 'hidden'], `${name} border style`).not.toContain(style);
        expect(width, `${name} border width`).toBeGreaterThan(0);
      }

      // Setup can autofocus the field. Tab back from the adjacent submit button.
      await page.locator('.hbe-button').focus();
      await page.keyboard.press('Shift+Tab');
      await expect(field).toBeFocused();
      const ring = await field.evaluate(el => {
        const s = getComputedStyle(el);
        return { visible: el.matches(':focus-visible'), style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor };
      });
      expect(ring.visible).toBe(true);
      expect(['none', 'hidden']).not.toContain(ring.style);
      expect(ring.width).toBeGreaterThanOrEqual(2);
      pairs.focus = [ring.color, focusSurface, 3];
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
    for (const control of ['#hbePass', '.hbe-button']) {
      const sides = await page.locator(control).evaluate(el => {
        const s = getComputedStyle(el);
        return ['Top', 'Right', 'Bottom', 'Left'].map(k => [s[`border${k}Style`], parseFloat(s[`border${k}Width`])]);
      });
      for (const [style, width] of sides) {
        expect(style, `${control} border style`).toBe('solid');
        expect(width, `${control} border width`).toBeGreaterThan(0);
      }
    }
  });
}
