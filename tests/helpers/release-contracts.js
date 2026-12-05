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

  const workflowDir = path.join(repoRoot, '.github', 'workflows');
  const workflowFiles = fs.readdirSync(workflowDir).filter(name => /\.ya?ml$/.test(name));
  const workflow = name => load(read(path.join(workflowDir, name)));

  test('every parsed action has a full commit pin and an adjacent major-version comment', () => {
    for (const name of workflowFiles) {
      const uses = Object.values(workflow(name).jobs)
        .flatMap(job => [job, ...(job.steps || [])]).filter(step => step.uses).map(step => step.uses);
      const annotated = [...read(path.join(workflowDir, name)).matchAll(/^\s*(?:-\s+)?uses:\s+(\S+@[a-f0-9]{40})\s+# v\d+\s*$/gm)];
      assert.deepEqual(annotated.map(m => m[1]).sort(), uses.sort(), name);
    }
  });

  test('registry and CI jobs retain only their required permissions', () => {
    const permissions = (w, job) => w.jobs[job].permissions || w.permissions;
    const ci = workflow('test.yml');
    assert.deepEqual(ci.permissions, { contents: 'read' });
    for (const job of Object.keys(ci.jobs)) assert.deepEqual(permissions(ci, job), ci.permissions);
    const release = workflow('release.yml');
    assert.deepEqual(permissions(release, 'publish'), { contents: 'read', 'id-token': 'write' });
    assert.deepEqual(permissions(release, 'github-release'), { contents: 'write', issues: 'read', 'pull-requests': 'read' });
    assert.equal(release.jobs['github-release'].needs, 'publish');
    assert.equal(release.jobs['github-release'].if, undefined, 'must require a successful publish');
    const mirror = workflow('publish-gh-packages.yml');
    assert.deepEqual(permissions(mirror, 'publish'), { contents: 'read', 'id-token': 'write', packages: 'write' });
    const wiki = workflow('publish-wiki.yml');
    assert.deepEqual(wiki.permissions, { contents: 'read' });
    assert.deepEqual(permissions(wiki, 'publish'), { contents: 'write' });
    const pages = workflow('deploy-demo.yml');
    for (const job of ['build', 'deploy']) {
      assert.deepEqual(permissions(pages, job), { contents: 'read', pages: 'write', 'id-token': 'write' });
    }
  });

  test('publishing accepts only numeric release versions at or above both floors', () => {
    const check = (...versions) => spawnSync(process.execPath, ['scripts/check-publish-versions.js', ...versions], { cwd: repoRoot, encoding: 'utf8' });
    for (const versions of [['v22.14.0', '11.5.1'], ['24.0.0', '11.10.0'], ['v22.14.1', '12.0.0']]) {
      const result = check(...versions);
      assert.equal(result.status, 0, result.stderr);
    }
    for (const versions of [['v22.9.99', '11.5.1'], ['v22.13.99', '12.0.0'], ['v21.99.99', '11.5.1'], ['24.0.0', '11.5.0'], ['24.0.0', '10.99.99'],
      ['v24', '11.5.1'], ['24.0.0', '11.x.9'], ['v24.0.0-rc.1', '11.5.1'], ['24.0.0', '11.5.1+build'], ['24.0.0', '011.5.1'], []]) {
      const result = check(...versions);
      assert.equal(result.status, 1, versions.join(' '));
      assert.ok(result.stderr.trim());
    }
  });

  test('only registry publish jobs upgrade npm and verify installed tool versions before the project install', () => {
    const publishFiles = ['release.yml', 'publish-gh-packages.yml'];
    for (const name of workflowFiles) {
      for (const [id, { steps }] of Object.entries(workflow(name).jobs)) {
        const upgrade = steps.findIndex(s => /npm install -g npm@/.test(s.run));
        const check = steps.findIndex(s => s.run?.includes('scripts/check-publish-versions.js'));
        if (!publishFiles.includes(name) || id !== 'publish') {
          assert.equal(upgrade, -1, `${name}: ${id}`);
          assert.equal(check, -1, `${name}: ${id}`);
          continue;
        }
        const setup = steps.findIndex(s => s.uses?.startsWith('actions/setup-node@'));
        assert.equal(String(steps[setup].with['node-version']), '24', name);
        const install = steps.findIndex(s => /npm (?:ci\b|install (?!-g))/.test(s.run));
        assert.ok(setup < upgrade && upgrade < check && check < install, name);
        assert.equal(steps[upgrade].run, 'npm install -g npm@11.21.3');
        assert.equal(steps[check].run, 'node scripts/check-publish-versions.js "$(node --version)" "$(npm --version)"');
        for (const i of [setup, upgrade, check, install]) assert.equal(steps[i].if, undefined);
      }
    }
    const cache = workflow('release.yml').jobs.publish.steps.find(s => s.uses?.startsWith('actions/cache@'));
    for (const key of ['key', 'restore-keys']) assert.ok(cache.with[key].includes('node24-'));
  });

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
