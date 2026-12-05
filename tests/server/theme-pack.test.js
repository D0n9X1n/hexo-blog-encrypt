'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');

test('pack verifier rejects each missing shipped theme', () => {
  const cwd = path.resolve(__dirname, '../..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hbe-sp4-pack-'));
  try {
    const [pack] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--json'], { cwd, encoding: 'utf8' }));
    const json = path.join(dir, 'pack.json');
    for (const theme of require('../helpers/buildSite').discoverThemes()) {
      const missing = `lib/hbe.${theme}.html`;
      assert.ok(pack.files.some((f) => f.path === missing));
      fs.writeFileSync(json, JSON.stringify([{ ...pack, files: pack.files.filter((f) => f.path !== missing) }]));
      const p = spawnSync(process.execPath, ['build/verify-pack.js', json], { cwd, encoding: 'utf8' });
      assert.equal(p.status, 1, missing);
      assert.ok(p.stderr.includes(missing));
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
