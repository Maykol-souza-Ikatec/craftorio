// #270 nothing to release (owner, 2026-12-04): buildOverview's next.nothing is set only with a shipped release, no
// commit since its tag (ahead 0), no issue and no release run; readCommitsSinceTag counts the commits on the base
// since refs/tags/<tag> and is null when git cannot tell. packages/engine/domains/releases/release-overview.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildOverview, readCommitsSinceTag } = require('../../domains/releases/release-overview');

const SHIPPED = [{ version: 'v1.7.0', tag: 'v1.7.0', date: '2026-12-04T16:47:00.000Z', issues: [], runs: 1, cost: 1, status: 'shipped' }];
const list = (o = {}) => ({ projectId: 'p1', candidates: [], run: null, line: null, releases: SHIPPED, next: { issues: [], commits: 0, runs: [], notes: '' }, ...o });

test('#270 next.nothing: a shipped release, no commit since its tag, no issue, no release run', () => {
  assert.deepEqual(buildOverview({ list: list(), ahead: 0 }).next.nothing, { version: '1.7.0', tag: 'v1.7.0', date: '2026-12-04T16:47:00.000Z' });
  assert.equal(buildOverview({ list: list(), ahead: 2 }).next.nothing, undefined, 'commits since the tag');
  assert.equal(buildOverview({ list: list(), ahead: null }).next.nothing, undefined, 'git could not tell');
  assert.equal(buildOverview({ list: list({ next: { issues: [{ number: 15, title: 'x' }], commits: 0, runs: [], notes: '' } }), ahead: 0 }).next.nothing, undefined, 'an issue');
  assert.equal(buildOverview({ list: list({ run: { runId: 'r', waiting: false } }), ahead: 0 }).next.nothing, undefined, 'a release run');
  assert.equal(buildOverview({ list: list({ releases: [] }), ahead: 0 }).next.nothing, undefined, 'nothing shipped yet');
});

test('#270 readCommitsSinceTag asks git for refs/tags/<tag>..<base> and is null without a folder, a tag or a git answer', async () => {
  const calls = [];
  const git = async (args, cwd) => { calls.push([args, cwd]); return '4\n'; };
  assert.equal(await readCommitsSinceTag('/repo', 'v1.7.0', 'main', git), 4);
  assert.deepEqual(calls, [[['rev-list', '--count', 'refs/tags/v1.7.0..main'], '/repo']]);
  assert.equal(await readCommitsSinceTag('', 'v1.7.0', 'main', git), null);
  assert.equal(await readCommitsSinceTag('/repo', '', 'main', git), null);
  assert.equal(await readCommitsSinceTag('/repo', 'v9', 'main', async () => { throw new Error('unknown revision'); }), null);
});
