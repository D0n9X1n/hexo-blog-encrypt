'use strict';

const { test, expect } = require('./fixtures');

for (const changed of ['none', 'js', 'css']) {
  test(`SRI: ${changed}`, async ({ page }) => {
    const intercepted = new Set();
    if (changed !== 'none') {
      await page.route(new RegExp(`/hbe\\.[0-9a-f]{10}\\.${changed}$`), async route => {
        const response = await route.fetch();
        expect(response.url()).toBe(route.request().url());
        expect(response.status()).toBe(200);
        const mime = response.headers()['content-type'];
        expect(mime).toBe(changed === 'js' ? 'application/javascript' : 'text/css');
        const body = Buffer.concat([await response.body(), Buffer.from('\n/* SRI test */\n')]);
        intercepted.add(response.url());
        await route.fulfill({ status: 200, contentType: mime, body });
      });
    }
    await page.goto('/encrypted-default/', { waitUntil: 'load' });
    await expect(page.locator('script[data-pjax]')).toHaveCount(1);
    await expect(page.locator('link[rel="stylesheet"]')).toHaveCount(1);
    expect(intercepted.size).toBe(Number(changed !== 'none'));
    expect(await page.evaluate(() => typeof window.hexoBlogEncrypt)).toBe(changed === 'js' ? 'undefined' : 'object');
    if (changed !== 'js') expect(await page.evaluate(() => typeof window.hexoBlogEncrypt.init)).toBe('function');

    await page.evaluate(() => {
      const p = document.createElement('button');
      p.id = 'sri-probe';
      p.className = 'hbe-button-hidden';
      p.textContent = 'Probe';
      document.body.append(p);
    });
    const probe = page.locator('#sri-probe');
    await expect(probe).toHaveCount(1);
    if (changed === 'css') await expect(probe).toBeVisible();
    else await expect(probe).toBeHidden();
  });
}
