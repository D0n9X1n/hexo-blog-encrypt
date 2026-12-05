'use strict';

function registerReleaseContracts({ test, assert, path, repoRoot, read }) {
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
}

module.exports = { registerReleaseContracts };
