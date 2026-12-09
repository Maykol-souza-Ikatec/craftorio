// #232 (test writer): which base the run's dependency check (checkout.js prepareDeps) reads the
// project's approved install scripts from.
// - A remote run (worktree.remote not false) starts from origin/<base>: its package.json allowScripts is
//   read when that ref exists, even when it approves nothing (no fallback to the local branch).
// - A local workflow (worktree.remote: false) reads the local <base>.
// - A project in a subfolder (worktree.workDir under worktree.dir) reads <base>:<subfolder>/package.json.
// depsCache.ensureDeps (the boundary that spawns npm) is replaced by a stub recording the allowScript it gets.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const depsCache = require('../../engine/deps-cache');
const { methods } = require('../../engine/run/checkout');

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

const writePkg = (dir, allowScripts) => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'p', ...(allowScripts ? { allowScripts } : {}) }, null, 2));
};
const commit = (repo, msg) => { git(repo, 'add', '-A'); git(repo, 'commit', '-q', '-m', msg); };

// origin/main approves `remote`; the local main (one commit ahead) approves node-pty@1.1.0; the run's branch adds esbuild
function repoWithOrigin(t, remote) {
  const repo = tmp(t, 'checkout-232-origin-');
  git(repo, 'init', '-q');
  writePkg(repo, remote);
  fs.writeFileSync(path.join(repo, 'package-lock.json'), '{}');
  commit(repo, 'origin state');
  git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  writePkg(repo, { 'node-pty@1.1.0': true });
  commit(repo, 'local main');
  git(repo, 'switch', '-q', '-c', 'run-branch');
  writePkg(repo, { 'node-pty@1.1.0': true, 'esbuild@0.20.0': true });
  commit(repo, 'run');
  return repo;
}

async function allowScriptOf(t, worktree) {
  const ws = tmp(t, 'checkout-232-ws-');
  const seen = [];
  t.mock.method(depsCache, 'ensureDeps', async (opts) => {
    seen.push(opts);
    return { status: 'miss', lockfile: 'package-lock.json', manager: 'npm', key: 'k', entry: 'e', seconds: 1, scripts_blocked: [] };
  });
  const run = {
    machine: { simulated: false }, runDir: path.join(ws, 'runs', 'r-232'), projectId: 'p', abort: new AbortController(),
    ctx: { worktree_dir: worktree.workDir }, worktree, emitEvent: () => {},
  };
  await methods.prepareDeps.call(run, 'worktree', worktree.workDir, 'worktree ready');
  assert.equal(seen.length, 1);
  return seen[0].allowScript;
}

test('#232 a remote run reads the approvals of origin/<base> when it exists, not the local branch', async (t) => {
  const repo = repoWithOrigin(t, { 'sharp@0.33.0': true });
  const allow = await allowScriptOf(t, { repo, base: 'main', dir: repo, workDir: repo });
  assert.equal(allow('sharp', '0.33.0'), true, 'approved on origin/main');
  assert.equal(allow('node-pty', '1.1.0'), false, 'approved only on the local main, which a remote run does not start from');
  assert.equal(allow('esbuild', '0.20.0'), false, 'approved only by the run\'s branch');
});

test('#232 a remote run whose origin/<base> approves nothing does not fall back to the local branch', async (t) => {
  const repo = repoWithOrigin(t, null);
  const allow = await allowScriptOf(t, { repo, base: 'main', dir: repo, workDir: repo });
  assert.equal(allow('node-pty', '1.1.0'), false);
});

test('#232 a local workflow (remote: false) reads the local <base>, even when origin/<base> exists', async (t) => {
  const repo = repoWithOrigin(t, { 'sharp@0.33.0': true });
  const allow = await allowScriptOf(t, { repo, base: 'main', dir: repo, workDir: repo, remote: false });
  assert.equal(allow('node-pty', '1.1.0'), true);
  assert.equal(allow('sharp', '0.33.0'), false);
});

test('#232 a project in a subfolder reads the base\'s <subfolder>/package.json, not the root one', async (t) => {
  const repo = tmp(t, 'checkout-232-sub-');
  git(repo, 'init', '-q');
  writePkg(repo, { 'sharp@0.33.0': true });
  writePkg(path.join(repo, 'app'), { 'node-pty@1.1.0': true });
  fs.writeFileSync(path.join(repo, 'app', 'package-lock.json'), '{}');
  commit(repo, 'base');
  git(repo, 'switch', '-q', '-c', 'run-branch');
  const allow = await allowScriptOf(t, { repo, base: 'main', dir: repo, workDir: path.join(repo, 'app') });
  assert.equal(allow('node-pty', '1.1.0'), true, 'approved by app/package.json on the base');
  assert.equal(allow('sharp', '0.33.0'), false, 'the root package.json is another project');
});
