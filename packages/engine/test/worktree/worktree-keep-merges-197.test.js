// #197 internals: syncWithBase's keepMerges (a suite step's `keep_merges: true`, workflows/sync-fork.yaml) merges
// a moved base into the branch instead of rebasing it, so a branch that carries a merge keeps it; a conflict
// aborts the merge and leaves the branch as it was. Throwaway repositories (test/worktree-helpers.js), no network.
// withUpstreamFacts' onChange: test/service/upstream-facts-internals-197.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { prepareWorktree, syncWithBase } = require('../../engine/worktree');
const { commit, fixture, git } = require('../worktree-helpers');

async function setup(t) {
  const f = fixture(t);
  const dir = path.join(f.worktrees, 'run1');
  await prepareWorktree({ repo: f.repo, base: 'main', dir, remote: false });
  git(dir, 'switch', '-q', '-c', 'run1');
  return { ...f, dir };
}
const midMerge = (dir) => fs.existsSync(path.resolve(dir, git(dir, 'rev-parse', '--git-path', 'MERGE_HEAD')));

test('#197 syncWithBase keepMerges merges a moved base into the branch and keeps the branch commits', async (t) => {
  const f = await setup(t);
  const own = commit(f.dir, 'feature.txt', 'feature\n', 'the run\'s change');
  const fix = commit(f.repo, 'fix.txt', 'fixed\n', 'a change on main');
  const r = await syncWithBase({ repo: f.repo, dir: f.dir, base: 'main', keepMerges: true });
  assert.equal(r.moved, true);
  assert.equal(r.merged, true);
  assert.equal(r.count, 1);
  assert.equal(r.base_commit, fix);
  assert.equal(r.to, git(f.dir, 'rev-parse', 'HEAD'));
  assert.deepEqual(git(f.dir, 'rev-list', '--parents', '-n', '1', 'HEAD').split(' ').slice(1), [own, fix], 'a merge commit of the branch and the base');
  assert.equal(git(f.repo, 'rev-parse', 'refs/heads/main'), fix, 'the base is not modified');
});

test('#197 syncWithBase keepMerges: a conflict is reported with its files and the merge is aborted', async (t) => {
  const f = await setup(t);
  const head = commit(f.dir, 'a.txt', 'branch\n', 'the run\'s change to a.txt');
  commit(f.repo, 'a.txt', 'base\n', 'a conflicting change on main');
  const r = await syncWithBase({ repo: f.repo, dir: f.dir, base: 'main', keepMerges: true });
  assert.equal(r.moved, false);
  assert.equal(r.conflict, true);
  assert.deepEqual(r.files, ['a.txt']);
  assert.equal(r.blocked, null);
  assert.equal(r.merged, undefined);
  assert.equal(git(f.dir, 'rev-parse', 'HEAD'), head);
  assert.equal(midMerge(f.dir), false, 'no merge left in progress');
});
