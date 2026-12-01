// #210 (developer's own tests): a release removed from the roadmap (`removedReleases`, its version) is no
// longer placed by its items' runs (RoadmapModel.roadmapReleases); an entry naming it again (Undo) draws it.
// withoutRelease records the mark, follows the run when `alive` is given, and refuses with RemoveRefused.
const test = require('node:test');
const assert = require('node:assert/strict');
const RoadmapModel = require('@craftorio/shared/roadmap-model');
const { RemoveRefused, withoutRelease } = require('../../domains/roadmap/roadmap-release-remove');

const item = { id: 'i1', status: 'done', runId: 'run-1', runs: ['run-1'], issues: [{ number: 1 }] };
const release = { id: 'rel-1', kind: 'release', name: '1.0.0', status: 'failed', runId: 'rel-run' };
const roadmap = (extra = {}) => ({ state: 'paused', stages: [{ id: 's1', name: 'One', items: [item] }, release, { id: 's2', name: 'Two', items: [{ ...item, id: 'i2', status: 'planned', runId: null, runs: [] }] }], ...extra });
const data = { releases: { releases: [{ version: '1.0.0', status: 'failed', runId: 'rel-run', runs: ['run-1'] }] } };
// roadmapReleases is internal: its list is releaseView's `list` (All, no choice)
const releasesOf = (r, d) => RoadmapModel.releaseView(r, d, '', true).list;

test('#210 withoutRelease drops the entry and marks its version removed', () => {
  const out = withoutRelease(roadmap(), 'rel-1', { alive: () => false });
  assert.deepEqual(out.removedReleases, ['1.0.0']);
  assert.equal(out.stages.some((s) => s.id === 'rel-1'), false);
});

test('#210 a removed release is no longer placed by its items\' runs', () => {
  const before = releasesOf(roadmap({ stages: roadmap().stages.filter((s) => s.id !== 'rel-1') }), data);
  assert.equal(before.length, 1, 'without the mark it is placed by its runs (#291)');
  const after = releasesOf(withoutRelease(roadmap(), 'rel-1', { alive: () => false }), data);
  assert.deepEqual(after, []);
});

test('#210 an entry naming a removed release again (Undo) draws it', () => {
  const list = releasesOf(roadmap({ removedReleases: ['1.0.0'] }), data);
  assert.equal(list.length, 1);
  assert.equal(list[0].cut, true);
});

test('#210 the Next release filter does not count again the runs of a shipped release removed from the roadmap', () => {
  // item i1's run-1 shipped in 1.0.0; the owner removed 1.0.0's block: run-1 is still released
  // 1.1.0 (failed, its own run) keeps a release in the list, so the Next release filter applies
  const shipped = { releases: { releases: [{ version: '1.0.0', status: 'shipped', runId: 'rel-run', runs: ['run-1'] }, { version: '1.1.0', status: 'failed', runId: 'rel-run-2', runs: ['run-9'] }] } };
  const r = withoutRelease(roadmap({ stages: roadmap().stages.map((s) => (s.id === 'rel-1' ? { ...s, status: 'shipped' } : s)) }), 'rel-1', { alive: () => false });
  const view = RoadmapModel.releaseView(r, shipped, 'next', true);
  assert.equal(view.choice, 'next');
  assert.deepEqual([view.runs?.has('run-9'), view.runs?.has('run-1')], [true, false], 'run-1 is not in the next release');
});

test('#210 with `alive` the run decides: a dead run left `running` can be removed', () => {
  const stuck = roadmap({ stages: roadmap().stages.map((s) => (s.id === 'rel-1' ? { ...s, status: 'running' } : s)) });
  assert.doesNotThrow(() => withoutRelease(stuck, 'rel-1', { alive: () => false }));
  assert.throws(() => withoutRelease(stuck, 'rel-1', { alive: () => true }), RemoveRefused);
  assert.throws(() => withoutRelease(stuck, 'rel-1'), RemoveRefused);
  assert.throws(() => withoutRelease(stuck, 'nope'), RemoveRefused);
});
