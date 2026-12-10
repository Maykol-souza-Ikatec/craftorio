// packages/engine/engine/deps-cache.js (#510): a repository with no package.json at the root and one
// independent Node project per subfolder (backend/, frontend/, each with its own lockfile, not an npm
// workspaces monorepo) gets each subproject's dependencies installed, so its first suite finds its tools
// (`sh: 1: vitest: not found` before). `run` is injected (a fake installer): never spawns a real npm.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const depsCache = require('../../engine/deps-cache');

function tmpDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

function npmProject(dir, name) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, scripts: { test: 'vitest run' } }));
  fs.writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify({ name, lockfileVersion: 3, packages: { '': { name } } }));
}

// A fake `npm ci`: answers --version, otherwise records the folder and writes the sentinel ensureDeps reads.
function fakeRun(installs) {
  return async (cmd, args, opts = {}) => {
    if (args[0] === '--version') return { code: 0, output: '1.0.0', timedOut: false };
    installs.push(path.resolve(opts.cwd));
    const nm = path.join(opts.cwd, 'node_modules');
    fs.mkdirSync(nm, { recursive: true });
    fs.writeFileSync(path.join(nm, '.package-lock.json'), '{}');
    return { code: 0, output: '', timedOut: false };
  };
}

test('ensureDeps: a repository with one Node project per subfolder (backend/, frontend/) and none at the root installs each subproject (#510)', async (t) => {
  const cacheDir = tmpDir(t, 'cache-');
  const wt = tmpDir(t, 'wt-');
  npmProject(path.join(wt, 'backend'), 'backend');
  npmProject(path.join(wt, 'frontend'), 'frontend');
  const installs = [];

  const r = await depsCache.ensureDeps({ workDir: wt, cacheDir, project: 'p', env: {}, run: fakeRun(installs) });

  assert.notEqual(r.status, 'none', 'the subprojects\' lockfiles are found');
  for (const sub of ['backend', 'frontend']) {
    assert.ok(fs.existsSync(path.join(wt, sub, 'node_modules', '.package-lock.json')), `${sub}/node_modules is installed`);
  }
  assert.deepEqual(installs.map((d) => path.basename(d)).sort(), ['backend', 'frontend'], 'one install per subproject, run in its own folder');
});

test('ensureDeps: the subprojects\' result names each lockfile and links each subfolder; a repeat call reads linked, another worktree hits the cache (#510)', async (t) => {
  const cacheDir = tmpDir(t, 'cache-');
  const wtA = tmpDir(t, 'wtA-');
  npmProject(path.join(wtA, 'backend'), 'backend');
  npmProject(path.join(wtA, 'frontend'), 'frontend');
  const installs = [];
  const run = fakeRun(installs);

  const r1 = await depsCache.ensureDeps({ workDir: wtA, cacheDir, project: 'p', env: {}, run });
  assert.equal(r1.status, 'miss');
  assert.equal(r1.lockfile, 'backend/package-lock.json, frontend/package-lock.json');
  assert.equal(r1.manager, 'npm');
  assert.ok(r1.entry);
  assert.deepEqual(r1.subprojects.map((s) => [s.dir, s.status]), [['backend', 'miss'], ['frontend', 'miss']]);
  for (const sub of ['backend', 'frontend']) assert.ok(depsCache.linkTarget(path.join(wtA, sub, 'node_modules')), `${sub}/node_modules links into the cache`);

  const r2 = await depsCache.ensureDeps({ workDir: wtA, cacheDir, project: 'p', env: {}, run, previous: r1 });
  assert.equal(r2.status, 'linked');
  assert.equal(r2.key, r1.key);

  const wtB = tmpDir(t, 'wtB-');
  npmProject(path.join(wtB, 'backend'), 'backend');
  npmProject(path.join(wtB, 'frontend'), 'frontend');
  const r3 = await depsCache.ensureDeps({ workDir: wtB, cacheDir, project: 'p', env: {}, run });
  assert.equal(r3.status, 'hit');
  assert.equal(installs.length, 2, 'the second worktree installs nothing');
  assert.deepEqual(depsCache.unlinkDeps(wtB).map((p) => path.relative(wtB, p)).sort(), [path.join('backend', 'node_modules'), path.join('frontend', 'node_modules')]);
});

