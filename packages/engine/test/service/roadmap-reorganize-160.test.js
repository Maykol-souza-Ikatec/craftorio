// #160 through the service: applying the Product Owner's reorganization rewrites the roadmap in one save,
// answers with the edit its toast's Undo takes back, and keeps the version before it in "Restore an
// earlier version" (#281). The rules of the rewrite are in test/roadmap/roadmap-reorganize-160.test.js.
// Contract the developer provides (chosen here): the channel `roadmap:reorganize` ({ projectId,
// arrangement }, the arrangement as roadmap.js `reorganize` takes it) answers the Backlog with `edit`
// ({ id, label }), like roadmap:save.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ISSUE_WORKFLOW, makeService, roadmapProject } = require('./helpers');

const item = (number) => ({ workflow: 'fixture-issue.yaml', number, mock: true });
const shape = (stages) => stages.map((s) => [s.id, s.name, s.items.map((x) => x.id)]);
const numbersOf = (x) => (x.issues || []).map((i) => i.number).sort((a, b) => a - b);

async function threeStages(t, name) {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue.yaml'), ISSUE_WORKFLOW);
  const p = await roadmapProject(api, ws, t, [1, 2, 3], name);
  const first = await api['roadmap:save']({
    projectId: p.id,
    stages: [{ name: 'One', items: [item(1)] }, { name: 'Two', items: [item(2)] }, { name: 'Three', items: [item(3)] }],
  });
  assert.equal(typeof api['roadmap:reorganize'], 'function', 'the roadmap:reorganize channel exists');
  const arrangement = { stages: [{ id: first.roadmap.stages[0].id, name: 'One', items: [{ workflow: 'fixture-issue.yaml', issues: [1, 2, 3], mock: true }] }] };
  return { api, p, first, arrangement };
}

test('#160 roadmap:reorganize merges three planned items of three stages into one item of one stage', async (t) => {
  const { api, p, arrangement } = await threeStages(t, 'reorg-merge');
  const out = await api['roadmap:reorganize']({ projectId: p.id, arrangement });
  assert.deepEqual(out.roadmap.stages.map((s) => s.items.map(numbersOf)), [[[1, 2, 3]]]);
});

test('#160 the reorganization is one save: one new version in "Restore an earlier version"', async (t) => {
  const { api, p, arrangement } = await threeStages(t, 'reorg-one-save');
  const before = (await api['roadmap:versions']({ projectId: p.id })).length;
  await api['roadmap:reorganize']({ projectId: p.id, arrangement });
  assert.equal((await api['roadmap:versions']({ projectId: p.id })).length, before + 1);
});

test('#160 the toast\'s Undo of a reorganization brings back the three stages with their items', async (t) => {
  const { api, p, first, arrangement } = await threeStages(t, 'reorg-undo');
  const out = await api['roadmap:reorganize']({ projectId: p.id, arrangement });
  assert.ok(out.edit?.id, 'the answer carries the edit its Undo takes back');
  const back = await api['roadmap:undo']({ projectId: p.id, editId: out.edit.id });
  assert.deepEqual(shape(back.roadmap.stages), shape(first.roadmap.stages));
});

test('#160 "Restore an earlier version" puts the roadmap from before the reorganization back', async (t) => {
  const { api, p, first, arrangement } = await threeStages(t, 'reorg-restore');
  await api['roadmap:reorganize']({ projectId: p.id, arrangement });
  const [version] = await api['roadmap:versions']({ projectId: p.id });
  const restored = await api['roadmap:restore-version']({ projectId: p.id, versionId: version.id });
  assert.deepEqual(shape(restored.roadmap.stages), shape(first.roadmap.stages));
});

test('#160 roadmap:reorganize is refused when nothing is planned', async (t) => {
  const { api, p, first } = await threeStages(t, 'reorg-nothing');
  await api['roadmap:clear']({ projectId: p.id });
  await assert.rejects(() => api['roadmap:reorganize']({ projectId: p.id, arrangement: { stages: [{ id: first.roadmap.stages[0].id, items: [item(1)] }] } }), /planned/i);
});
