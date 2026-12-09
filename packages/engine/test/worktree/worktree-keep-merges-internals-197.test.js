// #197 internals of worktree.mergeLocally keepMerges (the `merge: local` transition's keep_merges: true of
// workflows/sync-fork.yaml): a base that moved is merged into the run's branch (a merge commit) instead of a rebase,
// so a branch that carries a merge keeps it. Throwaway repositories, no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { prepareWorktree, mergeLocally } = require('../../engine/worktree');
const { commit, fixture, git } = require('../worktree-helpers');

test('#197 keepMerges: a moved base is merged into the branch, its merge commit kept, then fast-forwarded', async (t) => {
  const f = fixture(t);
  const a = path.join(f.worktrees, 'run-other');
  const b = path.join(f.worktrees, 'run-sync');
  await prepareWorktree({ repo: f.repo, base: 'main', dir: a, remote: false });
  await prepareWorktree({ repo: f.repo, base: 'main', dir: b, remote: false });
  // the sync's branch carries a merge (the original's side branch merged in)
  git(b, 'switch', '-q', '-c', 'sync/fork');
  git(b, 'switch', '-q', '-c', 'original');
  commit(b, 'up.txt', 'up\n', 'original commit');
  git(b, 'switch', '-q', 'sync/fork');
  commit(b, 'own.txt', 'own\n', 'own commit');
  git(b, '-c', 'user.name=T', '-c', 'user.email=t@example.com', 'merge', '-q', '--no-ff', '--no-edit', 'original');
  const syncMerge = git(b, 'rev-parse', 'HEAD');
  // another local run lands on main meanwhile
  git(a, 'switch', '-q', '-c', 'feat/other');
  commit(a, 'other.txt', 'other\n');
  await mergeLocally({ repo: f.repo, dir: a, base: 'main' });
  const r = await mergeLocally({ repo: f.repo, dir: b, base: 'main', keepMerges: true });
  assert.equal(r.merged, true);
  assert.equal(r.rebased, false);
  assert.equal(git(f.repo, 'rev-parse', 'main'), git(b, 'rev-parse', 'HEAD'));
  git(f.repo, 'merge-base', '--is-ancestor', syncMerge, 'main');
});

test('#197 without keepMerges the result has no merged field (the rebase path as before)', async (t) => {
  const f = fixture(t);
  const dir = path.join(f.worktrees, 'run1');
  await prepareWorktree({ repo: f.repo, base: 'main', dir, remote: false });
  git(dir, 'switch', '-q', '-c', 'feat/x');
  commit(dir, 'x.txt', 'x\n');
  const r = await mergeLocally({ repo: f.repo, dir, base: 'main' });
  assert.equal('merged' in r, false);
});
