'use strict';

const { execFileSync, spawnSync } = require('node:child_process');
const os = require('node:os');

function registerReleaseContracts({ test, assert, fs, path, repoRoot, read, load }) {
  const source = (...parts) => read(path.join(repoRoot, ...parts));
  const manifest = () => JSON.parse(source('package.json'));
  const locked = () => JSON.parse(source('package-lock.json')).packages;

  test('YAML contracts use a direct, locked development dependency only', () => {
    const pkg = manifest();
    assert.equal(pkg.devDependencies['js-yaml'], '^4.1.0');
    assert.deepEqual(locked()[''].devDependencies, pkg.devDependencies);
    assert.ok(locked()['node_modules/js-yaml'].dev);
    assert.deepEqual(pkg.dependencies || {}, {});
    assert.deepEqual(pkg.files, ['index.js', 'src/server/', 'lib/']);
  });

  for (const [name, floor] of [['cross-spawn', [7, 1, 0]], ['glob', [14, 0, 6]]]) {
    test(`locked ${name} resolutions include the advisory fix`, () => {
      const entries = Object.entries(locked()).filter(([key]) => key.endsWith(`/node_modules/${name}`) || key === `node_modules/${name}`);
      assert.ok(entries.length, `no ${name} resolution checked`);
      for (const [key, { version }] of entries) {
        assert.match(version, /^\d+\.\d+\.\d+$/);
        const parts = version.split('.').map(Number);
        const difference = parts.map((n, i) => n - floor[i]).find(n => n !== 0);
        assert.ok((difference || 0) >= 0, `${key}@${version} needs >=${floor.join('.')}`);
      }
    });
  }

  test('weekly root updates cover npm and GitHub Actions', () => {
    const config = load(source('.github', 'dependabot.yml'));
    assert.equal(config.version, 2);
    assert.deepEqual(config.updates.map(u => u['package-ecosystem']).sort(), ['github-actions', 'npm']);
    for (const update of config.updates) {
      assert.equal(update.directory, '/');
      assert.equal(update.schedule.interval, 'weekly');
    }
  });

  test('supported security reports go to the private advisory form', () => {
    const policy = source('SECURITY.md');
    for (const topic of [/4\.2\.x/, /plugin/i, /browser bundle/i, /release pipeline/i, /do not open a public issue/i]) {
      assert.match(policy, topic);
    }
    assert.ok(policy.includes('https://github.com/D0n9X1n/hexo-blog-encrypt/security/advisories/new'));
  });

  test('the real pack boundary excludes the security policy and release scripts', t => {
    const forbidden = ['SECURITY.md', 'scripts/resolve-gh-pkg-ref.sh'];
    assert.ok(fs.existsSync(path.join(repoRoot, forbidden[0])), 'pack must be tested with SECURITY.md present');
    const pack = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--json'], { cwd: repoRoot }));
    const paths = pack[0].files.map(f => f.path);
    assert.ok(!paths.includes('SECURITY.md') && !paths.some(p => p.startsWith('scripts/')));

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hbe-pack-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    const file = path.join(tmp, 'pack.json');
    const verify = () => spawnSync(process.execPath, ['build/verify-pack.js', file], { cwd: repoRoot, encoding: 'utf8' });
    fs.writeFileSync(file, JSON.stringify(pack));
    const valid = verify();
    assert.equal(valid.status, 0, valid.stderr);
    for (const extra of forbidden) {
      const invalid = [{ ...pack[0], files: [...pack[0].files, { path: extra }] }];
      fs.writeFileSync(file, JSON.stringify(invalid));
      const result = verify();
      assert.equal(result.status, 1);
      assert.ok(result.stderr.includes(extra), result.stderr);
    }
  });
}

module.exports = { registerReleaseContracts };
