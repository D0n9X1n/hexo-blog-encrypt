'use strict';

const { test, expect } = require('./fixtures');

// Ratios measured on the published 4.1.0 demo. Measure the rendered ink and
// rails relative to the field, not pixels tied to Landscape's font or canvas.
const classics = {
  default: { side: 1, scale: .65, height: 50 }, blink: { side: -1, roll: 2, height: 66.6 },
  flip: { side: -1, roll: 1, height: 66.6 }, shrink: { side: 1, scale: .655, height: 50 },
  surge: { side: -1, roll: -1, paths: 1, height: 61.25, svgHeight: 94.5 }, up: { side: -1, scale: .81, height: 43.7 },
  wave: { side: -1, scale: .75, paths: 1, height: 55.7, svgHeight: 76.7 },
  xray: { side: 1, scale: .85, paths: 2, height: 45, svgHeight: 68.8 },
};

async function settle(box) {
  await box.evaluate(async el => {
    // Flush the state change, including pseudo-elements, before waiting.
    el.getBoundingClientRect();
    // WebKit may replace a transition when blink's window animation takes
    // over. Its finished promise rejects; wait for the replacement as well.
    for (;;) {
      const moving = el.getAnimations({ subtree: true }).filter(a => a.playState === 'running' || a.pending);
      if (!moving.length) break;
      await Promise.all(moving.map(a => a.finished.catch(error => {
        if (error.name !== 'AbortError') throw error;
      })));
    }
  });
}

function sample(box) {
  return box.evaluate(el => {
    const input = el.querySelector('input'), label = el.querySelector('label');
    const text = label.querySelector('.hbe-input-label-content');
    const echo = label.querySelector('[aria-hidden="true"]');
    const svg = el.querySelector('svg');
    const field = input.getBoundingClientRect();
    const ink = span => {
      const r = document.createRange();
      r.selectNodeContents(span);
      const b = r.getBoundingClientRect();
      return { x: b.left - field.left, y: b.top - field.top, w: b.width, h: b.height };
    };
    const rails = [...el.querySelectorAll('path')].map(p => {
      const s = getComputedStyle(p);
      return { fill: s.fill !== 'none', stroke: s.stroke !== 'none' };
    });
    const matrix = (node, pseudo) => {
      const t = getComputedStyle(node, pseudo).transform;
      return new DOMMatrixReadOnly(t === 'none' ? undefined : t);
    };
    const window = label.getBoundingClientRect(), face = text.getBoundingClientRect();
    return {
      rollDistance: echo ? matrix(text).f / face.height : 0,
      faceClipped: echo && getComputedStyle(label).overflow === 'hidden' &&
        (face.bottom <= window.top + 1 || face.top >= window.bottom - 1),
      ink: ink(text), echo: echo && ink(echo), h: field.height,
      bg: getComputedStyle(input).backgroundColor, border: getComputedStyle(input).borderTopColor,
      washY: matrix(el.querySelector('.hbe-track') || el, '::before').f,
      rule: parseFloat(getComputedStyle(el, '::after').height) * matrix(el, '::after').d,
      svg: svg && { width: svg.getBoundingClientRect().width / field.width,
        height: svg.getBoundingClientRect().height, x: (svg.getBoundingClientRect().left - field.left) / field.width, rails },
    };
  });
}

