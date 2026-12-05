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

for (const mapped of [true, false]) {
  for (const mime of ['application/javascript', 'application/javascript; charset=windows-1252']) {
    test(`signed UTF-8 reader on a legacy host (map: ${mapped}, ${mime})`, async ({ page }) => {
      const { createGenerator } = require('../../src/server/generator');
      const bundlePath = require.resolve('../../lib/hbe.bundle.js');
      const [, js] = createGenerator({ bundlePath, cssPath: require.resolve('../../lib/hbe.style.css'),
        sourcemapPath: mapped ? bundlePath + '.map' : null })();
      const bytes = js.data();
      expect(bytes.subarray(0, 3).toString('hex')).toBe('efbbbf');
      const withoutBOM = bytes.subarray(3);
      const controlSRI = 'sha384-' + require('node:crypto').createHash('sha384').update(withoutBOM).digest('base64');
      const policy = "default-src 'none'; script-src 'self'; style-src 'self'; worker-src 'none'; connect-src 'none'";
      // Real HTTP headers: an intercepted JS response can lose its charset in WebKit.
      const server = require('node:http').createServer((req, res) => {
        const path = new URL(req.url, 'http://localhost').pathname;
        const control = req.url.endsWith('?no-bom');
        if (path === '/' + js.path) {
          res.writeHead(200, { 'Content-Type': mime }).end(control ? withoutBOM : bytes);
        } else if (path === '/legacy') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=windows-1252', 'Content-Security-Policy': policy });
          res.end(`<html lang="zh"><body><section data-hbe-format="3"></section>
            <script src="/${js.path}${control ? '?no-bom' : ''}" integrity="${control ? controlSRI : js.integrity}"></script></body></html>`);
        } else if (path === '/') {
          // Frames have no implicit /favicon.ico request under default-src 'none'.
          res.writeHead(200, { 'Content-Type': 'text/html' }).end(
            '<iframe id="signed" src="/legacy"></iframe><iframe id="control" src="/legacy?no-bom"></iframe>');
        } else res.writeHead(404).end();
      });
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      try {
        await page.addInitScript(() => {
          window.violations = [];
          document.addEventListener('securitypolicyviolation', e => window.violations.push(e.violatedDirective));
        });
        await page.goto('http://127.0.0.1:' + server.address().port);
        const frame = page.frameLocator('#signed');
        await expect(frame.getByRole('alert')).toHaveText('hexo-blog-encrypt: 此页面由插件版本不兼容的构建生成. 升级插件后请重新构建站点.');
        expect(await frame.locator('body').evaluate(() => [document.characterSet, window.violations]))
          .toEqual(['windows-1252', []]);
        // A freshly signed no-BOM copy must actually run but misdecode the UTF-8.
        const control = page.frameLocator('#control').getByRole('alert');
        await expect(control).toContainText('hexo-blog-encrypt:');
        await expect(control).not.toContainText('此页面');
      } finally {
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
      }
    });
  }
}
