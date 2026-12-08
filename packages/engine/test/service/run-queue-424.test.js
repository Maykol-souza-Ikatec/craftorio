// #424 show the run queue: the runs waiting for a free run slot (#423), in the order they will get it, and the live
// runs that only wait (a merge, a person's answer) apart from them, for the Runs screen and the sidebar indicator.
// Acceptance tests, written before the code.
//
// Seams (as waiting-runs-slot-423.test.js): the service areas built on one small ctx (runs.js gives `active`,
// activeRuns and startWorkflowRun; roadmap.js; recover.js); a live run is a fake entry of ctx.active, carrying the
// fields activeRuns() reads for its title and issue (ctx.liveTitle(r).title, r.issues[0].number) and its PR (r.pr).
// A run going back to work after only waiting is in slotAgain (`slotQueued: true`); a new run waiting for a slot is a
// child run (startWorkflowRun with `parent`) whose waitForSlot polls while the limit is full.
//
// The interface these tests assume (the developer implements it as named):
// - Channel `runs:queue` (method `runQueue`, params ['projectId'], projectId optional) in service/channels/runs.js,
//   served by ctx.runQueue(projectId?) from service/areas/runs.js.
// - ctx.runQueue(projectId = null) → { queued, waiting }:
//   - queued: the runs waiting for a free slot, in the order they will get it, each
//     { position (1-based), runId, title, issue (number|null), reason, since (ISO string), returning (boolean), pr? }.
//     reason 'returning' (returning: true) for a run going back to work after only waiting (a gate answer, a PR fix
//     round; pr = its PR number when it goes back to fix its PR), reason 'slot' (returning: false) for a new run
//     waiting for a free slot. Returning runs come first.
//   - waiting: the live runs that only wait and are not queued, each
//     { runId, title, issue, waits: 'merge' | 'gate', pr (number|null, for merge), gate (approval_id|null, for gate), since }.
//   - only the runs of `projectId` when it is given.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { ISSUE_WORKFLOW, makeService, roadmapProject } = require('./helpers');

const TS = '2026-12-07T10:00:00.000Z';
const GATE = { approval_id: 'review:1', step_id: 'review', message: 'Approve the plan?', choices: [], requested_at: TS };

async function setup(t, { max = 1, perProject = null } = {}) {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  api['settings:set']({ concurrentRuns: { enabled: true, max, perProject, countSimulations: true } });
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue.yaml'), ISSUE_WORKFLOW);
  const p = await roadmapProject(api, ws, t, [1, 2], 'run-queue-424');
  const ctx = {
    ws,
    events: new EventEmitter(),
    withPrState: (pr) => (pr ? { ...pr, state: 'open', checkedAt: TS } : null),
    refreshPr: async (pr) => ({ ...pr, state: 'open' }),
    liveTitle: (r) => ({ title: `Title of ${r.runId}` }),
    keepInterruptedMarks: () => {},
  };
  Object.assign(ctx, require('../../service/areas/runs')(ctx));
  Object.assign(ctx, require('../../service/areas/roadmap')(ctx));
  Object.assign(ctx, require('../../service/areas/recover')(ctx));
  // a live run: at work (default), in its PR monitor, at a human gate, or queued for a slot again (slotQueued)
  const live = (runId, { prMonitor = null, gate = null, slotQueued = false, issue = null, pr = null, projectId = p.id } = {}) => ctx.active.set(runId, {
    runId, projectId, mock: false, status: 'running', prMonitor, stackHold: null, slotQueued, startedAt: Date.parse(TS),
    issues: issue ? [{ number: issue, title: `Issue ${issue}`, url: '' }] : [], pr: pr ? { number: pr, url: `https://example.test/pull/${pr}` } : null,
    approvals: new Map(gate ? [[gate.approval_id, {}]] : []), pendingGates: () => (gate ? [gate] : []),
    wf: { metadata: { name: 'fixture-issue' }, steps: [] }, file: 'fixture-issue.yaml', ctx: { steps: {} }, inputs: {}, childRuns: [],
    agentNames: () => [], displayNames: () => ({ steps: {} }), pauseState: () => null, stop: () => {},
  });
  return { ctx, ws, projectId: p.id, live };
}

const isIso = (s) => typeof s === 'string' && !Number.isNaN(Date.parse(s));

