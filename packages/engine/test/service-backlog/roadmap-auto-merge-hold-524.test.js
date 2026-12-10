// #524 the service gives a roadmap item's PR the run's auto-merge state (the PR monitor's card `auto_merge`,
// service/areas/roadmap.js monitorCardOf → `autoMerge`), so advance holds the next stage while that merge lands
// (domains/roadmap/roadmap-stack.js stackedStage); a run whose card has no auto-merge still lets it go (#423).
// Regression test, written before the fix.
//
// Seams (as pr-monitor-service-809.test.js): the areas built on one small ctx (runs.js gives `active`, roadmap.js
// gateRun); the live run is a fake entry of ctx.active waiting in the PR monitor, with the monitor's last card.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const roadmaps = require('../../domains/roadmap/roadmap');
const { ISSUE_WORKFLOW, makeService, roadmapIssue, roadmapProject } = require('../service/helpers');

const RUN = '20261210-100000-automerge524';
const PR_URL = 'https://github.com/o/r/pull/9';
const ISSUES = [roadmapIssue(1), roadmapIssue(2)];

function writeLiveRun(ws, projectId) {
  const dir = path.join(ws.runs, RUN);
  fs.mkdirSync(dir, { recursive: true });
  const ts = '2026-12-10T10:00:00.000Z';
  const lines = [
    { ts, run_id: RUN, type: 'workflow.started', workflow: 'fixture-issue', file: 'fixture-issue.yaml', project_id: projectId, inputs: { mode: 'remote' }, mock: false, run_dir: dir },
    { ts, run_id: RUN, type: 'step.finished', step_id: 'develop', output: { branch: 'feat/1-x' } },
    { ts, run_id: RUN, type: 'step.finished', step_id: 'ci', output: { pr_url: PR_URL, pr_number: 9, ci_status: 'success' } },
    { ts, run_id: RUN, type: 'step.started', step_id: 'pr_monitor' },
  ];
  fs.writeFileSync(path.join(dir, 'events.jsonl'), `${lines.map((e) => JSON.stringify(e)).join('\n')}\n`);
}

// a two-stage roadmap whose first item has the live run RUN in its PR monitor, with `card` as the monitor's last card
async function setup(t, card) {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue.yaml'), ISSUE_WORKFLOW);
  const p = await roadmapProject(api, ws, t, [1, 2], 'auto-merge-hold-524');
  roadmaps.saveStages(ws.backlog, p.id, [
    { items: [{ workflow: 'fixture-issue.yaml', number: 1, mock: false, inputs: { mode: 'remote' } }] },
    { items: [{ workflow: 'fixture-issue.yaml', number: 2, mock: false, inputs: { mode: 'remote' } }] },
  ], { issues: ISSUES });
  const itemId = roadmaps.readRoadmap(ws.backlog, p.id).stages[0].items[0].id;
  roadmaps.markStarted(ws.backlog, p.id, itemId, { runId: RUN });
  writeLiveRun(ws, p.id);
  const ctx = {
    ws,
    events: new EventEmitter(),
    withPrState: (pr) => ({ ...pr, state: 'open', checkedAt: '2026-12-10T10:01:00.000Z' }),
    refreshPr: async (pr) => ({ ...pr, state: 'open' }),
  };
  Object.assign(ctx, require('../../service/areas/runs')(ctx));
  Object.assign(ctx, require('../../service/areas/roadmap')(ctx));
  ctx.active.set(RUN, {
    runId: RUN, projectId: p.id, mock: false, status: 'running', approvals: new Map(), prMonitor: 'pr_monitor', stackHold: null,
    prMonitorCard: card, pendingGates: () => [], displayNames: () => ({ steps: {} }), stop: () => {},
  });
  const stored = { ...roadmaps.readRoadmap(ws.backlog, p.id), state: 'running' };
  const step = roadmaps.advance(stored, { runOf: (runId) => ctx.gateRun(runId) });
  return { item: step.roadmap.stages[0].items[0], start: step.start.map((x) => x.number) };
}

const CARD = { ci: { status: 'passed' }, review: {}, conflicts: {}, comments: {}, result: 'ready', checked_at: '2026-12-10T10:01:00.000Z' };

test('#524 service: a run whose auto-merge was requested gives its item the state, and the next stage waits for that merge', async (t) => {
  const s = await setup(t, { ...CARD, auto_merge: { state: 'requested' } });
  assert.deepEqual([s.item.status, s.item.pr?.autoMerge?.state, s.start], ['waiting_merge', 'requested', []]);
});

test('#524 service: a run with no auto-merge on its card still lets the next stage start (#423)', async (t) => {
  const s = await setup(t, CARD);
  assert.deepEqual([s.item.status, s.item.pr?.autoMerge, s.start], ['waiting_merge', undefined, [2]]);
});
