'use strict';

const { build } = require('esbuild');

async function installProbe(page, file) {
  const { outputFiles } = await build({
    entryPoints: [require.resolve(file)], write: false, bundle: true,
    format: 'iife', globalName: 'SP1Probe', target: 'es2018',
  });
  await page.goto('/plain-page/');
  await page.addScriptTag({ content: outputFiles[0].text });
}

module.exports = { installProbe };
