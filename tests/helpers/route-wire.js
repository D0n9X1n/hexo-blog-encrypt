'use strict';

// Only for trusted test wire values, not an HTML encoder.
async function routeWire(page, path, wire) {
  await page.route('**' + path, async route => {
    const response = await route.fetch();
    let body = await response.text();
    const attrs = {
      'hbe-format': wire.format, salt: wire.salt, nonce: wire.nonce,
      'auto-save': wire.autoSave, 'kdf-iterations': wire.iterations,
    };
    for (const [name, value] of Object.entries(attrs)) {
      body = body.replace(new RegExp(`data-${name}="[^"]*"`), () => `data-${name}="${value}"`);
    }
    body = body.replace(/(<script id="hbeData"[^>]*>)[\s\S]*?(<\/script>)/,
      (_, start, end) => start + wire.ciphertext + end);
    await route.fulfill({ response, body });
  });
}

module.exports = { routeWire };
