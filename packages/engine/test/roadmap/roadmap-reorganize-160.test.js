// #160: the Product Owner reorganizes the planned part of the roadmap. Acceptance tests, written before
// the code, through packages/engine/domains/roadmap/roadmap.js's public API.
// Contract the developer provides (chosen here):
// - `reorganize(dir, projectId, arrangement, { issues, alive })`: `arrangement` is the new arrangement of
//   the planned items, `{ stages: [{ id?, name?, items: [{ id?, workflow, issues, reason? }] }] }` (the
//   shape `propose` takes): an existing stage id keeps that stage, a stage without one is new, an item
//   with an existing id keeps it (a move), an item naming several issues is one item (one run, a merge);
//   a planned item the arrangement leaves out goes, and a stage left without items goes.
// - every running, waiting, done, failed or parked item stays where it is, with its stage at its place;
//   a running roadmap keeps running (unlike `propose(..., { replace: true })`, it is not refused while a
//   run is in progress); it is refused (throws, changing nothing) when nothing is planned;
// - one write; Undo is roadmap-undo.js's recordEdit/undoEdit with restoreStages, as the channels do.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const roadmaps = require('../../domains/roadmap/roadmap');
const undo = require('../../domains/roadmap/roadmap-undo');
const { itemIssues } = require('../../domains/backlog/backlog');

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roadmap-160-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const mkItem = (id, number, over = {}) => ({
  id, workflow: 'w.yaml', workflowName: 'w', inputs: {}, mock: false,
  number, url: `https://x/${number}`, title: `#${number}`, body: '', knownPullRequests: [],
  status: 'planned', runId: null, runs: [], error: null, ...over,
});
const mkRoadmap = (stages, over = {}) => ({ state: 'planned', simulated: false, error: null, pausedBy: null, scope: null, updatedAt: null, stages, ...over });
const SYNCED = [1, 2, 3, 4, 5, 6].map((number) => ({ number, title: `Issue ${number}`, url: `https://x/${number}`, body: '', state: 'open', labels: [], pullRequests: [] }));
const numbers = (item) => itemIssues(item).map((i) => i.number).sort((a, b) => a - b);
const layout = (r) => r.stages.map((s) => [s.id, s.items.map((x) => x.id)]);

function reorganizeOf() {
  const { reorganize } = require('../../domains/roadmap/roadmap');
  assert.equal(typeof reorganize, 'function', 'roadmap.js exports reorganize');
  return reorganize;
}

// three planned items in three stages
function threeStages(t) {
  const dir = tmp(t);
  roadmaps.writeRoadmap(dir, 'proj', mkRoadmap([
    { id: 's1', name: 'One', note: '', items: [mkItem('i1', 1)] },
    { id: 's2', name: 'Two', note: '', items: [mkItem('i2', 2)] },
    { id: 's3', name: 'Three', note: '', items: [mkItem('i3', 3)] },
  ]));
  return dir;
}
const MERGE_ALL = { stages: [{ id: 's1', name: 'One', items: [{ workflow: 'w.yaml', issues: [1, 2, 3], reason: 'One area: one run.' }] }] };

test('#160 three planned items in three stages merged into one item: one stage holding one item with the three issues', (t) => {
  const reorganize = reorganizeOf();
  const dir = threeStages(t);
  reorganize(dir, 'proj', MERGE_ALL, { issues: SYNCED });
  const after = roadmaps.readRoadmap(dir, 'proj');
  assert.equal(after.stages.length, 1);
  assert.equal(after.stages[0].items.length, 1);
  assert.deepEqual(numbers(after.stages[0].items[0]), [1, 2, 3]);
});

test('#160 Undo of the merge brings back the three stages with their items', (t) => {
  const reorganize = reorganizeOf();
  const dir = threeStages(t);
  const before = roadmaps.readRoadmap(dir, 'proj');
  reorganize(dir, 'proj', MERGE_ALL, { issues: SYNCED });
  const after = roadmaps.readRoadmap(dir, 'proj');
  const edit = undo.recordEdit(before.stages, after.stages, 'Reorganized the roadmap');
  roadmaps.restoreStages(dir, 'proj', (stages) => {
    const out = undo.undoEdit(stages, edit);
    if (!out.ok) throw new Error(out.reason);
    return out.stages;
  });
  assert.deepEqual(layout(roadmaps.readRoadmap(dir, 'proj')), [['s1', ['i1']], ['s2', ['i2']], ['s3', ['i3']]]);
});

// a done stage, then a stage whose first item runs, then planned stages
function withRunningItem(t) {
  const dir = tmp(t);
  roadmaps.writeRoadmap(dir, 'proj', mkRoadmap([
    { id: 's0', name: 'Shipped', note: '', items: [mkItem('i5', 5, { status: 'done', runId: 'run-5' })] },
    { id: 's1', name: 'Now', note: '', items: [mkItem('i1', 1, { runId: 'run-1' }), mkItem('i2', 2)] },
    { id: 's2', name: 'Later', note: '', items: [mkItem('i3', 3)] },
    { id: 's3', name: 'Last', note: '', items: [mkItem('i4', 4)] },
  ], { state: 'running' }));
  return dir;
}
const alive = (runId) => runId === 'run-1';
// #2 leaves the running stage, #3 joins #4's item in the last stage, which now comes before "Later" (emptied)
const MOVE_AROUND = { stages: [{ id: 's3', name: 'Last', items: [{ id: 'i4', workflow: 'w.yaml', issues: [3, 4] }] }, { id: 's2', name: 'Later', items: [{ id: 'i2', workflow: 'w.yaml', issues: [2] }] }] };

