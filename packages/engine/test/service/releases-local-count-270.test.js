// #270 the Releases screen's "commits not pushed" (owner, 2026-12-04): releases:overview reads the local base's
// commits that origin has not again from git (refreshLocal, no fetch) before it answers, so work merged by hand
// after the last push or release is counted; a stale cache that said 0 no longer wins.
// packages/engine/service/areas/releases.js releasesOverview; a real clone with a bare origin (test/worktree-helpers.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { commit, fixture } = require('../worktree-helpers');
const { makeService, roadmapIssue } = require('./helpers');

test('#270 releases:overview counts the commits merged by hand since the last push, not a stale cache of 0', async (t) => {
  const f = fixture(t, 'canonical');
  if (!f) return t.skip('no canonical path spelling on this machine');
  const { service, api } = makeService(t);
  const ws = service.workspace();
  const p = await api['projects:create']({ name: 'local-count', folder: f.repo });
  fs.mkdirSync(ws.backlog, { recursive: true });
  fs.writeFileSync(path.join(ws.backlog, `${p.id}.json`), JSON.stringify({ projectId: p.id, platform: 'github', repo: 'https://github.com/o/r', issues: [roadmapIssue(1)] }));
  // the cache as the last push left it: nothing to push
  fs.writeFileSync(path.join(ws.backlog, `${p.id}.local.json`), JSON.stringify({ repo: f.repo, base: 'main', ahead: 0, behind: 0, commits: [], issues: [], checkedAt: '2026-12-04T16:47:00.000Z' }));
  commit(f.repo, 'b.txt', 'b\n', 'merged by hand 1');
  commit(f.repo, 'c.txt', 'c\n', 'merged by hand 2');

  const o = await api['releases:overview']({ projectId: p.id });
  assert.equal(o.next.commits, 2, 'the two commits origin has not');
  const item = o.next.readiness.find((r) => r.id === 'commits_unpushed');
  assert.deepEqual(item && item.params, { count: 2 });
});