test('the run names each subproject\'s install in its repository commands, and tells its agents each subfolder\'s node_modules is linked (#510)', async (t) => {
  const { methods } = require('../../engine/run/checkout');
  const wt = tmpDir(t, 'wt-');
  npmProject(path.join(wt, 'backend'), 'backend');
  npmProject(path.join(wt, 'frontend'), 'frontend');
  const events = [];
  const fake = { emitEvent: (type, e) => events.push({ type, ...e }), ctx: { inputs: {} }, machine: { simulated: true }, ignoreInstallScripts: true, suiteCommand: () => null, wf: { steps: [] } };

  methods.logRepoCommands.call(fake, wt);
  const line = events.find((e) => /repository commands/.test(e.message || ''))?.message || '';
  assert.match(line, /`npm ci [^`]*--ignore-scripts` in backend\//);
  assert.match(line, /`npm ci [^`]*--ignore-scripts` in frontend\//);

  fake.deps = { worktree: await depsCache.ensureDeps({ workDir: wt, cacheDir: tmpDir(t, 'cache-'), project: 'p', env: {}, run: fakeRun([]) }) };
  const guide = methods.depsGuide.call(fake);
  for (const sub of ['backend', 'frontend']) assert.match(guide, new RegExp(`Dependencies are ready: \`${sub}/node_modules\` links to the shared dependency cache \\(installed once per package-lock.json content\\)\\. Never run \`npm ci\``));
});

test('a subproject linked to the cache next to one that is not (yarn workspaces): the agents are told the linked node_modules is the cache\'s, and to install the other themselves (#510)', async (t) => {
  const { methods } = require('../../engine/run/checkout');
  const wt = tmpDir(t, 'wt-');
  npmProject(path.join(wt, 'backend'), 'backend');
  fs.mkdirSync(path.join(wt, 'frontend'));
  fs.writeFileSync(path.join(wt, 'frontend', 'package.json'), JSON.stringify({ name: 'frontend', workspaces: ['packages/*'] }));
  fs.writeFileSync(path.join(wt, 'frontend', 'yarn.lock'), '');
  const r = await depsCache.ensureDeps({ workDir: wt, cacheDir: tmpDir(t, 'cache-'), project: 'p', env: {}, run: fakeRun([]) });
  assert.equal(r.status, 'not_cached');
  assert.deepEqual(r.subprojects.map((s) => [s.dir, s.status]), [['backend', 'miss'], ['frontend', 'not_cached']]);

  const guide = methods.depsGuide.call({ deps: { worktree: r }, ctx: {}, wf: { steps: [] } });
  assert.match(guide, /Dependencies are ready: `backend\/node_modules` links to the shared dependency cache .*Never run `npm ci` and never delete `backend\/node_modules`/);
  assert.match(guide, /Dependencies of `frontend\/` are not linked from the shared cache \(yarn workspaces are not cached yet \(only npm's\)\): install them yourself in `frontend\/`/);
});

test('subprojects: only when the root has no lockfile; hidden folders, node_modules and folders without a lockfile are left out (#510)', (t) => {
  const wt = tmpDir(t, 'wt-');
  npmProject(path.join(wt, 'frontend'), 'frontend');
  npmProject(path.join(wt, 'backend'), 'backend');
  npmProject(path.join(wt, '.cache'), 'hidden');
  fs.mkdirSync(path.join(wt, 'docs'));
  assert.deepEqual(depsCache.subprojects(wt), ['backend', 'frontend']);
  npmProject(wt, 'root');
  assert.deepEqual(depsCache.subprojects(wt), [], 'a root lockfile: the root is the project');
});
