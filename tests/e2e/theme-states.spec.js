'use strict';

const { test, expect } = require('./fixtures');

const labels = [
  'Go',
  'Open this password protected article '.repeat(5),
  '解密按钮',
  'افتح هذه المقالة المحمية بكلمة المرور',
  '🔓📖🔑',
];

for (const [index, text] of [...labels, 'hidden'].entries()) {
  test('real busy ' + index, async ({ page }) => {
    test.setTimeout(90000);
    const hidden = text === 'hidden';
    const dark = index === 3;
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto(hidden ? '/hidden-button-default/' : '/encrypted-default/');
    await expect(page.locator('[data-kdf-iterations]')).toHaveAttribute('data-kdf-iterations', '32768');
    await page.addStyleTag({
      content: '.hbe-button{pointer-events:none}.hbe-button[aria-busy=true]::after{pointer-events:auto;animation-play-state:paused}',
    });
    await page.evaluate(
      ({ text, index }) => {
        document.documentElement.style.fontSize = '200%';
        document.body.style.backgroundColor = index === 3 ? '#202A34' : 'white';
        const form = document.querySelector('form');
        const b = form.querySelector('button');
        const t = b.firstElementChild;
        const f = form.querySelector('input');
        t.textContent = text;
        form.dir = index === 3 ? 'rtl' : 'ltr';
        window.oldControls = [form, f, b];
        document.body.style.margin = '0';
        const host = document.createElement('article');
        if (index === 2) host.style.cssText = 'width: 280px; margin: auto; overflow: hidden';
        document.body.append(host);
        host.append(form.closest('.hbe-container'));
        const outlineFits = () => {
          const { left, right } = f.getBoundingClientRect();
          const bounds = host.getBoundingClientRect();
          const style = getComputedStyle(f);
          const extent = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
          return extent === 6 && left - extent >= bounds.left && right + extent <= bounds.right;
        };
        f.addEventListener('focus', () => { window.focusFits = f.matches(':focus-visible') && outlineFits(); }, { once: true });
        const header = document.querySelector('#hbeData').textContent.trim().slice(10, 26);
        const observer = new MutationObserver(() => {
          if (form.getAttribute('aria-busy') !== 'true') return;
          observer.disconnect();
          const s = getComputedStyle(b, '::after');
          const bc = getComputedStyle(b);
          const w = b.getBoundingClientRect();
          const v = t.getBoundingClientRect();
          const hit = (x, y) => document.elementFromPoint(x, y) === b;
          const sw = parseFloat(s.width);
          const sh = parseFloat(s.height);
          const gap = parseFloat(bc.columnGap);
          const left = form.dir === 'rtl' ? v.left - gap - sw : v.right + gap;
          const centerError = Math.abs((Math.min(v.left, left) + Math.max(v.right, left + sw) - w.left - w.right) / 2);
          const xs = [];
          const ys = [];
          for (let x = Math.ceil(w.left); x < w.right; x++) if (hit(x, (w.top + w.bottom) / 2)) xs.push(x);
          if (xs.length) for (let y = Math.ceil(w.top); y < w.bottom; y++) if (hit((xs[0] + xs.at(-1)) / 2, y)) ys.push(y);
          window.sample = {
            header,
            outlinesFit: [window.focusFits, outlineFits()],
            sw,
            sh,
            gap,
            centerError,
            align: bc.alignItems,
            flags: [form, b].map((n) => n.getAttribute('aria-busy')),
            disabled: [f.disabled, b.disabled],
            field: [getComputedStyle(f).outlineStyle, getComputedStyle(f).outlineWidth, getComputedStyle(f).cursor],
            count: b.children.length,
            before: getComputedStyle(b, '::before').content,
            generated: s.content,
            ink: s.borderTopColor,
            bg: bc.backgroundColor,
            shrink: s.flexShrink,
            position: s.position,
            visible: bc.display !== 'none',
            nowrap: bc.flexWrap,
            wrapped: v.height > parseFloat(getComputedStyle(t).lineHeight) * 1.5,
            span: xs.length,
            dy: Math.abs((ys[0] + ys.at(-1) - v.top - v.bottom) / 2),
            separate: form.dir === 'rtl' ? xs.at(-1) < v.left : xs[0] > v.right,
            fit:
              t.scrollWidth <= t.clientWidth + 1 &&
              v.left >= w.left &&
              v.right <= w.right &&
              v.top >= w.top &&
              v.bottom <= w.bottom &&
              w.left >= 0 &&
              w.right <= innerWidth,
          };
        });
        observer.observe(form, { attributes: true, attributeFilter: ['aria-busy'] });
      },
      { text, index },
    );
    const input = page.locator('#hbePass');
    await page.keyboard.press('Tab');
    await expect(input).toBeFocused();
    await input.fill(hidden ? 'hello' : 'wrong');
    await input.press('Enter');
    await page.waitForFunction(() => !!window.sample);
    const s = await page.evaluate(() => window.sample);
    expect(s.header.slice(0, 2)).toBe('03');
    expect(s.header.slice(6)).toBe('0f00080003');
    expect(s.flags).toEqual(['true', 'true']);
    expect(s.disabled).toEqual([true, true]);
    expect(s.field).toEqual(['double', '3px', 'progress']);
    expect(s.outlinesFit).toEqual([true, true]);
    expect(s.visible).toBe(!hidden);
    if (!hidden) {
      expect(s.count).toBe(1);
      expect(s.before).toMatch(/^(none|normal)$/);
      expect(s.generated).toBe('""');
      expect([s.shrink, s.position, s.nowrap]).toEqual(['0', 'static', 'nowrap']);
      expect(s.ink).toBe(dark ? 'rgb(32, 42, 52)' : 'rgb(252, 253, 254)');
      expect(s.bg).toBe(dark ? 'rgb(156, 201, 245)' : 'rgb(40, 88, 138)');
      if (index === 1) expect(s.wrapped).toBe(true);
      expect(s.align).toBe('center');
      expect(s.sw).toBeGreaterThan(8);
      expect(s.sh).toBe(s.sw);
      expect(s.gap).toBeGreaterThan(0);
      expect(s.centerError).toBeLessThanOrEqual(1);
      expect(Math.abs(s.span - s.sw)).toBeLessThanOrEqual(2);
      expect(s.dy).toBeLessThanOrEqual(1.5);
      expect(s.separate && s.fit).toBe(true);
      await expect(page.getByRole('alert')).toHaveText('Oh, this is an invalid password. Check and try again, please.');
      await expect(input).toBeEnabled();
      await expect(page.locator('.hbe-button')).toBeEnabled();
      for (const sel of ['form', '.hbe-button']) await expect(page.locator(sel)).toHaveAttribute('aria-busy', 'false');
      await input.fill('hello');
      await input.press('Enter');
    }
    await expect(page.locator('.hbe-decrypted-content')).toContainText('THE SECRET IS BUTTERFLY');
    expect(
      await page.evaluate(() => {
        const [f, i, b] = window.oldControls;
        return [f.ariaBusy ?? f.getAttribute('aria-busy'), b.getAttribute('aria-busy'), i.disabled, b.disabled];
      }),
    ).toEqual(['false', 'false', false, false]);
  });
}

