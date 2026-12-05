'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Like the CI lint job, use ESLint only on a runtime it supports.
test('only the reader entry point, UI and DOM use module parsing', { skip: process.versions.node.split('.')[0] === '18' }, async () => {
  const { ESLint } = require('eslint');
  const root = path.resolve(__dirname, '../..');
  const lint = new ESLint({ cwd: root });
  for (const dir of ['src/browser', 'src/server', 'build']) {
    for (const name of fs.readdirSync(path.join(root, dir)).filter(n => n.endsWith('.js'))) {
      const file = `${dir}/${name}`;
      const config = await lint.calculateConfigForFile(file);
      assert.equal(config.languageOptions.sourceType,
        ['src/browser/main.js', 'src/browser/ui.js', 'src/browser/dom.js'].includes(file) ? 'module' : 'commonjs', file);
    }
  }
});
