// #197 Sync a fork with the original: the project facts of a fork, how far its <base> is behind (and ahead of)
// upstream/<base>. Acceptance tests written before the code, on throwaway repositories in os.tmpdir()
// (../worktree-helpers.js): `upstream` (bare, the original), `fork` (bare, the owner's fork, origin of the
// project's clone), `repo` (the project's clone: origin = fork, upstream = upstream), `seed` (someone pushing to
// the original).
//
// The interface these tests assume (new export of packages/engine/domains/project/projects.js):
// - readUpstreamStatus(folder, base) → Promise<{ upstreamBehind: number, upstreamAhead: number, lastSync }>:
//   fetches `upstream` <base> itself (the facts are read on refresh), then counts the commits of upstream/<base>
//   not in the local <base> (upstreamBehind) and of the local <base> not in upstream/<base> (upstreamAhead);
//   `lastSync` is when the fork last synced (null when unknown). A folder without an `upstream` remote (not a
//   fork) → null: no upstream facts.
// New exports are read inside each test: before the code exists each test fails on its own.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { commit, fixture, git, scratch } = require('../worktree-helpers');

const readUpstreamStatus = (...args) => {
  const fn = require('../../domains/project/projects').readUpstreamStatus;
  assert.equal(typeof fn, 'function', 'projects.readUpstreamStatus is exported');
  return fn(...args);
};

function forkFixture(t) {
  const tmp = scratch(t, 'canonical');
  const upstream = path.join(tmp, 'upstream.git');
  const fork = path.join(tmp, 'fork.git');
  const seed = path.join(tmp, 'seed');
  const repo = path.join(tmp, 'repo');
  git(tmp, 'init', '-q', '--bare', upstream);
  git(tmp, 'clone', '-q', upstream, seed);
  git(seed, 'checkout', '-q', '-b', 'main');
  commit(seed, 'a.txt', 'a\n', 'init');
  git(seed, 'push', '-q', '-u', 'origin', 'main');
  git(tmp, 'clone', '-q', '--bare', upstream, fork);
  git(tmp, 'clone', '-q', '-b', 'main', fork, repo);
  // added, never fetched: only a fetch of upstream sees what the original got since
  git(repo, 'remote', 'add', 'upstream', upstream);
  return { tmp, upstream, fork, seed, repo };
}

test('#197 a fork 3 commits behind the original with 2 of its own: behind 3, ahead 2 (upstream fetched on read)', async (t) => {
  const f = forkFixture(t);
  for (const n of [1, 2, 3]) commit(f.seed, `up${n}.txt`, `${n}\n`, `upstream commit ${n}`);
  git(f.seed, 'push', '-q', 'origin', 'main');
  commit(f.repo, 'own1.txt', '1\n', 'own commit 1');
  commit(f.repo, 'own2.txt', '2\n', 'own commit 2');
  const facts = await readUpstreamStatus(f.repo, 'main');
  assert.equal(facts?.upstreamBehind, 3);
  assert.equal(facts?.upstreamAhead, 2);
});

test('#197 a fork level with the original: behind 0, ahead 0', async (t) => {
  const f = forkFixture(t);
  const facts = await readUpstreamStatus(f.repo, 'main');
  assert.deepEqual([facts?.upstreamBehind, facts?.upstreamAhead], [0, 0]);
});

test('#197 a project that is not a fork (no upstream remote) has no upstream facts', async (t) => {
  const f = fixture(t, 'canonical');
  commit(f.other, 'b.txt', 'b\n', 'origin moved');
  git(f.other, 'push', '-q', 'origin', 'main');
  const facts = await readUpstreamStatus(f.repo, 'main');
  assert.equal(facts ?? null, null);
});
