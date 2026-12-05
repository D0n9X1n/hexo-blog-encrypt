'use strict';

const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test, expect } = require('./fixtures');

const fixture = readFileSync(join(__dirname, '../fixtures/themes/copied-4.1.html'), 'utf8');
for (const [, theme, widget] of fixture.matchAll(/<template id="(\w+)">\n([\s\S]*?)\n<\/template>/g)) {
  test(`copied 4.1 ${theme}: readable stable fallback for the original DOM`, async ({ page }) => {
    const url = `/encrypted-${theme}/`;
    await page.route('**' + url, async route => {
      const response = await route.fetch();
      const html = (await response.text()).replace(/<div class="hbe hbe-input\b[^>]*>[\s\S]*?<\/div>/, widget);
      await route.fulfill({ response, body: html });
    });
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(url);
    const box = page.locator('.hbe-input'), input = box.locator('input');
    await expect(input).toHaveAccessibleName('Copied template label');
    let idle;
    for (const motion of ['no-preference', 'reduce']) {
      await page.emulateMedia({ reducedMotion: motion });
      for (const state of ['idle', 'focus', 'filled', 'busy', 'disabled']) {
        if (state === 'idle') { await input.fill(''); await input.blur(); }
        if (state === 'focus') await input.focus();
        if (state === 'filled') { await input.fill('visible dots'); await input.blur(); }
        if (state === 'busy' || state === 'disabled') {
          await input.evaluate((f, busy) => { f.form.setAttribute('aria-busy', String(busy)); f.disabled = true; }, state === 'busy');
        }
        const shot = await box.evaluate(async el => {
          el.getBoundingClientRect();
          await Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished));
          const f = el.querySelector('input'), l = f.labels[0], face = l.firstElementChild;
          const g = el.querySelector('svg'), style = e => getComputedStyle(e);
          const r = document.createRange(); r.selectNodeContents(face);
          const ink = r.getBoundingClientRect(), window = l.getBoundingClientRect(), field = f.getBoundingClientRect();
          // The fixture's canvas is painted explicitly, including when a theme
          // leaves the field transparent. Resolve every pair against real paint.
          document.body.style.backgroundColor = 'var(--hbe-surface)';
          const canvas = style(document.body).backgroundColor;
          const bg = style(f).backgroundColor;
          const svg = g && g.getBoundingClientRect();
          return {
            nameFits: ink.top >= window.top - 1 && ink.bottom <= window.bottom + 1 && ink.left >= window.left - 1 && ink.right <= window.right + 1,
            legible: style(face).color !== canvas && style(f).getPropertyValue('-webkit-text-fill-color') !== (bg === 'rgba(0, 0, 0, 0)' ? canvas : bg),
            above: ink.bottom <= field.top, fieldVisible: style(f).opacity === '1' && style(f).visibility === 'visible',
            ruled: parseFloat(style(f).borderBottomWidth) > 0 && style(f).borderBottomStyle !== 'none',
            overflow: document.documentElement.scrollWidth > innerWidth,
            geometry: [field.x, field.y, field.width, field.height],
            svg: g && { position: style(g).position, aligns: Math.abs(svg.left - field.left) < 1 && Math.abs(svg.width - field.width) < 1,
              inRow: svg.top >= field.top - 1 && svg.bottom <= field.bottom + 1, visibility: style(g).visibility },
          };
        });
        const label = `${theme} ${state} ${motion}`;
        expect.soft(shot, label).toMatchObject({ nameFits: true, legible: true, above: true, fieldVisible: true, ruled: true, overflow: false });
        if (idle) expect.soft(shot.geometry, label).toEqual(idle);
        else idle = shot.geometry;
        if (shot.svg) expect.soft(shot.svg, label).toEqual({ position: 'absolute', aligns: true, inRow: true, visibility: state === 'disabled' ? 'hidden' : 'visible' });
      }
      await input.evaluate(f => { f.disabled = false; f.form.removeAttribute('aria-busy'); });
    }
  });
}
