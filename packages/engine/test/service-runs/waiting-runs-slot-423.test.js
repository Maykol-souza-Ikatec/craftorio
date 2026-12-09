// #423 a run that only waits (in its PR monitor for a merge, or at a human gate for a person's answer) gives its
// run slot back: it is shown as waiting and not counted in the concurrent run limit (Settings › Execution,
// concurrentRuns.max / perProject), across a restart too; the Roadmap and Runs show the slots in use vs the runs
// waiting. Acceptance tests, written before the code.
//
// Seams (as pr-monitor-service-809.test.js and pr-monitor-restart-809.test.js): the service areas built on one small
// ctx (runs.js gives `active`, slotProblem, activeRuns and startWorkflowRun; roadmap.js parkedRun; recover.js
// recoverLiveRuns); a live run is a fake entry of ctx.active: `prMonitor: 'pr_monitor'` while it waits in the monitor,
// an open gate in `approvals` / pendingGates() while it waits at a human gate.
//
// The interface these tests assume (the developer implements it as named):
// - A live run waiting at an open human gate (not only a parked roadmap item's, #395) holds no slot: slotProblem
//   (and so runs:start) lets another run start in its place.
// - ctx.runSlots(projectId?) → { used, max, waiting }: `used` the runs holding a slot, `max` the limit, `waiting`
//   the live runs that only wait (PR monitor or human gate), for "3/3 working · 5 waiting" (runs:slots / Roadmap).
// - activeRuns() (runs:active) gives each run `holdsSlot: boolean` (false while it only waits).
// - A run the app died in while it waited at a human gate continues at start-up without a slot (recoverLiveRuns →
//   startWorkflowRun is not refused by a full limit), as a run in its PR monitor already does (#809).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { ISSUE_WORKFLOW, makeService, roadmapProject } = require('../service/helpers');

const TS = '2026-12-07T10:00:00.000Z';
const GATE = { approval_id: 'review:1', step_id: 'review', message: 'Approve the plan?', choices: [], requested_at: TS };

async function setup(t, { max = 1, perProject = null } = {}) {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  api['settings:set']({ concurrentRuns: { enabled: true, max, perProject, countSimulations: true } });
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue.yaml'), ISSUE_WORKFLOW);
  const p = await roadmapProject(api, ws, t, [1, 2], 'waiting-slot-423');
  const ctx = {
    ws,
    events: new EventEmitter(),
    withPrState: (pr) => (pr ? { ...pr, state: 'open', checkedAt: TS } : null),
    refreshPr: async (pr) => ({ ...pr, state: 'open' }),
    liveTitle: () => ({}),
    keepInterruptedMarks: () => {},
  };
  Object.assign(ctx, require('../../service/areas/runs')(ctx));
  Object.assign(ctx, require('../../service/areas/roadmap')(ctx));
  Object.assign(ctx, require('../../service/areas/recover')(ctx));
  // a live run of the project: at work (default), waiting in its PR monitor, or waiting at a human gate
  const live = (runId, { prMonitor = null, gate = null } = {}) => ctx.active.set(runId, {
    runId, projectId: p.id, mock: false, status: 'running', prMonitor, stackHold: null,
    approvals: new Map(gate ? [[gate.approval_id, {}]] : []), pendingGates: () => (gate ? [gate] : []),
    wf: { metadata: { name: 'fixture-issue' }, steps: [] }, file: 'fixture-issue.yaml', ctx: { steps: {} }, inputs: {}, childRuns: [],
    agentNames: () => [], displayNames: () => ({ steps: {} }), pauseState: () => null, stop: () => {},
  });
  return { ctx, ws, projectId: p.id, live };
}

test('#423 three slots and three runs waiting for their merge: a fourth run of the project can start', async (t) => {
  const s = await setup(t, { max: 3, perProject: 3 });
  for (const id of ['m1', 'm2', 'm3']) s.live(id, { prMonitor: 'pr_monitor' });
  assert.equal(s.ctx.slotProblem({ mock: false, projectId: s.projectId }), '');
});

test('#423 a run waiting at a human gate for a person holds no slot: another run can start in its place', async (t) => {
  const s = await setup(t, { max: 1 });
  s.live('g1', { gate: GATE });
  assert.equal(s.ctx.slotProblem({ mock: false, projectId: s.projectId }), '');
});

test('#423 slots in use vs runs waiting: runSlots counts them apart and runs:active says which run holds a slot', async (t) => {
  const s = await setup(t, { max: 3 });
  s.live('w1');
  for (const id of ['m1', 'm2', 'm3']) s.live(id, { prMonitor: 'pr_monitor' });
  s.live('g1', { gate: GATE });
  const slots = s.ctx.runSlots?.(s.projectId) || null;
  const holds = s.ctx.activeRuns().map((r) => `${r.runId}:${r.holdsSlot}`).sort();
  assert.deepEqual(
    [slots?.used, slots?.max, slots?.waiting, holds.join(' ')],
    [1, 3, 4, 'g1:false m1:false m2:false m3:false w1:true'],
  );
});

// the events of a run the app died in while it waited at a human gate (`gate`), or at work in develop
function runEvents(runId, projectId, { gate }) {
  const lines = [
    { ts: TS, run_id: runId, type: 'workflow.started', workflow: 'fixture-issue', file: 'fixture-issue.yaml', project_id: projectId, inputs: { mode: 'remote' }, mock: true },
    { ts: TS, run_id: runId, type: 'step.started', step_id: 'develop', step_type: 'agent' },
  ];
  if (gate) {
    lines.push(
      { ts: TS, run_id: runId, type: 'step.finished', step_id: 'develop', output: { branch: 'feat/1-x' } },
      { ts: TS, run_id: runId, type: 'step.started', step_id: 'review', step_type: 'human_approval' },
      { ts: TS, run_id: runId, type: 'approval.requested', step_id: 'review', approval_id: 'review:1', message: 'Approve the plan?' },
    );
  }
  return lines;
}

test('#423 restart: a run the app died in while it waited at a human gate continues without a slot, a run at work is refused by a full limit', async (t) => {
  const s = await setup(t, { max: 1 });
  s.live('run-at-work-now'); // holds the only slot
  const real = s.ctx.startWorkflowRun;
  const outcome = {};
  s.ctx.startWorkflowRun = (spec) => real(spec).then(
    () => { outcome[spec.recover.runId] = 'started'; },
    (e) => { outcome[spec.recover.runId] = e.message; throw e; },
  );
  s.ctx.reportInterruptedRun = () => {};
  const claim = (runId, gate) => ({
    runId, mark: { runId }, owner: { release: () => {} }, events: runEvents(runId, s.projectId, { gate }),
    spec: { file: 'missing-423.yaml', inputs: { mode: 'remote' }, mock: true, projectId: s.projectId }, started: { then: null, from: null },
  });
  await s.ctx.recoverLiveRuns([claim('run-gate', true), claim('run-work', false)]);
  for (const r of s.ctx.active.values()) if (r.runId !== 'run-at-work-now') r.stop?.();
  const refused = (id) => /runs in progress/.test(String(outcome[id]));
  assert.deepEqual([refused('run-gate'), refused('run-work')], [false, true], JSON.stringify(outcome));
});
