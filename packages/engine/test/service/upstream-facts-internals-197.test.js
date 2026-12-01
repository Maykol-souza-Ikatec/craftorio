// #197 internals of service/upstream-facts.js: a fork's record gets its behind / ahead counts, a project that is
// not a fork is returned as it is, and a fork whose folder has no `upstream` yet is asked again on the next list
// (no facts are never kept). Throwaway repositories, no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { commit, fixture, git } = require('../worktree-helpers');
const { clearUpstreamFacts, withUpstreamFacts } = require('../../service/upstream-facts');

test('#197 a project that is not a fork is returned as it is', async () => {
  const p = { id: 'a', folder: '/nowhere', isGit: true };
  assert.equal(await withUpstreamFacts(p), p);
});

test('#197 a fork gets its counts; without upstream it is asked again once upstream exists', async (t) => {
  clearUpstreamFacts();
  const f = fixture(t, 'canonical');
  const project = { id: 'fork', folder: f.repo, isGit: true, fork: { url: 'x', upstream: 'y' } };
  const first = await withUpstreamFacts(project);
  assert.equal(first.upstreamBehind, undefined, 'no upstream remote: no facts');
  const upstream = path.join(f.tmp, 'upstream.git');
  git(f.tmp, 'clone', '-q', '--bare', f.origin, upstream);
  git(f.repo, 'remote', 'add', 'upstream', upstream);
  const clone = path.join(f.tmp, 'original');
  git(f.tmp, 'clone', '-q', '-b', 'main', upstream, clone);
  commit(clone, 'b.txt', 'b\n');
  git(clone, 'push', '-q', 'origin', 'main');
  commit(f.repo, 'own.txt', 'own\n');
  const second = await withUpstreamFacts(project);
  assert.equal(second.upstreamBehind, 1);
  assert.equal(second.upstreamAhead, 1);
  clearUpstreamFacts();
});
