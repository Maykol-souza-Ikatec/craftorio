// #381 (second review) the roadmap service hands the slot check to the domain's advance (`canStart`): with no free
// slot for a real run, the real item is not picked, and a simulated item listed behind it in the same stage still
// starts (a simulated run never takes a real slot). Acceptance test, written after the review.
// Seams: the area built from a small ctx, as roadmap-memory-hold-128.test.js; ctx.slotProblem is the boundary of the
// runs area (it gives '' or the reason), ctx.startWorkflowRun a stub at the run boundary recording the workflow file.
// The interface this test assumes: advanceRoadmap (through dispatchRoadmaps) passes canStart = !slotProblem(item) to
// roadmaps.advance, so the start list never begins with an item that has no slot.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const roadmaps = require('../../domains/roadmap/roadmap');
const { ISSUE_WORKFLOW, makeService, roadmapIssue, roadmapProject } = require('../service/helpers');

const loadArea = () => require('../../service/areas/roadmap');

test('#381 no free real slot: the real item waits and the simulated item behind it starts', async (t) => {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue.yaml'), ISSUE_WORKFLOW);
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue-sim.yaml'), ISSUE_WORKFLOW);
  const p = await roadmapProject(api, ws, t, [1, 2], 'slots-381');
  roadmaps.saveStages(ws.backlog, p.id, [
    { items: [
      { workflow: 'fixture-issue.yaml', number: 1, mock: false, inputs: { mode: 'local' } },
      { workflow: 'fixture-issue-sim.yaml', number: 2, mock: true, inputs: { mode: 'local' } },
    ] },
  ], { issues: [roadmapIssue(1), roadmapIssue(2)] });
  roadmaps.setState(ws.backlog, p.id, 'running', { simulated: false, stage: null });
  const [realId] = roadmaps.readRoadmap(ws.backlog, p.id).stages[0].items.map((x) => x.id);
  const starts = [];
  const area = loadArea()({
    ws,
    active: new Map(),
    slotProblem: ({ mock }) => (mock ? '' : 'All 1 slots are in use'),
    memoryHold: async () => '',
    budgetBlock: () => null,
    refillRoadmap: () => {},
    roadmapRelease: async () => false,
    appUpdateEvent: () => false,
    localRunTarget: () => null,
    runAlive: () => false,
    projectWorkflowFile: (id, file) => path.join(ws.workflows, file),
    notify: () => {},
    events: { emit: () => {} },
    withPrState: (pr) => ({ ...pr, state: 'open' }),
    refreshPr: async (pr) => ({ ...pr, state: 'open' }),
    startWorkflowRun: async (o) => { starts.push(path.basename(String(o.file))); return { runId: `20261208-130000-slots381-${starts.length}` }; },
  });
  await area.dispatchRoadmaps({ readPrs: false });
  const real = roadmaps.findItem(roadmaps.readRoadmap(ws.backlog, p.id), realId);
  assert.deepEqual([starts, real.runId ?? null, real.error ?? null], [['fixture-issue-sim.yaml'], null, null]);
});

// #381 (third review) the service builds advance's and the screen's `open(key)` from the backlog's cache: an outside
// dependency the backlog knows open holds the item (the card names it); one the backlog never read holds nothing.
test('#381 an outside dependency holds the item only when the backlog knows it open (dispatch and the screen)', async (t) => {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'fixture-held.yaml'), ISSUE_WORKFLOW);
  fs.writeFileSync(path.join(ws.workflows, 'fixture-free.yaml'), ISSUE_WORKFLOW);
  const p = await roadmapProject(api, ws, t, [], 'open-381');
  const withBody = (number, body) => ({ ...roadmapIssue(number), body });
  const issues = [withBody(1, '## Depends on\n- #99\n'), withBody(2, '## Depends on\n- #77\n'), roadmapIssue(99)];
  fs.writeFileSync(path.join(ws.backlog, `${p.id}.json`), JSON.stringify({ projectId: p.id, platform: 'github', repo: 'https://github.com/o/r', issues }));
  roadmaps.saveStages(ws.backlog, p.id, [
    { items: [
      { workflow: 'fixture-held.yaml', number: 1, mock: true, inputs: { mode: 'local' } },
      { workflow: 'fixture-free.yaml', number: 2, mock: true, inputs: { mode: 'local' } },
    ] },
  ], { issues });
  roadmaps.setState(ws.backlog, p.id, 'running', { simulated: true, stage: null });
  const starts = [];
  const area = loadArea()({
    ws,
    active: new Map(),
    slotProblem: () => '',
    memoryHold: async () => '',
    budgetBlock: () => null,
    refillRoadmap: () => {},
    roadmapRelease: async () => false,
    appUpdateEvent: () => false,
    localRunTarget: () => null,
    runAlive: () => false,
    projectWorkflowFile: (id, file) => path.join(ws.workflows, file),
    notify: () => {},
    events: { emit: () => {} },
    withPrState: (pr) => ({ ...pr, state: 'open' }),
    refreshPr: async (pr) => ({ ...pr, state: 'open' }),
    startWorkflowRun: async (o) => { starts.push(path.basename(String(o.file))); return { runId: `20261208-130000-open381-${starts.length}` }; },
  });
  const reasons = area.roadmapView(p.id).stages[0].items.map((x) => x.waitReason ?? null);
  await area.dispatchRoadmaps({ readPrs: false });
  const after = roadmaps.readRoadmap(ws.backlog, p.id);
  assert.deepEqual([reasons, starts, after.state], [['depends on #99, not in the roadmap', null], ['fixture-free.yaml'], 'running']);
});
