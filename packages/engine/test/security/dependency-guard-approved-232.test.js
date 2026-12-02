// #232 (acceptance tests, written before the code): the install scripts the project itself approves.
// Interface assumed (packages/engine/domains/security/dependency-guard.js):
//   projectApprovedScripts({ repo, base }) → string[]
//     the `name@version` keys of the root package.json's npm `allowScripts` whose value is `true`,
//     read from the BASE branch `base` of the git repository `repo` (never the working tree nor the
//     run's branch), sorted; [] when the base has no package.json, no allowScripts, or the base ref
//     does not exist. A run cannot approve itself: an entry its own branch adds or changes (a new
//     package, a version bump) does not count until the base has it.
// The module is loaded inside each test (the export does not exist before the change).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const load = () => require('../../domains/security/dependency-guard');

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

const writePkg = (dir, allowScripts) => fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'p', ...(allowScripts ? { allowScripts } : {}) }, null, 2));

// main approves node-pty@1.1.0 (and lists esbuild as not allowed); the run's branch then approves
// sharp, bumps node-pty, and the working tree approves one more
function repoWithRunBranch(t) {
  const repo = tmp(t, 'guard-232-repo-');
  git(repo, 'init', '-q');
  writePkg(repo, { 'node-pty@1.1.0': true, 'esbuild@0.20.0': false });
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'base');
  git(repo, 'switch', '-q', '-c', 'run-branch');
  writePkg(repo, { 'node-pty@1.2.0': true, 'esbuild@0.20.0': false, 'sharp@0.33.0': true });
  git(repo, 'commit', '-q', '-am', 'the run approves its own scripts');
  writePkg(repo, { 'node-pty@1.2.0': true, 'sharp@0.33.0': true, 'canvas@2.11.0': true });
  return repo;
}

test('#232 the base branch\'s allowScripts approvals are read, only the entries set to true', (t) => {
  const repo = repoWithRunBranch(t);
  assert.deepEqual(load().projectApprovedScripts({ repo, base: 'main' }), ['node-pty@1.1.0']);
});

test('#232 a run cannot approve itself: entries its branch or working tree adds, and a version bump, do not count', (t) => {
  const repo = repoWithRunBranch(t);
  const approved = load().projectApprovedScripts({ repo, base: 'main' });
  for (const key of ['sharp@0.33.0', 'node-pty@1.2.0', 'canvas@2.11.0']) {
    assert.equal(approved.includes(key), false, `${key} is approved only by the run's own change: ${JSON.stringify(approved)}`);
  }
});

test('#232 the run\'s branch counts once it is the base (the approvals follow the base ref given)', (t) => {
  const repo = repoWithRunBranch(t);
  assert.deepEqual(load().projectApprovedScripts({ repo, base: 'run-branch' }), ['node-pty@1.2.0', 'sharp@0.33.0']);
});

test('#232 no approvals: no allowScripts, no package.json or an unknown base give an empty list', (t) => {
  const { projectApprovedScripts } = load();
  const noAllow = tmp(t, 'guard-232-noallow-');
  git(noAllow, 'init', '-q');
  writePkg(noAllow, null);
  git(noAllow, 'add', '-A');
  git(noAllow, 'commit', '-q', '-m', 'base');
  assert.deepEqual(projectApprovedScripts({ repo: noAllow, base: 'main' }), []);
  assert.deepEqual(projectApprovedScripts({ repo: noAllow, base: 'no-such-branch' }), []);

  const noPkg = tmp(t, 'guard-232-nopkg-');
  git(noPkg, 'init', '-q');
  fs.writeFileSync(path.join(noPkg, 'README.md'), 'x\n');
  git(noPkg, 'add', '-A');
  git(noPkg, 'commit', '-q', '-m', 'base');
  assert.deepEqual(projectApprovedScripts({ repo: noPkg, base: 'main' }), []);
});
