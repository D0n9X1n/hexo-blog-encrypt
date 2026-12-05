'use strict';

const { test, expect } = require('./fixtures');
const { discoverThemes } = require('../helpers/buildSite');

for (const theme of discoverThemes()) {
  test('reading line ' + theme, async ({ page }) => {
    const classic = !['minimal', 'card', 'terminal'].includes(theme);
    await page.emulateMedia({ reducedMotion: 'reduce' });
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
    for (const width of [300, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const scale of [1, 2]) {
        const result = await page.evaluate(({ scale, classic }) => {
          document.body.style.margin = '0';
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
            const face = state !== 'empty' && l.querySelector('[aria-hidden="true"]') || l.firstElementChild;
            const range = document.createRange();
            range.selectNodeContents(face);
            const p = range.getBoundingClientRect();
            const s = getComputedStyle(f);
            rows.push({
              field: a.height,
              focusFits: state !== 'focused' || (a.left >= 6 && a.right + 6 <= innerWidth),
              width: a.width,
              label: classic && state === 'empty'
                ? p.top >= a.top && p.bottom <= a.bottom
                : p.bottom <= a.top - 6 || p.top >= a.bottom + 6,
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
        }, { scale, classic });
        expect(result.sizes).toEqual([17, 17, 16, 15].map((n) => n * scale));
        expect(result.empty).toEqual(Array(9).fill(0));
        for (const [i, r] of result.rows.entries()) {
          expect(r.focusFits).toBe(true);
          if (classic) {
            expect(r.field).toBeGreaterThanOrEqual(46 * scale);
            expect(r.field).toBe(result.rows[0].field);
          } else expect(r.field).toBe(46 * scale);
          if (classic) expect(r.width).toBeCloseTo(width * .8, 0);
          else expect(r.width).toBeLessThanOrEqual(544 * scale);
          expect(r.label && r.below && r.fit && r.visible).toBe(true);
          expect(r.start).toBe('start');
          expect(r.center).toBeLessThanOrEqual(2);
          expect(r.action).toBeGreaterThanOrEqual(44 * scale);
          expect(r.filled).toBe(i === 2);
          expect(r.value).toBe(i === 2 ? 'autofilled' : '');
          if (r.svg !== null) {
            expect(r.svgWidth / r.width).toBeCloseTo(3, 2);
            expect(r.svgLeftError / r.width).toBeCloseTo(i === 0 ? 0 : 1.998, 2);
            expect(r.svg).toBeGreaterThan(r.field);
          }
        }
      }
    }
  });
}

for (const theme of discoverThemes()) {
  test('signature ' + theme, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(`/encrypted-${theme}/`);
    for (const target of ['html', 'body', '.hbe-container']) {
      for (const dir of ['ltr', 'rtl']) {
        const d = await page.evaluate(
          ({ target, dir }) => {
            const q = (s) => document.querySelector(s);
            for (const e of [q('html'), q('body'), q('.hbe-container')]) e.removeAttribute('dir');
            q(target).dir = dir;
            const f = q('input');
            const x = q('.hbe-input');
            const l = q('label');
            const c = (e) => getComputedStyle(e);
            f.blur();
            f.focus();
            const pseudo = getComputedStyle(x, '::before');
            function themeVector() {
              return pseudo.transform === 'none' ? null : new DOMMatrixReadOnly(pseudo.transform).b;
            }
            return {
              sheets: ['.hbe-container', '.hbe-content', '.hbe-form', '.hbe-input'].map((k) => c(q(k)).backgroundColor),
              bg: c(q('.hbe-container')).backgroundColor,
              field: c(f).backgroundColor,
              border: c(q('.hbe-container')).borderTopStyle,
              radius: c(q('.hbe-container')).borderRadius,
              mono: c(f).fontFamily,
              top: c(f).borderTopWidth,
              bottom: c(f).borderBottomWidth,
              origin: parseFloat(c(l).transformOrigin),
              width: l.offsetWidth,
              vector: themeVector(),
            };
          },
          { target, dir },
        );
        expect(d.sheets.slice(1)).toEqual(Array(3).fill('rgba(0, 0, 0, 0)'));
        expect(d.bg).toBe(theme === 'card' ? 'rgb(238, 242, 245)' : 'rgba(0, 0, 0, 0)');
        if (theme === 'card') expect([d.field, d.border, d.radius]).toEqual(['rgb(252, 253, 254)', 'solid', '3px']);
        if (theme === 'minimal') expect([d.top, d.bottom]).toEqual(['0px', '2px']);
        if (theme === 'terminal') {
          expect(d.mono).toMatch(/monospace/);
          expect(Math.sign(d.vector)).toBe(dir === 'rtl' ? -1 : 1);
        }
        if (['default', 'shrink', 'up', 'wave', 'xray'].includes(theme)) {
          expect(Math.abs(d.origin - (dir === 'rtl' ? d.width : 0))).toBeLessThan(1);
        }
      }
    }
  });
}