const { discoverThemes } = require('../helpers/buildSite');

for (const name of discoverThemes()) {
  test('idle disabled ' + name, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(`/encrypted-${name}/`);
    const input = page.locator('input');
    const b = page.locator('.hbe-button');
    await input.evaluate((f) => {
      f.disabled = true;
      f.form.querySelector('button').disabled = true;
    });
    await expect(input).toHaveCSS('border-bottom-style', 'dashed');
    await expect(input).toHaveCSS('border-bottom-color', 'rgb(103, 118, 132)');
    expect(parseFloat(await input.evaluate(f => getComputedStyle(f).borderBottomWidth))).toBeGreaterThan(0);
    await expect(input).toHaveCSS('border-top-style', ['default', 'up', 'minimal', 'terminal', 'shrink'].includes(name) ? 'none' : 'dashed');
    for (const [k, v] of [
      ['color', 'rgb(32, 42, 52)'],
      ['background-color', 'rgb(238, 242, 245)'],
      ['cursor', 'not-allowed'],
      ['opacity', '1'],
    ]) {
      await expect(input).toHaveCSS(k, v);
    }
    expect(await input.evaluate((f) => getComputedStyle(f).getPropertyValue('-webkit-text-fill-color'))).toBe('rgb(32, 42, 52)');
    expect(await b.evaluate((e) => getComputedStyle(e, '::after').content)).toMatch(/^(none|normal)$/);
    await expect(b).toHaveCSS('cursor', 'not-allowed');
    if (['surge', 'wave', 'xray'].includes(name)) await expect(page.locator('.hbe-graphic')).toBeHidden();
  });
}

