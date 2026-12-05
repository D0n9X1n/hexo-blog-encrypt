'use strict';

const { test, expect } = require('./fixtures');
const { discoverThemes } = require('../helpers/buildSite');

for (const theme of discoverThemes()) {
  test('reading line ' + theme, async ({ page }) => {
    const url = `/encrypted-${theme}/`;
    await page.route('**' + url, async (r) => {
      const response = await r.fetch();
      await r.fulfill({ response, body: (await response.text()).replace('id="hbePass"', 'id="hbePass" value="restored"') });
    });
    await page.goto(url);
    const input = page.locator('#hbePass');
    const box = page.locator('.hbe-input');
    await expect(box).toHaveClass(/hbe-input--filled/);
    await input.blur();
    await expect(input).toHaveValue('restored');
    await expect(input).toHaveCSS('opacity', '1');
    await expect(input).toHaveAttribute('type', 'password');
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const scale of [1, 2]) {
        const result = await page.evaluate((scale) => {
          document.documentElement.style.fontSize = 100 * scale + '%';
          const q = (s) => document.querySelector(s);
          const f = q('input');
          const b = q('.hbe-button');
          const g = q('.hbe-graphic');
          const l = q('label');
          const x = q('.hbe-input');
          const err = q('.hbe-error');
          b.querySelector('span').textContent = '解密按钮';
          const rect = (e) => e.getBoundingClientRect();
          const rows = [];
          for (const state of ['empty', 'focused', 'filled']) {
            f.value = state === 'filled' ? 'autofilled' : '';
            f.dispatchEvent(new Event('input', { bubbles: true }));
            f.dispatchEvent(new Event('change', { bubbles: true }));
            if (state === 'focused') f.focus();
            else f.blur();
            const a = rect(f);
            const z = rect(b);
            const w = rect(x);
            const p = rect(l);
            const s = getComputedStyle(f);
            rows.push({
              field: a.height,
              width: a.width,
              label: p.bottom <= a.top + 1,
              start: getComputedStyle(l).textAlign,
              center: Math.abs(z.left + z.width / 2 - w.left - w.width / 2),
              below: z.top >= w.bottom - 1,
              action: z.height,
              svg: g ? rect(g).height : null,
              svgWidth: g ? rect(g).width : null,
              svgLeftError: g ? Math.abs(rect(g).left - a.left) : null,
              filled: x.classList.contains('hbe-input--filled'),
              visible:
                s.visibility === 'visible' &&
                s.opacity === '1' &&
                s.color !== 'transparent' &&
                s.color !== 'rgba(0, 0, 0, 0)' &&
                s.getPropertyValue('-webkit-text-fill-color') !== 'rgba(0, 0, 0, 0)' &&
                s.color !== s.backgroundColor,
              value: f.value,
              fit:
                [l, b, x].every((e) => e.scrollWidth <= e.clientWidth + 1 && rect(e).left >= 0 && rect(e).right <= innerWidth + 1) &&
                b.scrollHeight <= b.clientHeight + 1 &&
                document.documentElement.scrollWidth <= innerWidth,
            });
          }
          return {
            rows,
            sizes: [l, f, b, err].map((e) => parseFloat(getComputedStyle(e).fontSize)),
            empty: [
              rect(err).height,
              ...['paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight'].map(
                (k) => parseFloat(getComputedStyle(err)[k]),
              ),
            ],
          };
        }, scale);
        expect(result.sizes).toEqual([17, 17, 16, 15].map((n) => n * scale));
        expect(result.empty).toEqual(Array(9).fill(0));
        for (const [i, r] of result.rows.entries()) {
          expect(r.field).toBe(46 * scale);
          expect(r.width).toBeLessThanOrEqual(544 * scale);
          expect(r.label && r.below && r.fit && r.visible).toBe(true);
          expect(r.start).toBe('start');
          expect(r.center).toBeLessThanOrEqual(2);
          expect(r.action).toBeGreaterThanOrEqual(44 * scale);
          expect(r.filled).toBe(i === 2);
          expect(r.value).toBe(i === 2 ? 'autofilled' : '');
          if (r.svg !== null) {
            expect(Math.abs(r.svgWidth - r.width)).toBeLessThanOrEqual(1);
            expect(r.svgLeftError).toBeLessThanOrEqual(1);
            if (theme === 'wave') expect(Math.abs(r.svg - 10.4 * scale)).toBeLessThanOrEqual(1);
            else expect(r.svg).toBe(r.field);
          }
        }
      }
    }
  });
}