for (const [theme, spec] of Object.entries(classics)) {
  test(`classic ${theme}: gesture, filled blur and reset`, async ({ page }) => {
    await page.goto(`/encrypted-${theme}/`);
    const box = page.locator('.hbe-input'), input = box.locator('input');
    await input.blur();
    await settle(box);
    const idle = await sample(box);
    // Landscape's published demo has a 14px article font and a 21px scene;
    // the fixture inherits 16px instead. Keep a 46px accessibility floor.
    const hostScale = await box.evaluate(el => parseFloat(getComputedStyle(el.parentNode).fontSize) / 14);
    expect(Math.abs(idle.h - Math.max(46, spec.height * hostScale))).toBeLessThan(1);
    if (spec.paths) expect(Math.abs(idle.svg.height - spec.svgHeight * hostScale)).toBeLessThan(2);
    expect.soft(idle.ink.y, 'idle prompt inside the empty field').toBeGreaterThanOrEqual(0);
    expect.soft(idle.ink.y + idle.ink.h).toBeLessThanOrEqual(idle.h);
    await input.focus();
    if (spec.paths || theme === 'blink') {
      // Sample a real intermediate frame deterministically, not just a final
      // transform (a cut or a shared path-scale is not the original sweep).
      const mid = await box.evaluate((el, blink) => {
        el.getBoundingClientRect();
        const animations = el.getAnimations({ subtree: true });
        for (const a of animations) {
          a.pause();
          a.currentTime = a.effect.getComputedTiming().duration * (blink ? .70 : .35);
        }
        const svg = el.querySelector('svg');
        const pos = svg ? (svg.getBoundingClientRect().left - el.getBoundingClientRect().left) / el.clientWidth : null;
        const opacity = Math.min(...[...el.querySelectorAll('label, label *')].map(e => Number(getComputedStyle(e).opacity)));
        animations.forEach(a => a.play());
        return { pos, opacity };
      }, theme === 'blink');
      if (spec.paths) {
        expect.soft(mid.pos).toBeLessThan(-.1);
        expect(mid.pos).toBeGreaterThan(-1.95);
      } else expect.soft(mid.opacity).toBeLessThan(.1);
    }
    await settle(box);
    const active = await sample(box);
    if (theme === 'default') expect(active.washY - idle.washY).toBeCloseTo(active.h, 0);
    if (theme === 'up') expect(idle.washY - active.washY).toBeCloseTo(active.h - 3, 0);
    if (theme === 'shrink') {
      expect(idle.rule).toBe(7);
      expect(active.rule / idle.rule).toBeCloseTo(.25, 2);
    }
    if (theme === 'flip') {
      expect(active.bg).toBe('rgba(0, 0, 0, 0)');
      expect(active.bg).not.toBe(idle.bg);
      expect(active.border).not.toBe(idle.border);
    }
    if (spec.paths) {
      expect(idle.svg.width).toBeCloseTo(3, 2);
      expect(idle.svg.x).toBeCloseTo(0, 2);
      expect(active.svg.x).toBeCloseTo(-1.998, 2);
      expect(active.svg.rails).toEqual(Array(spec.paths).fill({ fill: theme === 'surge', stroke: theme !== 'surge' }));
    }
    const caption = spec.roll ? active.echo : active.ink;
    expect(caption, 'visible caption').toBeTruthy();
    if (spec.side > 0) expect(caption.y).toBeGreaterThanOrEqual(active.h);
    else expect(caption.y + caption.h).toBeLessThanOrEqual(0);
    // The caption hugs its field in the classic scenes; leave clearance
    // for the six-pixel modern focus ring, not an extra empty line.
    const clearance = spec.side > 0 ? caption.y - active.h : -(caption.y + caption.h);
    expect(clearance).toBeLessThanOrEqual(15);
    if (spec.scale) expect(active.ink.w / idle.ink.w).toBeCloseTo(spec.scale, 2);
    if (spec.roll) {
      // The hidden face and visible face exchange places through a clipped
      // window, by two text heights for blink, one in opposite ways for flip/surge.
      expect(active.rollDistance).toBeCloseTo(spec.roll, 2);
      expect(idle.rollDistance).toBeCloseTo(0, 2);
      expect(active.faceClipped).toBe(true);
      expect(idle.faceClipped).toBe(false);
      if (theme === 'surge') expect(idle.ink.x - caption.x).toBeGreaterThan(8);
    }
    await expect(input).toHaveAccessibleName('Enter the password.');
    await input.fill('still here');
    await input.blur();
    await settle(box);
    expect(await sample(box), 'filled blur keeps the entire gesture').toEqual(active);
    await input.evaluate(f => f.form.reset());
    await expect(box).not.toHaveClass(/hbe-input--filled/);
    await settle(box);
    expect(await sample(box), 'reset returns to the idle geometry').toEqual(idle);
  });
}

test('a native reset restores the filled marker from the actual default value', async ({ page }) => {
  await page.goto('/encrypted-default/');
  const input = page.locator('#hbePass'), box = page.locator('.hbe-input');
  await input.fill('changed');
  await input.evaluate(f => f.form.reset());
  await expect(input).toHaveValue('');
  await expect(box).not.toHaveClass(/hbe-input--filled/, { timeout: 1000 });
  await input.evaluate(f => { f.defaultValue = 'restored'; f.form.reset(); });
  await expect(input).toHaveValue('restored');
  await expect(box).toHaveClass(/hbe-input--filled/);
});

test('an idle disabled surge still has a readable prompt after its band is hidden', async ({ page }) => {
  await page.goto('/encrypted-surge/');
  const input = page.locator('#hbePass');
  await input.blur();
  await input.evaluate(f => { f.disabled = true; });
  await expect(page.locator('.hbe-graphic')).toBeHidden();
  const colors = await input.evaluate(f => [getComputedStyle(f.labels[0]).color, getComputedStyle(f).color]);
  expect(colors[0]).toBe(colors[1]);
});

for (const theme of ['default', 'surge']) {
  test(`classic ${theme}: password dots remain legible on the busy band`, async ({ page }) => {
    await page.goto(`/encrypted-${theme}/`);
    const input = page.locator('#hbePass');
    await input.fill('wrong');
    await input.evaluate(f => {
      window.busyInk = new Promise(resolve => {
        const observer = new MutationObserver(() => {
          if (!f.disabled) return;
          observer.disconnect();
          const track = f.parentNode.querySelector('.hbe-track');
          const band = track.querySelector('path');
          const background = band ? getComputedStyle(band).fill : getComputedStyle(track, '::before').backgroundColor;
          const probe = document.createElement('span');
          probe.style.color = 'var(--hbe-surface)';
          track.append(probe);
          resolve([getComputedStyle(f).getPropertyValue('-webkit-text-fill-color'), background, getComputedStyle(probe).color]);
          probe.remove();
        });
        observer.observe(f, { attributes: true });
      });
    });
    await input.press('Enter');
    const [ink, background, surface] = await page.evaluate(() => window.busyInk);
    expect(ink).toBe(surface);
    expect(ink).not.toBe(background);
  });
}