test('#424 nothing waits: the queue and the waiting list are both empty', async (t) => {
  const s = await setup(t, { max: 3 });
  s.live('w1');
  const q = s.ctx.runQueue?.();
  assert.deepEqual([q?.queued?.length ?? null, q?.waiting?.length ?? null], [0, 0]);
});

test('#424 a run in its PR monitor and a run at a human gate are in `waiting` (merge with its PR, gate with its id), not queued', async (t) => {
  const s = await setup(t, { max: 3 });
  s.live('m1', { prMonitor: 'pr_monitor', pr: 42, issue: 1 });
  s.live('g1', { gate: GATE, issue: 2 });
  const q = s.ctx.runQueue?.();
  const waiting = (q?.waiting || []).map((w) => `${w.runId}|${w.title}|${w.issue}|${w.waits}|${w.pr}|${w.gate}`).sort();
  assert.deepEqual(
    [q?.queued?.length ?? null, waiting.join(' ')],
    [0, 'g1|Title of g1|2|gate|null|review:1 m1|Title of m1|1|merge|42|null'],
  );
});

test('#424 a run going back to fix its PR waits for a slot: queued first as returning with its PR, not in `waiting`', async (t) => {
  const s = await setup(t, { max: 1 });
  s.live('w1'); // holds the only slot
  s.live('r1', { prMonitor: 'pr_monitor', pr: 42, issue: 1, slotQueued: true });
  const q = s.ctx.runQueue?.();
  const first = q?.queued?.[0];
  assert.deepEqual(
    [q?.queued?.length ?? null, first?.position, first?.runId, first?.title, first?.issue, first?.reason, first?.returning, first?.pr, isIso(first?.since), (q?.waiting || []).some((w) => w.runId === 'r1')],
    [1, 1, 'r1', 'Title of r1', 1, 'returning', true, 42, true, false],
  );
});

test('#424 a new run waiting for a free slot is queued after the returning run, with reason slot', async (t) => {
  const s = await setup(t, { max: 1 });
  s.live('w1'); // holds the only slot
  s.live('r1', { slotQueued: true, issue: 1 });
  const abort = new AbortController();
  let waited = false;
  // a child run (a `type: workflow` step's) waits for its slot instead of being refused
  const started = s.ctx.startWorkflowRun({
    file: 'fixture-issue.yaml', inputs: {}, mock: true, projectId: s.projectId, allowKeptWork: true,
    parent: { run_id: 'parent-424', step_id: 'children' }, signal: abort.signal, onSlotWait: () => { waited = true; },
  }).catch(() => null);
  await new Promise((resolve) => setImmediate(resolve));
  const q = s.ctx.runQueue?.();
  abort.abort();
  await started;
  const queued = (q?.queued || []).map((e) => `${e.position}:${e.reason}:${e.returning}`).join(' ');
  assert.deepEqual([waited, queued], [true, '1:returning:true 2:slot:false']);
});

test('#424 runQueue(projectId) gives only that project\'s runs', async (t) => {
  const s = await setup(t, { max: 1 });
  s.live('w1');
  s.live('r1', { slotQueued: true });
  s.live('r2', { slotQueued: true, projectId: 'other-project-424' });
  s.live('m1', { prMonitor: 'pr_monitor', pr: 7 });
  s.live('m2', { prMonitor: 'pr_monitor', pr: 8, projectId: 'other-project-424' });
  const q = s.ctx.runQueue?.(s.projectId);
  assert.deepEqual(
    [(q?.queued || []).map((e) => `${e.position}:${e.runId}`).join(' '), (q?.waiting || []).map((w) => w.runId).join(' ')],
    ['1:r1', 'm1'],
  );
});

test('#424 the runs:queue channel is registered, served by runQueue with an optional projectId', async (t) => {
  const s = await setup(t, { max: 1 });
  let asked = 'not called';
  const entries = require('../../service/channels/runs')({ ...s.ctx, runQueue: (projectId) => { asked = projectId; return { queued: [], waiting: [] }; } });
  const entry = entries.find((e) => e.channel === 'runs:queue');
  const params = Array.isArray(entry?.params) ? entry.params.join(',') : null;
  const result = entry?.fn?.({ projectId: s.projectId });
  assert.deepEqual([entry?.method, params, asked === s.projectId, result?.queued?.length], ['runQueue', 'projectId', true, 0]);
});