for (const name of discoverThemes()) {
  test('reader preferences ' + name, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' });
    await page.goto(`/encrypted-${name}/`);
    await page.keyboard.press('Tab');
    const capabilities = await page.evaluate(() => {
      const rules = [...document.styleSheets]
        .filter((s) => s.href && /\/css\/hbe\.[a-f0-9]{10}\.css$/.test(new URL(s.href).pathname))
        .flatMap((s) => [...s.cssRules]);
      const block = (query) => rules.find((r) => r.type === CSSRule.MEDIA_RULE && r.conditionText.replace(/\s/g, '') === query);
      const has = (query, selector, prop, value) =>
        [...(block(query)?.cssRules || [])].some((r) => r.selectorText?.includes(selector) && r.style.getPropertyValue(prop).trim() === value);
      const reduce = '(prefers-reduced-motion:reduce)';
      const forced = '(forced-colors:active)';
      return {
        important: rules.filter(r => r.selectorText?.includes('.hbe-input-field') && r.selectorText.includes(':disabled'))
          .flatMap(r => [...r.style].filter(k => r.style.getPropertyPriority(k) === 'important')),
        reduce: matchMedia(reduce).matches,
        forced: matchMedia(forced).matches,
        motionCSS: has(reduce, '::after', 'animation-name', 'none'),
        systemCSS: has(forced, '.hbe-graphic', 'display', 'none') && has(forced, '::after', 'border-inline-end-color', 'transparent'),
      };
    });
    expect(capabilities).toEqual({ important: [], reduce: true, forced: true, motionCSS: true, systemCSS: true });
    const m = await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const f = q('input');
      const b = q('.hbe-button');
      const g = q('svg');
      const l = q('label');
      const x = q('.hbe-input');
      const s = (e, p) => getComputedStyle(e, p);
      const system = (k) => {
        const el = document.createElement('span');
        el.style.cssText = 'forced-color-adjust:none;color:' + k;
        document.body.append(el);
        const c = s(el).color;
        el.remove();
        return c;
      };
      const borders = e => ['Top', 'Right', 'Bottom', 'Left'].map(side => {
        const style = s(e);
        return [style[`border${side}Color`], style[`border${side}Style`], parseFloat(style[`border${side}Width`]) > 0];
      });
      f.focus();
      const focus = [s(f).outlineColor, s(f).outlineWidth, s(f).outlineOffset, s(f).outlineStyle];
      const enabledField = borders(f);
      f.disabled = b.disabled = true;
      const idleField = borders(f);
      const idleButton = borders(b);
      f.disabled = b.disabled = false;
      f.value = 'dots';
      f.dispatchEvent(new Event('input'));
      f.form.setAttribute('aria-busy', 'true');
      b.setAttribute('aria-busy', 'true');
      b.disabled = f.disabled = true;
      const spin = s(b, '::after');
      return {
        active: matchMedia('(forced-colors:active)').matches,
        focus,
        expected: [system('Highlight'), '3px', '3px', 'solid'],
        enabledField, idleField, idleButton,
        fieldText: system('FieldText'),
        wash: x.querySelector('.hbe-track')?.checkVisibility(),
        motion: [s(l).animationName, s(l).transitionDuration, s(x, '::after').transitionDuration, g ? s(g).transitionDuration : '0s', spin.animationName],
        cue: [s(f).outlineStyle, s(f).outlineColor, spin.content, spin.borderTopColor, spin.borderInlineEndColor],
        sys: [system('Highlight'), system('ButtonText')],
        svg: g ? s(g).display : 'none',
      };
    });
    expect(m.active).toBe(true);
    expect(m.focus).toEqual(m.expected);
    for (const sides of [m.enabledField, m.idleField]) expect(sides).toEqual(Array(4).fill([m.fieldText, 'solid', true]));
    expect(m.idleButton).toEqual(Array(4).fill([m.fieldText, 'dashed', true]));
    expect(m.motion).toEqual(['none', '0s', '0s', '0s', 'none']);
    expect(m.cue).toEqual(['double', m.sys[0], '""', m.sys[1], 'rgba(0, 0, 0, 0)']);
    expect(m.svg).toBe('none');
    if (name === 'default' || name === 'up') expect(m.wash).toBe(false);
  });
}