for (const theme of Object.keys(classics)) {
  test(`classic ${theme}: translated prompt clears the field, focus ring and action`, async ({ page }) => {
    const message = 'أدخل كلمة المرور لقراءة المقالة المحمية '.repeat(3).trim();
    const url = `/encrypted-${theme}/`;
    await page.route('**' + url, async route => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replaceAll('Enter the password.', message) });
    });
    await page.goto(url);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [300, 375, 900]) {
      await page.setViewportSize({ width, height: 900 });
      for (const zoom of [1, 2]) {
        await page.evaluate(zoom => {
          document.documentElement.style.fontSize = 100 * zoom + '%';
          document.body.style.margin = '0';
          document.body.dir = 'rtl';
        }, zoom);
        const box = page.locator('.hbe-input'), input = box.locator('input');
        await input.fill('password');
        await input.blur();
        await expect(input).toHaveAccessibleName(message);
        const fit = await box.evaluate(el => {
          const form = el.closest('form'), button = form.querySelector('button').getBoundingClientRect();
          const field = el.querySelector('input').getBoundingClientRect();
          const label = el.querySelector('label');
          const face = label.querySelector('[aria-hidden="true"]') || label.querySelector('.hbe-input-label-content');
          const r = document.createRange();
          r.selectNodeContents(face);
          const ink = r.getBoundingClientRect();
          return {
            contactFree: (ink.top >= field.bottom + 6 || ink.bottom <= field.top - 6) && button.top >= Math.max(field.bottom + 6, ink.bottom + 1),
            fits: ink.left >= 0 && ink.right <= innerWidth && field.left >= 6 && field.right <= innerWidth - 6 && document.documentElement.scrollWidth <= innerWidth,
            width: field.width,
          };
        });
        expect(fit, `${width}px at ${zoom}x`).toMatchObject({ contactFree: true, fits: true });
        if (width === 900) expect(fit.width).toBeCloseTo(720, 0); // 80% Landscape reading line
      }
    }
  });
}

for (const scheme of ['light', 'dark']) {
  test(`idle surge: actual field and system foreground in ${scheme} forced colors`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, forcedColors: 'active', reducedMotion: 'reduce' });
    await page.goto('/encrypted-surge/');
    await page.locator('input').blur();
    const result = await page.locator('.hbe-input').evaluate(el => {
      const input = el.querySelector('input'), face = el.querySelector('.hbe-input-label-content');
      const r = face.getBoundingClientRect();
      return { active: matchMedia('(forced-colors:active)').matches, ink: getComputedStyle(face).color,
        bg: getComputedStyle(input).backgroundColor, fieldInk: getComputedStyle(input).color,
        overField: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === input,
        track: getComputedStyle(el.querySelector('.hbe-track')).display };
    });
    expect(result).toMatchObject({ active: true, overField: true, track: 'none' });
    expect(result.ink).not.toBe(result.bg);
    expect(result.ink).toBe(result.fieldInk);
  });
}

test('idle surge: every wrapped RTL line is painted on the contrasting band', async ({ page }) => {
  await page.setViewportSize({ width: 300, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/encrypted-surge/');
  await page.locator('input').blur();
  const result = await page.locator('.hbe-input').evaluate(el => {
    document.body.dir = 'rtl';
    document.body.style.margin = '0';
    document.documentElement.style.fontSize = '200%';
    const label = el.querySelector('label'), face = label.querySelector('.hbe-input-label-content');
    for (const span of label.children) span.textContent = 'أدخل كلمة المرور لقراءة المقالة المحمية '.repeat(3).trim();
    const path = el.querySelector('path'), track = el.querySelector('.hbe-track').getBoundingClientRect();
    const range = document.createRange(); range.selectNodeContents(face.firstChild);
    const lines = [...range.getClientRects()], inverse = path.getScreenCTM().inverse();
    const uncovered = lines.flatMap((r, i) => {
      const y = r.top + r.height / 2;
      // Check the line's ends as well as its center, in actual SVG path space.
      const covered = [.05, .5, .95].every(t => {
        const x = r.left + r.width * t;
        return x >= track.left && x <= track.right && y >= track.top && y <= track.bottom &&
          path.isPointInFill(new DOMPoint(x, y).matrixTransform(inverse));
      });
      return covered ? [] : [i + 1];
    });
    return { lines: lines.length, uncovered, fill: getComputedStyle(path).fill, ink: getComputedStyle(face).color };
  });
  expect(result.lines).toBeGreaterThan(4);
  expect(result.fill).not.toBe('none');
  expect(result.ink).not.toBe(result.fill);
  expect(result.uncovered, `${result.lines} translated lines`).toEqual([]);
});
