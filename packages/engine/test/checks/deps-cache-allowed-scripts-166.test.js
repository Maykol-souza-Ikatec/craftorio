// #166 (developer's tests): the install scripts the owner allowed at the dependency gate run after the install
// without scripts (`npm rebuild <name@version> --ignore-scripts=false`), are part of the cache key, and the
// ones still not allowed are named in the log. `run` is a fake installer: never spawns a real npm.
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
    '': { name: 'p', dependencies: { esbuild: '0.20.0', left: '1.0.0', 'node-pty': '1.0.0' } },
    'node_modules/esbuild': { version: '0.20.0', hasInstallScript: true },
    'node_modules/left': { version: '1.0.0' },
    'node_modules/node-pty': { version: '1.0.0', hasInstallScript: true },
  },
};

function project(dir) {
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'p' }));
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

test('#166 ensureDeps rebuilds only the allowed install scripts and warns about the others', async (t) => {
  const wt = tmpDir(t, 'deps-166-wt-');
  project(wt);
  const logs = [];
  const { calls, run } = recordingRun();
  const r = await depsCache.ensureDeps({
    workDir: wt, cacheDir: tmpDir(t, 'deps-166-cache-'), project: 'p', env: {}, run,
    log: (level, message) => logs.push({ level, message }),
    allowScript: (name, version) => name === 'esbuild' && version === '0.20.0',
  });
  assert.equal(r.status, 'miss');
  const ci = calls.find((c) => c.args[0] === 'ci');
  assert.ok(ci.args.includes('--ignore-scripts'));
  const rebuild = calls.filter((c) => c.args[0] === 'rebuild');
  assert.deepEqual(rebuild.map((c) => c.args), [['rebuild', 'esbuild@0.20.0', '--ignore-scripts=false']]);
  assert.ok(logs.some((l) => l.level === 'warn' && l.message.includes('node-pty@1.0.0')), JSON.stringify(logs));
});

test('#166 an allowed install script changes the cache key; none allowed keeps it as before', async (t) => {
  const keyOf = async (allowScript) => {
    const wt = tmpDir(t, 'deps-166-wt-');
    project(wt);
    const { run } = recordingRun();
    return (await depsCache.ensureDeps({ workDir: wt, cacheDir: tmpDir(t, 'deps-166-cache-'), project: 'p', env: {}, run, allowScript })).key;
  };
  const none = await keyOf(() => false);
  assert.equal(await keyOf(null), none);
  assert.notEqual(await keyOf((name) => name === 'esbuild'), none);
});

test('#166 a failed or stopped rebuild of the allowed scripts is not cached (no entry.json under the key)', async (t) => {
  for (const code of [1, null]) {
    const wt = tmpDir(t, 'deps-166-wt-');
    project(wt);
    const cache = tmpDir(t, 'deps-166-cache-');
    const { run: base } = recordingRun();
    const run = async (cmd, args, opts) => (args[0] === 'rebuild' ? { code, output: 'boom', timedOut: false } : base(cmd, args, opts));
    const r = await depsCache.ensureDeps({ workDir: wt, cacheDir: cache, project: 'p', env: {}, run, allowScript: (name) => name === 'esbuild' });
    assert.equal(r.status, 'local', JSON.stringify(r));
    assert.match(r.reason, code == null ? /was stopped/ : /exited 1/);
    const written = fs.readdirSync(cache, { recursive: true }).filter((f) => path.basename(String(f)) === 'entry.json');
    assert.deepEqual(written, []);
  }
});

test('#166 an alias is allowed by its real name and rebuilt by the folder it is installed under', async (t) => {
  const wt = tmpDir(t, 'deps-166-wt-');
  fs.writeFileSync(path.join(wt, 'package.json'), JSON.stringify({ name: 'p' }));
  fs.writeFileSync(path.join(wt, 'package-lock.json'), JSON.stringify({
    lockfileVersion: 3,
    packages: { '': { name: 'p', dependencies: { fast: 'npm:esbuild@0.20.0' } }, 'node_modules/fast': { name: 'esbuild', version: '0.20.0', hasInstallScript: true } },
  }));
  const seen = [];
  const { calls, run } = recordingRun();
  await depsCache.ensureDeps({ workDir: wt, cacheDir: tmpDir(t, 'deps-166-cache-'), project: 'p', env: {}, run, allowScript: (name) => { seen.push(name); return name === 'esbuild'; } });
  assert.deepEqual(seen, ['esbuild']);
  assert.deepEqual(calls.filter((c) => c.args[0] === 'rebuild').map((c) => c.args), [['rebuild', 'fast@0.20.0', '--ignore-scripts=false']]);
});

test('#166 no rebuild when the scripts run anyway (the project opted out)', async (t) => {
  const wt = tmpDir(t, 'deps-166-wt-');
  project(wt);
  const { calls, run } = recordingRun();
  await depsCache.ensureDeps({ workDir: wt, cacheDir: tmpDir(t, 'deps-166-cache-'), project: 'p', env: {}, run, ignoreScripts: false, allowScript: () => true });
  assert.equal(calls.some((c) => c.args[0] === 'rebuild'), false);
});