test('#160 a reorganize is not refused while a run is in progress, and the running roadmap keeps running', (t) => {
  const reorganize = reorganizeOf();
  const dir = withRunningItem(t);
  reorganize(dir, 'proj', MOVE_AROUND, { issues: SYNCED, alive });
  assert.equal(roadmaps.readRoadmap(dir, 'proj').state, 'running');
});

test('#160 the running item and the done one stay with their stages at their places while the planned items move', (t) => {
  const reorganize = reorganizeOf();
  const dir = withRunningItem(t);
  reorganize(dir, 'proj', MOVE_AROUND, { issues: SYNCED, alive });
  const after = roadmaps.readRoadmap(dir, 'proj');
  assert.deepEqual(after.stages.slice(0, 2).map((s) => s.id), ['s0', 's1']);
  assert.deepEqual(after.stages[0].items.map((x) => [x.id, x.status, x.runId]), [['i5', 'done', 'run-5']]);
  assert.deepEqual(after.stages[1].items.map((x) => [x.id, x.runId, numbers(x).join(',')]), [['i1', 'run-1', '1']]);
});

test('#160 the planned items are rearranged as asked: merged, moved to another stage, stages reordered', (t) => {
  const reorganize = reorganizeOf();
  const dir = withRunningItem(t);
  reorganize(dir, 'proj', MOVE_AROUND, { issues: SYNCED, alive });
  const after = roadmaps.readRoadmap(dir, 'proj');
  const rest = after.stages.slice(2).map((s) => [s.id, s.items.map((x) => numbers(x).join(','))]);
  assert.deepEqual(rest, [['s3', ['3,4']], ['s2', ['2']]]);
  // a moved item keeps its id (its history follows it)
  assert.equal(after.stages[3].items[0].id, 'i2');
});

test('#160 an arrangement that names the running item\'s issue never moves the running item', (t) => {
  const reorganize = reorganizeOf();
  const dir = withRunningItem(t);
  const grab = { stages: [{ id: 's2', name: 'Later', items: [{ workflow: 'w.yaml', issues: [1, 2, 3, 4] }] }] };
  try { reorganize(dir, 'proj', grab, { issues: SYNCED, alive }); } catch { /* refused: fine too */ }
  const after = roadmaps.readRoadmap(dir, 'proj');
  assert.equal(after.stages[1].id, 's1');
  assert.deepEqual(after.stages[1].items.filter((x) => x.id === 'i1').map((x) => [x.runId, numbers(x).join(',')]), [['run-1', '1']]);
  // #1 is held by the running item only
  assert.equal(after.stages.flatMap((s) => s.items).filter((x) => numbers(x).includes(1)).length, 1);
});

test('#160 a reorganize is refused when nothing is planned, and the roadmap is left as it was', (t) => {
  const reorganize = reorganizeOf();
  const dir = tmp(t);
  roadmaps.writeRoadmap(dir, 'proj', mkRoadmap([
    { id: 's0', name: 'Shipped', note: '', items: [mkItem('i5', 5, { status: 'done', runId: 'run-5' })] },
    { id: 's1', name: 'Now', note: '', items: [mkItem('i1', 1, { runId: 'run-1' })] },
  ], { state: 'running' }));
  const before = layout(roadmaps.readRoadmap(dir, 'proj'));
  assert.throws(() => reorganize(dir, 'proj', { stages: [] }, { issues: SYNCED, alive }), /planned/i);
  assert.deepEqual(layout(roadmaps.readRoadmap(dir, 'proj')), before);
});

test('#160 a reorganize of an empty roadmap is refused', (t) => {
  const reorganize = reorganizeOf();
  const dir = tmp(t);
  assert.throws(() => reorganize(dir, 'proj', { stages: [{ name: 'New', items: [{ workflow: 'w.yaml', issues: [6] }] }] }, { issues: SYNCED }), /planned/i);
});

test('#160 a merged item whose issues had different workflows runs on the one workflow the arrangement names', (t) => {
  const reorganize = reorganizeOf();
  const dir = tmp(t);
  roadmaps.writeRoadmap(dir, 'proj', mkRoadmap([
    { id: 's1', name: 'One', note: '', items: [mkItem('i1', 1, { workflow: 'feature.yaml', workflowName: 'feature' })] },
    { id: 's2', name: 'Two', note: '', items: [mkItem('i2', 2, { workflow: 'fix.yaml', workflowName: 'fix' })] },
  ]));
  reorganize(dir, 'proj', { stages: [{ id: 's1', name: 'One', items: [{ workflow: 'fix.yaml', issues: [1, 2], reason: 'Both fix the login crash.' }] }] }, { issues: SYNCED });
  const items = roadmaps.readRoadmap(dir, 'proj').stages.flatMap((s) => s.items);
  assert.deepEqual(items.map((x) => [x.workflow, numbers(x).join(',')]), [['fix.yaml', '1,2']]);
});
