// #278: an issue's type picks its workflow; a type whose workflow is not installed runs the fallback
// (feature; revert → fix) and the roadmap item says which and why (`workflowFallback` { wanted, reason, type }).
// - backlog:assign (the Backlog's Assign dialog): the item carries the note only when its issues share one
//   explicit `type:<t>` label whose workflow is missing and the item runs that type's fallback;
// - roadmap:save keeps an item's note while its workflow stays, and drops it when the owner changes the workflow.
// Seams: the service harness (./helpers makeService, roadmapProject), backlog:assign, roadmap:save / roadmap:get.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ISSUE_WORKFLOW, makeService, roadmapProject } = require('./helpers');

// the project's synced backlog with these labels per issue number
function labelIssues(ws, projectId, labels) {
  const file = path.join(ws.backlog, `${projectId}.json`);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.issues = data.issues.map((i) => ({ ...i, labels: (labels[i.number] || []).map((name) => ({ name })) }));
  fs.writeFileSync(file, JSON.stringify(data));
}

async function setup(t, name, labels) {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue.yaml'), ISSUE_WORKFLOW);
  const p = await roadmapProject(api, ws, t, Object.keys(labels).map(Number), name);
  labelIssues(ws, p.id, labels);
  return { api, p, ws };
}

const lastItem = (api, projectId) => {
  const r = api['roadmap:get']({ projectId });
  return r.stages[r.stages.length - 1].items[0];
};

// #281: perf.yaml is bundled now; `ci` is a type whose workflow is still not installed
test('#278 assigning a `type:ci` issue to feature.yaml (ci not installed) gives the item a note naming ci and why', async (t) => {
  const { api, p, ws } = await setup(t, 'assign-ci-278', { 1: ['type:ci'] });
  // #285: ci.yaml is bundled now; the workspace without it is the "not installed" case
  fs.rmSync(path.join(ws.workflows, 'ci.yaml'), { force: true });
  await api['backlog:assign']({ projectId: p.id, numbers: [1], workflow: 'feature.yaml', mock: true });
  const f = lastItem(api, p.id).workflowFallback;
  assert.equal(f?.wanted, 'ci');
  assert.equal(f?.type, 'ci');
  assert.equal(typeof f?.reason, 'string');
  assert.ok(f.reason.length > 0, 'the note says why');
});

test('#278 a `type:revert` issue assigned to fix.yaml (revert not installed) carries the note', async (t) => {
  const { api, p, ws } = await setup(t, 'assign-revert-278', { 1: ['type:revert'] });
  // #287: revert.yaml is bundled now; the workspace without it is the "not installed" case
  fs.rmSync(path.join(ws.workflows, 'revert.yaml'), { force: true });
  await api['backlog:assign']({ projectId: p.id, numbers: [1], workflow: 'fix.yaml', mock: true });
  assert.deepEqual([lastItem(api, p.id).workflowFallback?.wanted, lastItem(api, p.id).workflowFallback?.type], ['revert', 'revert']);
});

test('#278 a `type:ci` issue the owner assigns to another workflow than the fallback carries no note', async (t) => {
  const { api, p } = await setup(t, 'assign-ci-other-278', { 1: ['type:ci'] });
  await api['backlog:assign']({ projectId: p.id, numbers: [1], workflow: 'fixture-issue.yaml', mock: true });
  assert.equal(lastItem(api, p.id).workflowFallback, undefined);
});

test('#278 a group of issues of different types (ci and docs) carries no note', async (t) => {
  const { api, p } = await setup(t, 'assign-mixed-278', { 1: ['type:ci'], 2: ['type:docs'] });
  await api['backlog:assign']({ projectId: p.id, numbers: [1, 2], workflow: 'feature.yaml', mock: true, group: true });
  assert.equal(lastItem(api, p.id).workflowFallback, undefined);
});

test('#278 a `type:feat` issue (its workflow installed) carries no note', async (t) => {
  const { api, p } = await setup(t, 'assign-feat-278', { 1: ['type:feat'] });
  await api['backlog:assign']({ projectId: p.id, numbers: [1], workflow: 'feature.yaml', mock: true });
  assert.equal(lastItem(api, p.id).workflowFallback, undefined);
});

test('#278 issues without a type label (bug / none) carry no note, as before', async (t) => {
  const { api, p } = await setup(t, 'assign-untyped-278', { 1: ['bug'], 2: [] });
  await api['backlog:assign']({ projectId: p.id, numbers: [1, 2], workflow: 'feature.yaml', mock: true });
  const items = api['roadmap:get']({ projectId: p.id }).stages.flatMap((s) => s.items);
  assert.deepEqual(items.map((x) => x.workflowFallback), [undefined, undefined]);
});

test('#278 roadmap:save keeps an item\'s fallback note while its workflow stays and drops it when the owner changes the workflow', async (t) => {
  const { api, p } = await setup(t, 'save-fallback-278', { 1: [], 2: [] });
  const note = { wanted: 'perf', reason: 'perf.yaml is not installed', type: 'perf' };
  await api['roadmap:save']({ projectId: p.id, stages: [{ name: 'S', items: [
    { workflow: 'feature.yaml', number: 1, mock: true, workflowFallback: note },
    { workflow: 'feature.yaml', number: 2, mock: true, workflowFallback: note },
  ] }] });
  const saved = api['roadmap:get']({ projectId: p.id }).stages[0];
  assert.deepEqual(saved.items.map((x) => x.workflowFallback?.wanted), ['perf', 'perf'], 'stored on save');
  assert.equal(saved.items[0].workflowFallback.reason, 'perf.yaml is not installed');

  // the screen saves the items back without the note: the unchanged one keeps it, the switched one loses it
  const [keep, switched] = saved.items.map(({ workflowFallback, ...rest }) => rest);
  await api['roadmap:save']({ projectId: p.id, stages: [{ ...saved, items: [keep, { ...switched, workflow: 'fixture-issue.yaml' }] }] });
  const after = api['roadmap:get']({ projectId: p.id }).stages[0].items;
  assert.equal(after[0].workflowFallback?.wanted, 'perf', 'same workflow: the note stays');
  assert.equal(after[1].workflowFallback, undefined, 'another workflow: the note is gone');
});
