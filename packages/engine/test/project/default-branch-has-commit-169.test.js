// #169 (developer's own test): default-branch-update.js hasCommit (a merge the local default branch already
// contains needs no fetch) and updateDefaultBranch on a folder that is not a repository.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { hasCommit, updateDefaultBranch } = require('../../domains/project/default-branch-update');

function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'has169-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', ...args], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  git('init', '-q');
  fs.writeFileSync(path.join(dir, 'a.txt'), '1\n');
  git('add', '-A');
  git('commit', '-q', '--no-verify', '-m', 'one');
  return { dir, git };
}

test('#169 hasCommit: a commit of the local default branch is contained, an unknown or later one is not', async (t) => {
  const { dir, git } = repo(t);
  const first = git('rev-parse', 'HEAD');
  assert.equal(await hasCommit(dir, first), true);
  assert.equal(await hasCommit(dir, 'f'.repeat(40)), false);
  assert.equal(await hasCommit(dir, null), false);
  git('switch', '-q', '-c', 'other');
  fs.writeFileSync(path.join(dir, 'b.txt'), '2\n');
  git('add', '-A');
  git('commit', '-q', '--no-verify', '-m', 'two');
  assert.equal(await hasCommit(dir, git('rev-parse', 'HEAD')), false, 'a commit only on another branch');
});

test('#169 a folder that is not a repository: not-git, and hasCommit is false', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'has169n-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal((await updateDefaultBranch(dir)).reason, 'not-git');
  assert.equal(await hasCommit(dir, 'a'.repeat(40)), false);
});
