// #232 (acceptance tests, written before the code): the install scripts of a cache entry.
// After the install without scripts, the allowed ones are rebuilt (as #166); the packages whose
// install script stays blocked are reported:
// - ensureDeps' result carries `scripts_blocked: ['<name>@<version>', ...]` (sorted), on a miss and
//   on a hit of the same entry (the run's deps.ready lists them either way);
// - the entry records them: entry.json `scripts_blocked` next to the `scripts` facet (the ones that ran);
// - the cache key follows the approved scripts: an entry built without an approval is not reused
//   once the script is approved (a new key, a fresh install that rebuilds it).
// `run` is a fake installer: never spawns a real npm.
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

const LOCK = {
  lockfileVersion: 3,
  packages: {
    '': { name: 'p', dependencies: { esbuild: '0.20.0', left: '1.0.0', 'node-pty': '1.1.0' } },
    'node_modules/esbuild': { version: '0.20.0', hasInstallScript: true },
    'node_modules/left': { version: '1.0.0' },
    'node_modules/node-pty': { version: '1.1.0', hasInstallScript: true },
  },
};

function project(dir) {
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'p', allowScripts: { 'node-pty@1.1.0': true } }));
  fs.writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify(LOCK));
}

function recordingRun() {
  const calls = [];
  const run = async (cmd, args, opts = {}) => {
    calls.push({ cmd, args: [...args] });
    if (args[0] === '--version') return { code: 0, output: '1.0.0', timedOut: false };
    if (args[0] === 'ci') {
      const nm = path.join(opts.cwd, 'node_modules');
      fs.mkdirSync(nm, { recursive: true });
      fs.writeFileSync(path.join(nm, '.package-lock.json'), '{}');
    }
    return { code: 0, output: '', timedOut: false };
  };
  return { calls, run };
}

const nodePtyOnly = (name, version) => name === 'node-pty' && version === '1.1.0';
const rebuilds = (calls) => calls.filter((c) => c.args[0] === 'rebuild').map((c) => c.args.join(' '));

test('#232 a fresh entry rebuilds the approved native package, and the result and entry.json name the blocked ones', async (t) => {
  const wt = tmpDir(t, 'deps-232-wt-');
  project(wt);
  const { calls, run } = recordingRun();
  const r = await depsCache.ensureDeps({ workDir: wt, cacheDir: tmpDir(t, 'deps-232-cache-'), project: 'p', env: {}, run, allowScript: nodePtyOnly });
  assert.equal(r.status, 'miss');
  assert.deepEqual(rebuilds(calls), ['rebuild node-pty@1.1.0 --ignore-scripts=false'], 'the approved script runs after the install without scripts');
  assert.deepEqual(r.scripts_blocked, ['esbuild@0.20.0'], `the result names the blocked install script: ${JSON.stringify(r)}`);
  const meta = JSON.parse(fs.readFileSync(path.join(r.entry, 'entry.json'), 'utf8'));
  assert.deepEqual(meta.scripts_blocked, ['esbuild@0.20.0'], `entry.json records the blocked script: ${JSON.stringify(meta)}`);
  assert.equal(JSON.stringify(meta.scripts || []).includes('node-pty'), true, `entry.json records the script that ran: ${JSON.stringify(meta)}`);
});

test('#232 a second worktree linking the same entry still gets the blocked scripts in its result', async (t) => {
  const cacheDir = tmpDir(t, 'deps-232-cache-');
  const a = tmpDir(t, 'deps-232-wt-a-');
  const b = tmpDir(t, 'deps-232-wt-b-');
  project(a);
  project(b);
  const first = await depsCache.ensureDeps({ workDir: a, cacheDir, project: 'p', env: {}, run: recordingRun().run, allowScript: nodePtyOnly });
  const { calls, run } = recordingRun();
  const r = await depsCache.ensureDeps({ workDir: b, cacheDir, project: 'p', env: {}, run, allowScript: nodePtyOnly });
  assert.equal(r.status, 'hit', `the second worktree reuses the entry: ${JSON.stringify(r)}`);
  assert.equal(r.key, first.key);
  assert.equal(calls.some((c) => c.args[0] === 'ci'), false, 'nothing is installed again');
  assert.deepEqual(r.scripts_blocked, ['esbuild@0.20.0'], `a hit names the blocked scripts too: ${JSON.stringify(r)}`);
});

test('#232 nothing blocked: the result says so with an empty list', async (t) => {
  const wt = tmpDir(t, 'deps-232-wt-');
  project(wt);
  const r = await depsCache.ensureDeps({ workDir: wt, cacheDir: tmpDir(t, 'deps-232-cache-'), project: 'p', env: {}, run: recordingRun().run, allowScript: () => true });
  assert.equal(r.status, 'miss');
  assert.deepEqual(r.scripts_blocked, []);
});

test('#232 an entry built before the script was approved is not reused once it is: a new key, installed again with the rebuild', async (t) => {
  const cacheDir = tmpDir(t, 'deps-232-cache-');
  const a = tmpDir(t, 'deps-232-wt-a-');
  const b = tmpDir(t, 'deps-232-wt-b-');
  project(a);
  project(b);
  const before = await depsCache.ensureDeps({ workDir: a, cacheDir, project: 'p', env: {}, run: recordingRun().run, allowScript: () => false });
  assert.equal(before.status, 'miss');
  const { calls, run } = recordingRun();
  const after = await depsCache.ensureDeps({ workDir: b, cacheDir, project: 'p', env: {}, run, allowScript: nodePtyOnly });
  assert.notEqual(after.key, before.key, 'the approved scripts are part of the key');
  assert.equal(after.status, 'miss', `the entry without the build is not reused: ${JSON.stringify(after)}`);
  assert.deepEqual(rebuilds(calls), ['rebuild node-pty@1.1.0 --ignore-scripts=false']);
});
