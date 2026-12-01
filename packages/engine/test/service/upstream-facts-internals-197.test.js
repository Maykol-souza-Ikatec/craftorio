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

// a fork whose `upstream` remote (never fetched) has one commit its local main does not have
function behindByOne(t) {
  const f = fixture(t, 'canonical');
  const upstream = path.join(f.tmp, 'upstream.git');
  git(f.tmp, 'clone', '-q', '--bare', f.origin, upstream);
  git(f.repo, 'remote', 'add', 'upstream', upstream);
  const clone = path.join(f.tmp, 'original');
  git(f.tmp, 'clone', '-q', '-b', 'main', upstream, clone);
  commit(clone, 'b.txt', 'b\n');
  git(clone, 'push', '-q', 'origin', 'main');
  return { id: 'fork', folder: f.repo, isGit: true, fork: { url: 'x', upstream: 'y' } };
}

test('#197 withUpstreamFacts calls onChange once when the background fetch moves the counts', async (t) => {
  clearUpstreamFacts();
  t.after(clearUpstreamFacts);
  const project = behindByOne(t);
  const changed = [];
  const first = await withUpstreamFacts(project, { onChange: (id) => changed.push(id) });
  await upstreamFetches();
  assert.equal(first.upstreamBehind, undefined, 'nothing fetched yet: no counts');
  assert.deepEqual(changed, ['fork'], 'the fetch brought counts the read did not have');
  const second = await withUpstreamFacts(project, { onChange: (id) => changed.push(id) });
  await upstreamFetches();
  assert.equal(second.upstreamBehind, 1);
  assert.deepEqual(changed, ['fork'], 'a fetch within the interval is not repeated, no second call');
});

test('#197 a background fetch that brings the counts the read already had does not call onChange', async (t) => {
  clearUpstreamFacts();
  t.after(clearUpstreamFacts);
  const project = behindByOne(t);
  await withUpstreamFacts(project);
  await upstreamFetches();
  clearUpstreamFacts(); // the interval is over: the next read fetches again
  const changed = [];
  const read = await withUpstreamFacts(project, { onChange: (id) => changed.push(id) });
  await upstreamFetches();
  assert.equal(read.upstreamBehind, 1);
  assert.deepEqual(changed, [], 'the same counts: the open screen is not told to list again');
});
