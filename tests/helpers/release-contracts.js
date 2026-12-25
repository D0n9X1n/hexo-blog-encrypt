'use strict';

const { execFileSync, spawnSync } = require('node:child_process');
const os = require('node:os');

function registerReleaseContracts({ test, assert, fs, path, repoRoot, read, load }) {
  const source = (...parts) => read(path.join(repoRoot, ...parts));
  const manifest = () => JSON.parse(source('package.json'));
  const locked = () => JSON.parse(source('package-lock.json')).packages;

  test('YAML contracts use a direct, locked development dependency only', () => {
    const pkg = manifest();
    const packages = locked();
    const parser = packages['node_modules/js-yaml'];
    assert.match(pkg.devDependencies['js-yaml'], /^\^5\.\d+\.\d+$/);
    assert.deepEqual(packages[''].devDependencies, pkg.devDependencies);
    assert.equal(parser.dev, true);
    // npm ls also rejects an installed parser outside the manifest's range.
    const installed = JSON.parse(execFileSync('npm', ['ls', '--depth=0', '--json', 'js-yaml'], { cwd: repoRoot }));
    assert.equal(installed.dependencies['js-yaml'].version, parser.version);
    assert.match(parser.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
    assert.deepEqual(pkg.dependencies || {}, {});
    assert.deepEqual(pkg.files, ['index.js', 'src/server/', 'lib/']);
  });

  for (const [name, floor] of [
    ['cross-spawn', [7, 1, 0]], ['glob', [14, 0, 6]],
    ['dompurify', [3, 5, 0]], ['minimatch', [11, 0, 8]],
  ]) {
    test(`locked ${name} resolutions include the advisory fix`, () => {
      const entries = Object.entries(locked()).filter(([key]) => key.endsWith(`/node_modules/${name}`) || key === `node_modules/${name}`);
      assert.ok(entries.length, `no ${name} resolution checked`);
      for (const [key, { version }] of entries) {
        assert.match(version, /^\d+\.\d+\.\d+$/);
        const parts = version.split('.').map(Number);
        // Both minimatch advisory ranges start at 7.x or later.
        if (name === 'minimatch' && parts[0] < 7) continue;
        const difference = parts.map((n, i) => n - floor[i]).find(n => n !== 0);
        assert.ok((difference || 0) >= 0, `${key}@${version} needs >=${floor.join('.')}`);
      }
    });
  }

  const workflowDir = path.join(repoRoot, '.github', 'workflows');
  const workflowFiles = fs.readdirSync(workflowDir).filter(name => /\.ya?ml$/.test(name));
  const workflow = name => load(read(path.join(workflowDir, name)));

  function assertActionPins(text, name) {
    const uses = yaml => Object.values(load(yaml).jobs)
      .flatMap(job => [job, ...(job.steps || [])]).filter(step => Object.hasOwn(step, 'uses')).map(step => step.uses);
    // Mark the annotated scalar, then check that each parsed job or step actually changed.
    // A lookalike line inside an input or shell script cannot annotate an unrelated step.
    const pinLine = /^([ \t]*(?:-[ \t]+)?uses:[ \t]+)(\S+@[a-f0-9]{40})[ \t]+# v(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))?[ \t]*$/gm;
    assert.deepEqual(uses(text.replace(pinLine, '$1$2-checked')), uses(text).map(ref => `${ref}-checked`), name);
  }

  test('action pins accept only a full SHA with its own major or exact release label', () => {
    const sha = '3d3c42e5aac5ba805825da76410c181273ba90b1';
    const pin = `actions/checkout@${sha}`;
    const job = step => `jobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: ${step}\n`;
    for (const ref of [`${pin} # v7`, `${pin} # v7.0.1`]) assertActionPins(job(ref), ref);
    for (const ref of [
      'actions/checkout@v7 # v7', 'actions/checkout@v7.0.1 # v7.0.1',
      `${pin.slice(0, -1)} # v7.0.1`, `${pin}0 # v7.0.1`,
      `actions/checkout@${sha.toUpperCase()} # v7.0.1`, pin,
      `${pin} # v7.0`, `${pin} # v7.0.x`, `${pin} # v7.00.1`, `${pin} # v7.0.1 extra`,
      `${pin}\n        # v7.0.1`, `${pin}\n        with:\n          uses: ${pin} # v7.0.1`,
    ]) assert.throws(() => assertActionPins(job(ref), ref), assert.AssertionError, ref);
  });

  test('every parsed action has a full commit pin and an adjacent version comment', () => {
    for (const name of workflowFiles) assertActionPins(read(path.join(workflowDir, name)), name);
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
        assert.equal(String(steps[setup].with['node-version']), '26', name);
        const install = steps.findIndex(s => /npm (?:ci\b|install (?!-g))/.test(s.run));
        assert.ok(setup < upgrade && upgrade < check && check < install, name);
        assert.equal(steps[upgrade].run, 'npm install -g npm@11.21.3');
        assert.equal(steps[check].run, 'node scripts/check-publish-versions.js "$(node --version)" "$(npm --version)"');
        for (const i of [setup, upgrade, check, install]) assert.equal(steps[i].if, undefined);
      }
    }
    const cache = workflow('release.yml').jobs.publish.steps.find(s => s.uses?.startsWith('actions/cache@'));
    for (const key of ['key', 'restore-keys']) assert.ok(cache.with[key].includes('node26-'));
  });

  const mirrorJob = () => workflow('publish-gh-packages.yml').jobs.publish;
  const unconditional = step => {
    assert.equal(step.if, undefined);
    assert.equal(step['continue-on-error'], undefined);
  };
  const tmpDir = t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hbe-release-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
  };
  const tagEnv = { INPUT_TAG: '${{ inputs.tag }}', EVENT_REF: '${{ github.ref }}' };

  test('the first mirror step checks the actual event tag without a checkout or external commands', t => {
    const [guard] = mirrorJob().steps;
    unconditional(guard);
    assert.deepEqual(guard.env, tagEnv);
    assert.equal(guard.uses, undefined);
    const cwd = tmpDir(t);
    for (const [input, ref, valid] of [
      ['', 'refs/tags/v4.2.0', true], ['v4.2.0-rc.1', 'refs/tags/v4.2.0-rc.1', true],
      ['', 'refs/heads/v4.2.0', false], ['v4.2.0', 'refs/heads/master', false],
      ['v4.2.0', 'refs/tags/v4.3.0', false], ['', 'v4.2.0', false], ['', '', false],
      ['', 'refs/tags/v4.2', false], ['', 'refs/tags/v4.2.0;extra', false],
    ]) {
      const result = spawnSync('/bin/bash', ['-c', guard.run], { cwd, encoding: 'utf8', env: { PATH: '', INPUT_TAG: input, EVENT_REF: ref } });
      assert.equal(result.status, valid ? 0 : 1, `${input} / ${ref}: ${result.stderr}`);
      if (!valid) assert.ok(result.stderr.trim());
    }
    assert.deepEqual(fs.readdirSync(cwd), []);
  });

  test('immutable checkout and release identity proof precede all setup and installs', t => {
    const [, checkout, proof] = mirrorJob().steps;
    unconditional(checkout);
    assert.ok(checkout.uses.startsWith('actions/checkout@'));
    assert.deepEqual(checkout.with, { ref: '${{ github.sha }}', 'fetch-depth': 0, 'fetch-tags': true, 'persist-credentials': false });
    unconditional(proof);
    assert.deepEqual(proof.env, { ...tagEnv, EVENT_SHA: '${{ github.sha }}' });
    assert.ok(proof.id);
    const lines = proof.run.trim().split('\n');
    assert.equal(lines[0], 'set -euo pipefail');
    assert.ok(lines.findIndex(l => l.includes('scripts/resolve-gh-pkg-ref.sh')) > 0);
    const output = path.join(tmpDir(t), 'output');
    fs.writeFileSync(output, '');
    const result = spawnSync('/bin/bash', ['-c', proof.run], { cwd: repoRoot, encoding: 'utf8',
      env: { ...process.env, INPUT_TAG: '', EVENT_REF: 'refs/heads/master', EVENT_SHA: '', GITHUB_OUTPUT: output } });
    assert.equal(result.status, 1, result.stderr);
    assert.equal(read(output), '', 'a failed proof must not emit a step output');
    const cwd = tmpDir(t);
    const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { cwd, encoding: 'utf8' }).trim();
    git('init', '-q');
    fs.mkdirSync(path.join(cwd, 'scripts'));
    fs.copyFileSync(path.join(repoRoot, 'scripts/resolve-gh-pkg-ref.sh'), path.join(cwd, 'scripts/resolve-gh-pkg-ref.sh'));
    fs.writeFileSync(path.join(cwd, 'package.json'), '{"version":"4.2.0"}');
    git('add', '.');
    git('-c', 'commit.gpgSign=false', 'commit', '-qm', 'release');
    git('-c', 'tag.gpgSign=false', 'tag', '-a', 'v4.2.0', '-m', 'release');
    const valid = spawnSync('/bin/bash', ['-c', proof.run], { cwd, encoding: 'utf8',
      env: { ...process.env, INPUT_TAG: '', EVENT_REF: 'refs/tags/v4.2.0', EVENT_SHA: git('rev-parse', 'HEAD'), GITHUB_OUTPUT: output } });
    assert.equal(valid.status, 0, valid.stderr);
    assert.equal(read(output), 'version=4.2.0\n');
  });

  test('mirror lookup uses only the proved version; credentials, tests, pack, rewrite and publish remain scoped', () => {
    const w = workflow('publish-gh-packages.yml');
    const { steps } = w.jobs.publish;
    const skip = steps.findIndex(s => s.run?.includes('npm view'));
    const proof = steps[2];
    const version = '${{ steps.' + proof.id + '.outputs.version }}';
    assert.equal(steps[skip].env.VERSION, version);
    assert.ok(steps[skip].run.includes('npm view "@d0n9x1n/hexo-blog-encrypt@$VERSION" version'));
    for (const value of ['true', 'false']) assert.ok(steps[skip].run.includes(`"skip=${value}" >> "$GITHUB_OUTPUT"`));
    const install = steps.findIndex(s => s.run?.includes('npm ci'));
    assert.ok(install > 2 && install < skip);
    assert.match(steps[install].run, /if \[ -f package-lock\.json \]; then\s+npm ci\b[^\n]*\nelse\s+npm install\b/);
    const downstream = steps.slice(skip + 1);
    assert.deepEqual(downstream.map(s => s.if), Array(4).fill(`steps.${steps[skip].id}.outputs.skip != 'true'`));
    assert.equal(downstream[0].run, 'npm test');
    assert.match(downstream[1].run, /npm pack --dry-run --json > pack\.json\s+node build\/verify-pack\.js pack\.json/);
    assert.ok(downstream[2].run.includes("pkg.name = '@d0n9x1n/hexo-blog-encrypt'"));
    assert.equal(downstream[3].run, 'npm publish --provenance --access public');
    const token = '${{ secrets.GITHUB_TOKEN }}';
    assert.equal(steps[skip].env.NODE_AUTH_TOKEN, token);
    assert.equal(downstream[3].env.NODE_AUTH_TOKEN, token);
    assert.equal((JSON.stringify(w).match(/secrets\./g) || []).length, 2);

    const canonical = workflow('release.yml').jobs.publish.steps;
    const demo = canonical.findIndex(s => s.run?.includes('demo/package.json'));
    const tests = canonical.findIndex(s => s.run === 'npm test');
    const pack = canonical.findIndex(s => s.run?.includes('node build/verify-pack.js'));
    const publish = canonical.findIndex(s => s.run === 'npm publish --provenance --access public');
    assert.ok(demo >= 0 && demo < tests && tests < pack && pack < publish);
    for (const i of [demo, tests, pack, publish]) unconditional(canonical[i]);
    assert.doesNotMatch(JSON.stringify(workflow('release.yml')), /secrets\.|NODE_AUTH_TOKEN/);
  });

  test('no workflow interpolates an Actions expression into a shell program', () => {
    for (const name of workflowFiles) {
      for (const job of Object.values(workflow(name).jobs)) {
        for (const step of job.steps || []) assert.ok(!step.run?.includes('${{'), `${name}: ${step.name}`);
      }
    }
  });

  test('CI matrix values and demo freshness cross the shell boundary via quoted environment variables', () => {
    const jobs = workflow('test.yml').jobs;
    const server = jobs['lint-and-server'];
    assert.deepEqual(server.strategy.matrix, { hexo: ['7', '8'], include: [{ hexo: '7', primary: true }] });
    for (const { steps } of [server, jobs.e2e]) {
      assert.equal(String(steps.find(s => s.uses?.startsWith('actions/setup-node@')).with['node-version']), '26');
    }
    assert.deepEqual(jobs.e2e.strategy.matrix.browser, ['chromium', 'firefox', 'webkit']);
    for (const { steps } of [server, jobs.e2e]) {
      const fixture = steps.find(s => s.run?.includes('npm pkg set'));
      assert.equal(fixture.env?.HEXO, '${{ matrix.hexo }}');
      assert.ok(fixture.run.includes('"dependencies.hexo=^$HEXO"'));
    }
    const browsers = jobs.e2e.steps.filter(s => s.run?.includes('npx playwright'));
    assert.equal(browsers.length, 2);
    for (const step of browsers) {
      assert.equal(step.env.BROWSER, '${{ matrix.browser }}');
      assert.ok(step.run.includes('"$BROWSER"'));
    }
    assert.equal(browsers[1].env.SHARD, '${{ matrix.shard }}');
    assert.ok(browsers[1].run.includes('"$SHARD/2"'));
    assert.ok(jobs['release-tooling'].steps.some(s => s.run === 'bash scripts/test-resolve-gh-pkg-ref.sh' && !s.if));

    const demo = workflow('deploy-demo.yml').jobs;
    const fresh = demo.build.steps.findIndex(s => s.id === 'freshness');
    const check = demo.build.steps[fresh];
    assert.equal(check.env?.HEAD_SHA, '${{ github.event.workflow_run.head_sha }}');
    assert.equal(check.if, "github.event_name == 'workflow_run'");
    assert.ok(check.run.includes('[ "$REMOTE_SHA" != "$HEAD_SHA" ]'));
    for (const step of demo.build.steps.slice(fresh + 1)) assert.equal(step.if, "steps.freshness.outputs.stale != 'true'");
    assert.equal(demo.deploy.if, "needs.build.outputs.stale != 'true'");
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

    const file = path.join(tmpDir(t), 'pack.json');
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
