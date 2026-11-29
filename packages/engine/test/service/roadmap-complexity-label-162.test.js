// #162 acceptance, written before the code: putting the Product Owner's plan on the roadmap writes each
// estimated issue's estimate as a `complexity:n` label, local issues too; an issue that already has a
// complexity label keeps it. Seam: the service channel roadmap:propose, whose proposal items are the PO's
// groups (as backlog-po.js apply() sends them: { workflow, issues: [numbers], ... }), each carrying the
// group's `estimated: [{ issue, complexity }]`. A project with no remote: its issues are local
// (<backlog>/<id>.local-issues.json, local-backlog.js); no platform CLI is called.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const localBacklog = require('../../domains/backlog/local-backlog');
const { makeService } = require('./helpers');

async function localProject(t, name) {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), `service-complexity-label-162-${name}-`));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'field notes', folder });
  return { api, ws, p };
}

const labelsOf = (ws, projectId, number) => ((localBacklog.readLocalIssues(ws.backlog, projectId) || []).find((i) => i.number === number)?.labels || [])
  .map((l) => String(l?.name ?? l));
const complexityLabels = (labels) => labels.filter((l) => /^complexity/i.test(l));

const proposalOf = (issues, estimated) => ({
  stages: [{
    name: 'Stage 1 (Product Owner)',
    note: '',
    items: [{ workflow: 'feature.yaml', issues, inputs: {}, mock: true, reason: 'Same files.', estimated }],
  }],
});

test('#162 roadmap:propose labels an estimated local issue with its estimate (complexity:1)', async (t) => {
  const { api, ws, p } = await localProject(t, 'label');
  const a = localBacklog.createLocalIssue(ws.backlog, p.id, { title: 'Rename the export button', body: 'A one-line change.' });

  await api['roadmap:propose']({ projectId: p.id, proposal: proposalOf([a.number], [{ issue: a.number, complexity: 1 }]) });

  assert.deepEqual(complexityLabels(labelsOf(ws, p.id, a.number)), ['complexity:1']);
});

test('#162 roadmap:save (a group\'s "Put on the roadmap") labels an estimated local issue with its estimate', async (t) => {
  const { api, ws, p } = await localProject(t, 'save');
  const a = localBacklog.createLocalIssue(ws.backlog, p.id, { title: 'Fix the footer alignment', body: 'One CSS rule.' });

  await api['roadmap:save']({ projectId: p.id, stages: [{ name: '', note: '', items: [{ workflow: 'feature.yaml', inputs: {}, mock: true, issues: [a.number], estimated: [{ issue: a.number, complexity: 2 }] }] }] });

  assert.deepEqual(complexityLabels(labelsOf(ws, p.id, a.number)), ['complexity:2']);
});

test('#162 roadmap:save labels only the issues an item plans (an estimate for another issue is ignored)', async (t) => {
  const { api, ws, p } = await localProject(t, 'save-other');
  const a = localBacklog.createLocalIssue(ws.backlog, p.id, { title: 'Planned', body: 'x' });
  const b = localBacklog.createLocalIssue(ws.backlog, p.id, { title: 'Not planned', body: 'y' });

  await api['roadmap:save']({ projectId: p.id, stages: [{ name: '', note: '', items: [{ workflow: 'feature.yaml', inputs: {}, mock: true, issues: [a.number], estimated: [{ issue: a.number, complexity: 1 }, { issue: b.number, complexity: 3 }] }] }] });

  assert.deepEqual(
    [complexityLabels(labelsOf(ws, p.id, a.number)), complexityLabels(labelsOf(ws, p.id, b.number))],
    [['complexity:1'], []],
  );
});

test('#162 roadmap:propose leaves an issue it drops (already planned) without a label', async (t) => {
  const { api, ws, p } = await localProject(t, 'dropped');
  const a = localBacklog.createLocalIssue(ws.backlog, p.id, { title: 'Already planned', body: 'x' });
  const b = localBacklog.createLocalIssue(ws.backlog, p.id, { title: 'New', body: 'y' });
  await api['roadmap:propose']({ projectId: p.id, proposal: proposalOf([a.number], undefined) });

  const out = await api['roadmap:propose']({ projectId: p.id, proposal: proposalOf([a.number, b.number], [{ issue: a.number, complexity: 1 }, { issue: b.number, complexity: 2 }]) });

  const dropped = (out.dropped || []).map((d) => Number(d?.number ?? d));
  assert.deepEqual(
    [dropped.includes(a.number), complexityLabels(labelsOf(ws, p.id, a.number)), complexityLabels(labelsOf(ws, p.id, b.number))],
    [true, [], ['complexity:2']],
  );
});

test('#162 roadmap:propose leaves an existing complexity label as it is (complexity:4 stays), and labels the other issue', async (t) => {
  const { api, ws, p } = await localProject(t, 'keep');
  const a = localBacklog.createLocalIssue(ws.backlog, p.id, { title: 'Sized already', body: 'x', labels: ['complexity:4'] });
  const b = localBacklog.createLocalIssue(ws.backlog, p.id, { title: 'Not sized', body: 'y' });

  await api['roadmap:propose']({ projectId: p.id, proposal: proposalOf([a.number, b.number], [{ issue: a.number, complexity: 1 }, { issue: b.number, complexity: 2 }]) });

  assert.deepEqual(
    [complexityLabels(labelsOf(ws, p.id, a.number)), complexityLabels(labelsOf(ws, p.id, b.number))],
    [['complexity:4'], ['complexity:2']],
  );
});
