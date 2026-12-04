// #270 the Releases screen sees a main that moved on origin (owner, 2026-12-04): releases:overview fetches origin
// (at most every 5 minutes per project) before it reads the local status, so next.behind counts the commits
// origin has that the local main has not, and "Ready to ship?" lists them.
// packages/engine/service/areas/releases.js releasesOverview; a real clone with a bare origin (test/worktree-helpers.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { commit, fixture, git } = require('../worktree-helpers');
const { makeService, roadmapIssue } = require('./helpers');

test('#270 releases:overview fetches origin and counts the commits the local main is behind', async (t) => {
  const f = fixture(t, 'canonical');
  if (!f) return t.skip('no canonical path spelling on this machine');
  const { service, api } = makeService(t);
  const ws = service.workspace();
  const p = await api['projects:create']({ name: 'behind', folder: f.repo });
  fs.mkdirSync(ws.backlog, { recursive: true });
  fs.writeFileSync(path.join(ws.backlog, `${p.id}.json`), JSON.stringify({ projectId: p.id, platform: 'github', repo: 'https://github.com/o/r', issues: [roadmapIssue(1)] }));
  // someone else pushes two commits to origin's main
  commit(f.other, 'x.txt', 'x\n', 'pushed elsewhere 1');
  commit(f.other, 'y.txt', 'y\n', 'pushed elsewhere 2');
  git(f.other, 'push', '-q', 'origin', 'main');

  const o = await api['releases:overview']({ projectId: p.id });
  assert.equal(o.next.behind, 2, 'the two commits origin has');
  assert.deepEqual(o.next.readiness.find((r) => r.id === 'base_behind')?.params, { count: 2 });
});
