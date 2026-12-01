// #210: a release on the Roadmap can be removed, whatever its run did (held, failed, shipped): the
// release entry (#555: its cut line and its block) leaves the roadmap, the stages after it no longer
// wait for it, its release run stays in the run history, and Undo (#281) puts it back. A release whose
// run is in progress is refused (stop its run first). saveStages cannot do it: it keeps a running or
// shipped release in place (keepLockedReleases), so the removal is a function of its own.
// Acceptance tests written before the code.
//
// Assumed (chosen here, next to setRelease / takeRelease / holdRelease, which take a release entry's id):
//   roadmaps.removeRelease(dir, projectId, releaseId, { alive? }) -> the roadmap written, without the
//   entry `releaseId`; throws (a message naming the run in progress) for a release with status
//   'running', and for an id that is no release of the roadmap. It never touches a run folder.
// Undo: the channel (roadmap:remove-release) records the edit as the other roadmap edits do
// (roadmap-undo.recordEdit / undoEdit, then restoreStages): exercised here through those modules.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const roadmaps = require('../../domains/roadmap/roadmap');
const undo = require('../../domains/roadmap/roadmap-undo');

const removeRelease = () => {
  const fn = roadmaps.removeRelease;
  assert.equal(typeof fn, 'function', 'roadmap.removeRelease is missing');
  return fn;
};

// <tmp>/backlog (the roadmap files) and <tmp>/runs (the run folders)
function workspace(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'roadmap-rm-release-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'backlog');
  fs.mkdirSync(dir, { recursive: true });
  return { root, dir };
}

const mkItem = (id, number, over = {}) => ({
  id, workflow: 'w.yaml', workflowName: 'w', inputs: {}, mock: false,
  number, url: `https://x/${number}`, title: `#${number}`, body: '', issues: [{ number, url: `https://x/${number}`, title: `#${number}` }],
  status: 'planned', runId: null, runs: [], error: null, ...over,
});
const rel = (id, name, over = {}) => ({ kind: 'release', id, name, items: [], ...over });
const isRelease = (s) => s?.kind === 'release';
const order = (stages) => stages.map((s) => (isRelease(s) ? `release:${s.name}` : s.id));
const merged = { r1: { status: 'success', merged: true } };
const runOf = (id) => merged[id] || null;

// stage 1 done, release 1.0.0 (`status`, its run rel-run-1), stage 2 planned; the roadmap running
function stored(t, status, over = {}) {
  const ws = workspace(t);
  roadmaps.writeRoadmap(ws.dir, 'proj', {
    state: 'running', simulated: false, error: null, pausedBy: null, updatedAt: null,
    stages: [
      { id: 's1', name: '', note: '', items: [mkItem('i1', 1, { status: 'done', runId: 'r1', runs: ['r1'] })] },
      rel('rel-1', '1.0.0', { status, runId: 'rel-run-1' }),
      { id: 's2', name: '', note: '', items: [mkItem('i2', 2)] },
    ],
    ...over,
  });
  return ws;
}

test('#210 removing a shipped, held or failed release drops its entry (cut line and block) from the roadmap', (t) => {
  const fn = removeRelease();
  for (const status of ['shipped', 'held', 'failed']) {
    const { dir } = stored(t, status);
    fn(dir, 'proj', 'rel-1', { alive: () => false });
    assert.deepEqual(order(roadmaps.readRoadmap(dir, 'proj').stages), ['s1', 's2'], status);
  }
});

test('#210 after removing a held release the stage after it starts: it no longer waits for the release', (t) => {
  const fn = removeRelease();
  const { dir } = stored(t, 'held');
  const before = roadmaps.advance(roadmaps.readRoadmap(dir, 'proj'), { runOf });
  assert.deepEqual([before.release?.id, before.start.length], ['rel-1', 0], 'before: the roadmap waits at the release');
  fn(dir, 'proj', 'rel-1', { alive: () => false });
  const after = roadmaps.advance(roadmaps.readRoadmap(dir, 'proj'), { runOf });
  assert.deepEqual([after.release ?? null, after.start.map((x) => x.id)], [null, ['i2']]);
});

test('#210 Undo of the removal puts the release back in its place, with its status and run', (t) => {
  const fn = removeRelease();
  const { dir } = stored(t, 'shipped');
  const beforeStages = roadmaps.readRoadmap(dir, 'proj').stages;
  fn(dir, 'proj', 'rel-1', { alive: () => false });
  const afterStages = roadmaps.readRoadmap(dir, 'proj').stages;
  const edit = undo.recordEdit(beforeStages, afterStages, 'Removed Release 1.0.0 from the roadmap');
  roadmaps.restoreStages(dir, 'proj', (stages) => {
    const out = undo.undoEdit(stages, edit);
    if (!out.ok) throw new Error(out.reason);
    return out.stages;
  }, { alive: () => false });
  const back = roadmaps.readRoadmap(dir, 'proj').stages;
  const entry = back.find((s) => s.id === 'rel-1');
  assert.deepEqual([order(back), entry?.status, entry?.runId], [['s1', 'release:1.0.0', 's2'], 'shipped', 'rel-run-1']);
});

test('#210 a release whose run is in progress is refused (stop it first): the roadmap keeps it', (t) => {
  const fn = removeRelease();
  const { dir } = stored(t, 'running');
  assert.throws(() => fn(dir, 'proj', 'rel-1', { alive: (id) => id === 'rel-run-1' }), /running|in progress|stop/i);
  assert.deepEqual(order(roadmaps.readRoadmap(dir, 'proj').stages), ['s1', 'release:1.0.0', 's2']);
});

test('#210 removing a release keeps its release run in the history: its run folder stays', (t) => {
  const fn = removeRelease();
  const { root, dir } = stored(t, 'shipped');
  const runDir = path.join(root, 'runs', 'rel-run-1');
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'state.json'), JSON.stringify({ runId: 'rel-run-1', status: 'success', workflow: 'release.yaml' }));
  fn(dir, 'proj', 'rel-1', { alive: () => false });
  assert.deepEqual([order(roadmaps.readRoadmap(dir, 'proj').stages), fs.existsSync(path.join(runDir, 'state.json'))], [['s1', 's2'], true]);
});

test('#210 removing an id that is no release of the roadmap is refused and changes nothing', (t) => {
  const fn = removeRelease();
  const { dir } = stored(t, 'held');
  assert.throws(() => fn(dir, 'proj', 's2', { alive: () => false }));
  assert.throws(() => fn(dir, 'proj', 'rel-gone', { alive: () => false }));
  assert.deepEqual(order(roadmaps.readRoadmap(dir, 'proj').stages), ['s1', 'release:1.0.0', 's2']);
});
