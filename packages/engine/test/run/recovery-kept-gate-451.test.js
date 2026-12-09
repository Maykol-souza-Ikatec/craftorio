// #451 (developer's internals): the gate a recovery keeps open. run.recovered's `kept_gate` keeps that gate
// open in the reduction (a log written before #451 has none: its gates still close), so every later
// recovery keeps the same gate again; the gate clock runs on through it; a WorkflowRun rebuilt from such a
// log opens it again with its recorded id, message and requested_at, with no approval.requested.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { gateClockFromEvents, runStateFromEvents } = require('../../engine/run/resume');
const { WorkflowRun } = require('../../engine/workflow');

const H = 3600e3;
const T0 = Date.parse('2026-12-07T07:44:17Z');
const log = (entries) => entries.map(([at, type, fields = {}], i) => ({ seq: i + 1, type, ts: new Date(T0 + at).toISOString(), ...fields }));
const asked = (at, id) => [at, 'approval.requested', { approval_id: id, step_id: 'edit', message: 'Edit the document?', choices: null, feedback: null }];

// the run waited at `edit` (a1); the app was started twice since, each recovery keeping a1
const KEPT_TWICE = () => log([
  [0, 'workflow.started', { mock: true }], [0, 'step.started', { step_id: 'write', visit: 1 }], [H, 'step.finished', { step_id: 'write', visit: 1, output: { text: 'doc' } }],
  [H, 'step.started', { step_id: 'edit', visit: 1 }], asked(H, 'a1'),
  [5 * H, 'run.recovered', { step_id: 'edit', gate: true, kept_gate: 'a1', lost_turns: [] }],
  [9 * H, 'run.recovered', { step_id: 'edit', gate: true, kept_gate: 'a1', lost_turns: [] }],
]);

test('#451 run.recovered with kept_gate keeps that gate open in the reduction, through several recoveries', () => {
  const s = runStateFromEvents(KEPT_TWICE());
  assert.deepEqual(s.openGate, { step: 'edit', approval_id: 'a1' });
  assert.equal(s.nextStep, 'edit');
  assert.deepEqual(s.visits, { write: 1 }, 'the gate\'s visit is still the one its log started, unfinished');
});

test('#451 a log written before #451 (run.recovered without kept_gate) still closes the gates opened before it', () => {
  const s = runStateFromEvents(log([asked(H, 'a1'), [5 * H, 'run.recovered', { step_id: 'edit', gate: true }]]));
  assert.equal(s.openGate, null);
});

test('#451 the gate clock runs on through a recovery that kept the gate: one interval from its request', () => {
  const c = gateClockFromEvents(KEPT_TWICE());
  assert.equal(c.total, 0);
  assert.equal(c.since, T0 + H);
  assert.deepEqual(c.openGate, { step: 'edit', requestedAt: T0 + H });
});

const FIXTURE = `apiVersion: craftorio/v1
kind: Workflow
metadata: { name: fixture-kept-gate-451 }
agents:
  writer: { provider: claude, model: m, session: ephemeral }
steps:
  - id: write
    agent: writer
    prompt: "Write it."
  - id: edit
    type: human_approval
    message: "Edit the document?"
`;

test('#451 a run recovered again opens the kept gate with its recorded id and requested_at, and emits no approval.requested', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recovery-kept-gate-451-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'wf.yaml');
  fs.writeFileSync(file, FIXTURE);
  const run = new WorkflowRun({ file, inputs: {}, mock: true, runsDir: path.join(dir, 'runs'), skillsDirs: [], recover: { runId: 'r451', events: KEPT_TWICE(), worktree: null } });
  run.orchestrator = { id: 'orchestrator' };
  const emitted = [];
  run.on('event', (ev) => emitted.push(ev));
  run.startRecovered();

  const recovered = emitted.find((e) => e.type === 'run.recovered');
  assert.equal(recovered?.kept_gate, 'a1');
  assert.equal(emitted.some((e) => e.type === 'approval.requested'), false);
  const [gate] = run.pendingGates();
  assert.equal(gate?.approval_id, 'a1');
  assert.equal(gate?.message, 'Edit the document?');
  assert.equal(gate?.requested_at, new Date(T0 + H).toISOString(), 'it was asked when the log says');
  assert.equal(run.nApproval, 1, 'a later gate takes the next id (a2)');
  run.stop();
});
