// #252: one rule says a rebase is in progress, worktree.rebaseDir / rebaseDirIn (packages/engine/engine/worktree.js):
// the rebase folder of the work tree's own git dir (a linked worktree's, not the main checkout's).
// run/rebase-guard.js rebaseState reads the rebase through it, in throwaway repositories (test/worktree-helpers.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const worktree = require('../../engine/worktree');
const { abortRebase, rebaseState } = require('../../engine/run/rebase-guard');
const { commit, fixture, git } = require('../worktree-helpers');

// a linked worktree whose branch stopped mid-rebase on a conflict with main
async function midRebase(t) {
  const f = fixture(t);
  const dir = path.join(f.worktrees, 'run1');
  await worktree.prepareWorktree({ repo: f.repo, base: 'main', dir, remote: false });
  git(dir, 'switch', '-q', '-c', 'run1');
  const branchHead = commit(dir, 'a.txt', 'branch\n', 'the run\'s change to a.txt');
  commit(f.repo, 'a.txt', 'base\n', 'a conflicting change on main');
  assert.throws(() => git(dir, '-c', 'core.editor=true', 'rebase', 'main'));
  return { ...f, dir, branchHead };
}

test('#252 worktree.rebaseDir names the rebase folder of a linked worktree\'s own git dir, not the main checkout\'s', async (t) => {
  const f = await midRebase(t);
  const gitDir = git(f.dir, 'rev-parse', '--absolute-git-dir');
  const found = await worktree.rebaseDir(f.dir);
  assert.ok(found, 'a rebase is in progress');
  assert.equal(path.dirname(found), gitDir);
  assert.ok(fs.existsSync(found));
  assert.equal(worktree.rebaseDirIn(gitDir), found);
  assert.equal(await worktree.rebaseDir(f.repo), null, 'the main checkout has no rebase in progress');
});

test('#252 rebase-guard rebaseState reads the rebase worktree.rebaseDir finds; none once it is aborted', async (t) => {
  const f = await midRebase(t);
  const state = await rebaseState(f.dir);
  assert.equal(state?.gitDir, path.dirname(String(await worktree.rebaseDir(f.dir))));
  assert.equal(state?.origHead, f.branchHead);
  assert.equal(state?.replaying, f.branchHead);
  assert.deepEqual(await abortRebase(f.dir), { head: f.branchHead });
  assert.equal(await worktree.rebaseDir(f.dir), null);
  assert.equal(await rebaseState(f.dir), null);
  assert.equal(worktree.rebaseDirIn(null), null);
});
