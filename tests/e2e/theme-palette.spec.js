'use strict';

const { test, expect } = require('./fixtures');
const { records } = require('../helpers/idb-records');

const palettes = {
  light: ['FCFDFE', '202A34', '677684', '28588A', 'EEF2F5', '973444'],
  dark: ['202A34', 'EFF3F6', '97A9B6', '9CC9F5', '293540', 'FFB5BC'],
};

function ratio(a, b) {
  const lum = (s) =>
    s
      .match(/[\d.]+/g)
      .slice(0, 3)
      .map((n) => n / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

for (const os of ['light', 'dark']) {
  test('host palette: ' + os, async ({ page }) => {
    test.setTimeout(90000);
    await page.emulateMedia({ colorScheme: os });
    await page.goto('/autosave-default/');
    async function inspect(bar) {
      await page.evaluate(() => {
        const main = document.createElement('main');
        document.body.prepend(main);
        for (const n of [...document.body.children]) {
          if (n !== main && n.tagName !== 'LINK' && n.tagName !== 'SCRIPT') main.append(n);
        }
      });
      const action = page.locator(bar ? '.hbe-forget-button' : '.hbe-button');
      await page.keyboard.press('Tab');
      await action.focus();
      await expect(action).toBeFocused();
      expect(await action.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
      const cases = [['main', '', '', os]];
      for (const level of ['html', 'body', 'main']) {
        for (const hook of ['data-theme', 'dark', 'dark-mode', 'data-user-color-scheme']) cases.push([level, hook, 'dark', 'dark']);
        for (const hook of ['data-theme', 'data-user-color-scheme']) cases.push([level, hook, 'light', 'light']);
      }
      cases.push(['main', 'nested', 'light', 'light'], ['main', 'reverse', 'dark', 'dark'], ['html', 'tie', 'light', 'light']);
      for (const [level, hook, val, mode] of cases) {
        const data = await page.evaluate(
          ({ level, hook, val, mode, bar }) => {
            const q = (s) => document.querySelector(s);
            const css = (e) => getComputedStyle(e);
            for (const e of [q('html'), q('body'), q('main')]) {
              for (const a of ['class', 'data-theme', 'data-user-color-scheme']) e.removeAttribute(a);
            }
            if (hook === 'tie') {
              q('html').className = 'dark';
              q('html').dataset.theme = 'light';
            } else if (hook === 'reverse') {
              q('body').dataset.theme = 'light';
              q('main').className = 'dark';
            } else if (hook === 'nested') {
              q('html').className = 'dark';
              q('body').className = 'dark-mode';
              q('main').dataset.theme = 'light';
            } else if (hook.startsWith('data-')) {
              q(level).setAttribute(hook, val);
            } else if (hook) {
              q(level).classList.add(hook);
            }
            const main = q('main');
            main.style.backgroundColor = mode === 'dark' ? '#202A34' : 'white';
            const canvas = css(main).backgroundColor;
            const root = q(bar ? '.hbe-forget' : '.hbe-container');
            const b = q(bar ? '.hbe-forget-button' : '.hbe-button');
            const btn = css(b);
            const tokens = ['surface', 'ink', 'rule', 'accent', 'well', 'error'].map((k) =>
              css(root).getPropertyValue('--hbe-' + k).trim().slice(1).toUpperCase(),
            );
            const pairs = bar
              ? [
                  [btn.color, canvas, 4.5],
                  [btn.borderTopColor, canvas, 3],
                ]
              : [
                  [css(q('label')).color, canvas, 4.5],
                  [css(q('input')).color, canvas, 4.5],
                  [btn.color, btn.backgroundColor, 4.5],
                  [btn.backgroundColor, canvas, 3],
                ];
            if (!bar) {
              const err = q('.hbe-error');
              err.textContent = 'Try again';
              pairs.push([css(err).color, css(err).backgroundColor, 4.5], [css(q('input')).borderBottomColor, css(err).backgroundColor, 3]);
            }
            pairs.push([btn.outlineColor, canvas, 3]);
            return { tokens, pairs, outline: btn.outlineWidth, solid: bar ? null : [btn.color, btn.backgroundColor] };
          },
          { level, hook, val, mode, bar },
        );
        expect(data.tokens).toEqual(palettes[mode]);
        if (data.solid) {
          expect(data.solid).toEqual(
            mode === 'dark' ? ['rgb(32, 42, 52)', 'rgb(156, 201, 245)'] : ['rgb(252, 253, 254)', 'rgb(40, 88, 138)'],
          );
        }
        expect(data.outline).toBe('3px');
        for (const [a, b, min] of data.pairs) expect(ratio(a, b), `${level} ${hook} ${a} / ${b}`).toBeGreaterThanOrEqual(min);
      }
    }
    await inspect(false);
    await page.locator('#hbePass').fill('hello');
    await page.locator('#hbePass').press('Enter');
    await expect.poll(async () => (await records(page)).length).toBe(1);
    await page.reload();
    await expect(page.locator('.hbe-forget-button')).toBeVisible();
    await inspect(true);
  });
}

for (const action of ['Decrypt', 'Forget saved key']) {
  test('enabled pointer hover: ' + action, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/autosave-default/');
    const input = page.locator('#hbePass');
    await input.fill('hello');
    if (action === 'Forget saved key') {
      await input.press('Enter');
      await expect.poll(async () => (await records(page)).length).toBe(1);
      await page.reload();
    }

    const button = page.getByRole('button', { name: action, exact: true });
    await page.keyboard.press('Tab');
    await button.focus();
    await expect(button).toHaveCSS('text-decoration-line', 'none');
    await button.hover();
    await expect(button).toHaveCSS('text-decoration-line', 'underline');
    await expect(button).toHaveCSS('background-color', 'rgb(32, 42, 52)');
    await expect(button).toHaveCSS('color', 'rgb(252, 253, 254)');
    await expect(button).toHaveCSS('outline-width', '3px');
    await expect(button).toHaveCSS('outline-offset', '3px');

    await page.mouse.move(0, 0);
    await page.emulateMedia({ forcedColors: 'active' });
    const system = await button.evaluate(b => [getComputedStyle(b).color, getComputedStyle(b).backgroundColor]);
    await button.hover();
    await expect(button).toHaveCSS('color', system[0]);
    await expect(button).toHaveCSS('background-color', system[1]);
    await page.emulateMedia({ forcedColors: 'none' });

    // Sample the real disabled interval, before decrypt or key deletion finishes.
    await button.evaluate(b => {
      window.disabledHover = new Promise(resolve => {
        const observer = new MutationObserver(() => {
          if (!b.disabled) return;
          observer.disconnect();
          resolve(getComputedStyle(b).textDecorationLine);
        });
        observer.observe(b, { attributes: true, attributeFilter: ['disabled'] });
      });
    });
    await button.click();
    expect(await page.evaluate(() => window.disabledHover)).toBe('none');
  });
}
