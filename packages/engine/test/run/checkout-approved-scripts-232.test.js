// #232 (acceptance tests, written before the code): the run's dependency check (checkout.js
// prepareDeps) lets the install scripts run that
// - the owner allowed at a dependency gate (<workspace>/security/install-scripts.json, #166), or
// - the project's BASE branch already approves (root package.json npm `allowScripts`, exact
//   `name@version` set to true), read from `worktree.repo` at the run's base `worktree.base`;
// an approval the run's own branch adds (a new entry, a version bump) does not count.
// deps.ready (and the run log) name the packages whose install script stayed blocked
// (ensureDeps' `scripts_blocked`).
// The cache itself (depsCache.ensureDeps, the boundary that spawns npm) is replaced by a recording
// stub: the test checks the `allowScript` decision checkout hands it and the event it records.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const depsCache = require('../../engine/deps-cache');
const { methods } = require('../../engine/run/checkout');
const { allowInstallScript } = require('../../domains/security/dependency-guard');

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

const writePkg = (dir, allowScripts) => fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'p', allowScripts }, null, 2));

// main approves node-pty@1.1.0; the run's branch (checked out) adds esbuild and bumps node-pty
function runRepo(t) {
  const repo = tmp(t, 'checkout-232-repo-');
  git(repo, 'init', '-q');
  writePkg(repo, { 'node-pty@1.1.0': true });
  fs.writeFileSync(path.join(repo, 'package-lock.json'), '{}');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'base');
  git(repo, 'switch', '-q', '-c', 'run-branch');
  writePkg(repo, { 'node-pty@1.1.0': true, 'node-pty@1.2.0': true, 'esbuild@0.20.0': true });
  git(repo, 'commit', '-q', '-am', 'the run approves its own scripts');
  return repo;
}

// prepareDeps on a fake run whose ensureDeps records its options and answers `result`
async function prepare(t, { result = null } = {}) {
  const repo = runRepo(t);
  const ws = tmp(t, 'checkout-232-ws-');
  const seen = [];
  t.mock.method(depsCache, 'ensureDeps', async (opts) => {
    seen.push(opts);
    return result || { status: 'miss', lockfile: 'package-lock.json', manager: 'npm', key: 'k232', entry: path.join(ws, 'cache', 'deps', 'p', 'k232'), seconds: 1, scripts_blocked: [] };
  });
  const events = [];
  const run = {
    machine: { simulated: false }, runDir: path.join(ws, 'runs', 'r-232'), projectId: 'p', abort: new AbortController(),
    ctx: { worktree_dir: repo }, worktree: { repo, base: 'main', dir: repo, workDir: repo },
    emitEvent: (type, ev) => events.push({ type, ...ev }),
  };
  await methods.prepareDeps.call(run, 'worktree', repo, 'worktree ready');
  assert.equal(seen.length, 1, 'the run checks its dependencies once');
  return { ws, opts: seen[0], events };
}

test('#232 an install script the base branch approves is allowed in the run\'s deps cache', async (t) => {
  const { opts } = await prepare(t);
  assert.equal(typeof opts.allowScript, 'function');
  assert.equal(opts.allowScript('node-pty', '1.1.0'), true, 'node-pty@1.1.0 is approved by the base\'s package.json allowScripts');
});

test('#232 a run cannot approve itself: an allowScripts entry or a version bump only its branch adds stays blocked', async (t) => {
  const { opts } = await prepare(t);
  assert.equal(opts.allowScript('esbuild', '0.20.0'), false, 'esbuild is approved only by the run\'s branch');
  assert.equal(opts.allowScript('node-pty', '1.2.0'), false, 'the bumped version is not approved until the base has it');
  assert.equal(opts.allowScript('left', '1.0.0'), false, 'a package nobody approved stays blocked');
});

test('#232 the owner\'s list still allows a script the project does not approve', async (t) => {
  const { ws, opts } = await prepare(t);
  allowInstallScript(ws, 'esbuild', '0.20.0');
  assert.equal(opts.allowScript('esbuild', '0.20.0'), true);
});

test('#232 deps.ready and the run log name the packages whose install script was blocked', async (t) => {
  const result = { status: 'miss', lockfile: 'package-lock.json', manager: 'npm', key: 'k232', entry: 'e232', seconds: 2, scripts_blocked: ['esbuild@0.20.0', 'sharp@0.33.0'] };
  const { events } = await prepare(t, { result });
  const ready = events.filter((e) => e.type === 'deps.ready');
  assert.equal(ready.length, 1, JSON.stringify(events.map((e) => e.type)));
  assert.deepEqual(ready[0].scripts_blocked, ['esbuild@0.20.0', 'sharp@0.33.0']);
  const logs = events.filter((e) => e.type === 'log').map((e) => String(e.message));
  assert.equal(logs.some((m) => m.includes('esbuild@0.20.0') && m.includes('sharp@0.33.0')), true, `a log line names the blocked packages: ${JSON.stringify(logs)}`);
});

test('#232 nothing blocked: deps.ready says so with an empty list', async (t) => {
  const { events } = await prepare(t);
  const ready = events.filter((e) => e.type === 'deps.ready');
  assert.equal(ready.length, 1);
  assert.deepEqual(ready[0].scripts_blocked, []);
});
