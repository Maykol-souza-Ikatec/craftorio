// #197 internals of service/upstream-facts.js: a fork's record gets its behind / ahead counts (counted locally on
// each read, `upstream` fetched in the background), a project that is not a fork is returned as it is, a fork
// whose folder has no `upstream` yet is fetched again on the next list, a live run of the project sets
// runInProgress, and the project's runs give syncEstimate. Throwaway repositories, no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { commit, fixture, git } = require('../worktree-helpers');
const { clearUpstreamFacts, upstreamFetches, withUpstreamFacts } = require('../../service/upstream-facts');

test('#197 a project that is not a fork is returned as it is', async () => {
  const p = { id: 'a', folder: '/nowhere', isGit: true };
  assert.equal(await withUpstreamFacts(p), p);
});

test('#197 a fork gets its counts once the background fetch ran; recounted locally on each read', async (t) => {
  clearUpstreamFacts();
  const f = fixture(t, 'canonical');
  const project = { id: 'fork', folder: f.repo, isGit: true, fork: { url: 'x', upstream: 'y' } };
  const first = await withUpstreamFacts(project);
  await upstreamFetches();
  assert.equal(first.upstreamBehind, undefined, 'no upstream remote: no facts');
  const upstream = path.join(f.tmp, 'upstream.git');
  git(f.tmp, 'clone', '-q', '--bare', f.origin, upstream);
  git(f.repo, 'remote', 'add', 'upstream', upstream);
  const clone = path.join(f.tmp, 'original');
  git(f.tmp, 'clone', '-q', '-b', 'main', upstream, clone);
  commit(clone, 'b.txt', 'b\n');
  git(clone, 'push', '-q', 'origin', 'main');
  commit(f.repo, 'own.txt', 'own\n');
  await withUpstreamFacts(project);
  await upstreamFetches();
  const second = await withUpstreamFacts(project, { activeRuns: [{ projectId: 'other' }], runs: [] });
  assert.equal(second.upstreamBehind, 1);
  assert.equal(second.upstreamAhead, 1);
  assert.equal(second.upstreamBase, 'main');
  assert.equal(second.runInProgress, false);
  assert.deepEqual(second.syncEstimate, { costUsd: null, minutes: null, basis: 0 });
  // the original merged into the local main: the next read shows it at once (no wait for a fetch)
  git(f.repo, 'merge', '-q', '--no-edit', 'upstream/main');
  const third = await withUpstreamFacts(project, { activeRuns: [{ projectId: 'fork' }] });
  assert.equal(third.upstreamBehind, 0);
  assert.equal(third.runInProgress, true);
  assert.equal(third.syncEstimate, undefined, 'no runs passed: no estimate');
  await upstreamFetches();
  clearUpstreamFacts();
});
