// #197: the service pushes `projects:changed` ({ projectId, upstream: true }) when the background fetch of a
// fork's `upstream` moves its behind / ahead counts, whether the read came from projects:list (the Projects
// screen) or projects:runs (the project page); the next read carries the new counts. Throwaway repositories
// (a local bare `upstream`), no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeService } = require('./helpers');
const { commit, fixture, git } = require('../worktree-helpers');
const { clearUpstreamFacts, upstreamFetches } = require('../../service/upstream-facts');

// a fork project whose `upstream` (never fetched yet) has one commit its local main does not have
function forkProject(t, service) {
  const f = fixture(t, 'canonical');
  const upstream = path.join(f.tmp, 'upstream.git');
  git(f.tmp, 'clone', '-q', '--bare', f.origin, upstream);
  git(f.repo, 'remote', 'add', 'upstream', upstream);
  const original = path.join(f.tmp, 'original');
  git(f.tmp, 'clone', '-q', '-b', 'main', upstream, original);
  commit(original, 'b.txt', 'b\n', 'the original moves on');
  git(original, 'push', '-q', 'origin', 'main');
  const record = { name: 'Fork', folder: f.repo, repo: 'https://github.com/example/fork', fork: { url: 'https://github.com/owner/fork', upstream: 'https://github.com/example/fork' } };
  fs.writeFileSync(path.join(service.workspace().projects, 'fork.json'), JSON.stringify(record));
  return f;
}

function listen(service) {
  const seen = [];
  service.events.on('projects:changed', (e) => seen.push(e));
  return seen;
}

test('#197 projects:list: a background fetch that moves a fork\'s counts pushes projects:changed, then the list has them', async (t) => {
  clearUpstreamFacts();
  t.after(clearUpstreamFacts);
  const { api, service } = makeService(t);
  forkProject(t, service);
  const seen = listen(service);
  await api['projects:list']();
  await upstreamFetches();
  assert.deepEqual(seen, [{ projectId: 'fork', upstream: true }]);
  const fork = (await api['projects:list']()).find((p) => p.id === 'fork');
  assert.equal(fork.upstreamBehind, 1);
  assert.equal(fork.upstreamAhead, 0);
  await upstreamFetches();
  assert.equal(seen.length, 1, 'no second event: the counts did not move again');
});

test('#197 projects:runs: the project page\'s read pushes projects:changed too, and its record carries the counts', async (t) => {
  clearUpstreamFacts();
  t.after(clearUpstreamFacts);
  const { api, service } = makeService(t);
  forkProject(t, service);
  const seen = listen(service);
  await api['projects:runs']({ id: 'fork' });
  await upstreamFetches();
  assert.deepEqual(seen, [{ projectId: 'fork', upstream: true }]);
  const { project } = await api['projects:runs']({ id: 'fork' });
  assert.equal(project.upstreamBehind, 1);
});

test('#197 a project that is not a fork never pushes projects:changed', async (t) => {
  clearUpstreamFacts();
  t.after(clearUpstreamFacts);
  const { api, service } = makeService(t);
  const f = fixture(t, 'canonical');
  fs.writeFileSync(path.join(service.workspace().projects, 'plain.json'), JSON.stringify({ name: 'Plain', folder: f.repo }));
  const seen = listen(service);
  const plain = (await api['projects:list']()).find((p) => p.id === 'plain');
  await upstreamFetches();
  assert.deepEqual(seen, []);
  assert.equal(plain.upstreamBehind, undefined);
});
