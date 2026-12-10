// #179: characterization tests pinned before the run module is split into a kernel (loading, transitions,
// sessions, turns, gates) and the steps above it, and before the service is split by feature. They go through
// the whole service composition and its channels, seams the split keeps: `run:start` (a simulated run),
// `approval:resolve`, `run:stop`, `runs:list` and the `run:event` stream. They never reach engine/workflow.js,
// engine/run/* or the service's areas directly.
// Mock token counts are random: only what the engine decides is pinned (steps, visits, outputs, statuses).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { makeService } = require('./helpers');

const LIMIT = { timeout: 60000 };
const next = (goto) => [{ when: 'true', goto }];
const SIMULATED = (step) => `# Simulated document\n\nDone. (simulated response by a for step "${step}")\n\n## Summary\n\n- First point\n- Second point\n`;

function workflow(steps) {
  return {
    apiVersion: 'craftorio/v1', kind: 'Workflow', metadata: { name: 'kernel-179' },
    inputs: { task: { type: 'string', default: '' } },
    agents: { a: { provider: 'claude', model: 'm', session: 'ephemeral' } },
    steps,
  };
}

// Starts a simulated run of `steps` through `run:start`; each gate gets the next of `answers` through
// `approval:resolve` (or, for the answer STOP, the run is stopped through `run:stop`). Resolves once it finished.
const STOP = Symbol('stop');
async function runThroughService(t, steps, answers = []) {
  const { service, api } = makeService(t);
  fs.writeFileSync(path.join(service.workspace().workflows, 'kernel-179.yaml'), JSON.stringify(workflow(steps)));
  const events = [];
  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });
  service.events.on('run:event', (ev) => {
    events.push(ev);
    if (ev.type === 'approval.requested') {
      const answer = answers.shift();
      setImmediate(() => {
        if (answer === STOP) api['run:stop']({ runId: ev.run_id });
        else api['approval:resolve']({ runId: ev.run_id, id: ev.approval_id, answer });
      });
    }
    if (ev.type === 'workflow.finished') resolveDone();
  });
  const { runId } = await api['run:start']({ file: 'kernel-179.yaml', inputs: { task: 'pin' }, mock: true });
  await done;
  const mine = events.filter((e) => e.run_id === runId);
  const finished = mine.find((e) => e.type === 'workflow.finished');
  const { runs } = await api['runs:list']({ ids: [runId] });
  return {
    mine,
    path: mine.filter((e) => e.type === 'step.started').map((e) => `${e.step_id}#${e.visit}:${e.step_type}`),
    transitions: mine.filter((e) => e.type === 'step.transition').map((e) => `${e.from}->${e.to} (${e.when})`),
    outputs: (id) => mine.filter((e) => e.type === 'step.finished' && e.step_id === id).map((e) => e.output),
    prompts: mine.filter((e) => e.type === 'session.message_sent').map((e) => e.prompt),
    status: finished?.status,
    error: finished?.error ?? null,
    visits: finished?.summary?.steps ? Object.fromEntries(Object.entries(finished.summary.steps).map(([k, v]) => [k, v.visits])) : null,
    row: runs[0],
  };
}

async function startError(t, steps) {
  const { service, api } = makeService(t);
  fs.writeFileSync(path.join(service.workspace().workflows, 'kernel-179.yaml'), JSON.stringify(workflow(steps)));
  try {
    await api['run:start']({ file: 'kernel-179.yaml', inputs: {}, mock: true });
  } catch (e) {
    return { message: e.message, runs: (await api['runs:list']()).runs.length };
  }
  return null;
}

const AGENT_THEN_GATE = [
  { id: 'write', type: 'agent', agent: 'a', prompt: 'Do {{ inputs.task }}', transitions: next('gate') },
  { id: 'gate', type: 'human_approval', message: 'OK?', transitions: [{ when: 'approved', goto: 'end' }, { when: 'true', goto: 'write' }] },
];

test('#179 a simulated run goes agent → gate → end, renders the prompt and lists the run', LIMIT, async (t) => {
  const run = await runThroughService(t, AGENT_THEN_GATE, [true]);
  assert.deepEqual(run.path, ['write#1:agent', 'gate#1:human_approval']);
  assert.deepEqual(run.transitions, ['write->gate (true)', 'gate->end (approved)']);
  // on Windows the agent's prompt also starts with the note on reading UTF-8 files (#353)
  const prompts = run.prompts.map((p) => p.replace(/^<system>\n- Files are UTF-8[^\n]*\n<\/system>\n\n/, ''));
  assert.deepEqual(prompts, ['[Language] English: prose, issues, PRs and commits.\n\nDo pin']);
  assert.deepEqual(run.outputs('write'), [{ text: SIMULATED('write') }]);
  assert.deepEqual(run.outputs('gate'), [{ approved: true, feedback: '' }]);
  assert.equal(run.status, 'success');
  assert.equal(run.error, null);

  const started = run.mine.find((e) => e.type === 'workflow.started');
  assert.deepEqual(started.steps, [{ id: 'write', type: 'agent', agent: 'a' }, { id: 'gate', type: 'human_approval', agent: null }]);
  assert.deepEqual(started.display, { agents: { a: 'A' }, steps: { write: 'Write', gate: 'Gate' } });

  const gate = run.mine.find((e) => e.type === 'approval.requested');
  assert.equal(gate.approval_id, 'a1');
  assert.equal(gate.message, 'OK?');
  assert.deepEqual(gate.shape.options, [
    { id: 'approve', label: 'Approve', consequence: 'the run ends.' },
    { id: 'reject', label: 'Reject', consequence: 'the run goes on at the step write.' },
  ]);
  const resolved = run.mine.find((e) => e.type === 'approval.resolved');
  assert.deepEqual([resolved.approved, resolved.by], [true, 'user']);

  const row = run.row;
  assert.deepEqual(
    [row.workflow, row.file, row.status, row.mock, row.task, row.title, row.error, row.costUsd, row.artifactCount],
    ['kernel-179', 'kernel-179.yaml', 'success', true, 'pin', 'pin', null, 0, 1],
  );
  assert.deepEqual(row.progress.map((p) => [p.step, p.visit, p.type, p.status]), [['write', 1, 'agent', 'done'], ['gate', 1, 'human_approval', 'done']]);
  assert.deepEqual(row.sessions.map((s) => [s.id, s.agent, s.provider, s.status, s.turns]), [
    ['orchestrator', 'orchestrator', 'engine', 'success', 0],
    ['s1', 'a', 'mock', 'success', 1],
  ]);
  assert.deepEqual(row.passedGates, []);
});

test('#179 a rejected gate follows its fallback transition and the step is visited again', LIMIT, async (t) => {
  const run = await runThroughService(t, AGENT_THEN_GATE, [false, true]);
  assert.deepEqual(run.path, ['write#1:agent', 'gate#1:human_approval', 'write#2:agent', 'gate#2:human_approval']);
  assert.deepEqual(run.transitions, ['write->gate (true)', 'gate->write (true)', 'write->gate (true)', 'gate->end (approved)']);
  assert.deepEqual(run.outputs('gate'), [{ approved: false, feedback: '' }, { approved: true, feedback: '' }]);
  assert.deepEqual(run.mine.filter((e) => e.type === 'approval.requested').map((e) => e.approval_id), ['a1', 'a2']);
  assert.deepEqual(run.visits, { write: 2, gate: 2 });
  assert.equal(run.status, 'success');
  assert.deepEqual(run.row.progress.map((p) => `${p.step}#${p.visit}`), ['write#1', 'gate#1', 'write#2', 'gate#2']);
});

test('#179 a run stopped at a gate ends without passing the gate', LIMIT, async (t) => {
  const run = await runThroughService(t, AGENT_THEN_GATE, [STOP]);
  assert.deepEqual(run.path, ['write#1:agent', 'gate#1:human_approval']);
  assert.deepEqual(run.transitions, ['write->gate (true)']);
  assert.deepEqual(run.outputs('gate'), []);
  assert.deepEqual([run.status, run.row.status, run.error], ['cancelled', 'cancelled', 'Cancelled']);
});

// Pinned as it is today: a step whose type is unknown but which names an agent runs as an agent turn.
test('#179 a step of an unknown type that names an agent runs as an agent turn', LIMIT, async (t) => {
  const run = await runThroughService(t, [{ id: 'x', type: 'nope', agent: 'a', transitions: next('end') }]);
  assert.deepEqual(run.path, ['x#1:nope']);
  assert.deepEqual(run.outputs('x'), [{ text: SIMULATED('x') }]);
  assert.equal(run.status, 'success');
});

// Pinned as it is today: two steps with the same id load; the run starts at the first one.
test('#179 a workflow with two steps of the same id starts and runs the first one', LIMIT, async (t) => {
  const run = await runThroughService(t, [
    { id: 'x', type: 'agent', agent: 'a', prompt: 'p', transitions: next('end') },
    { id: 'x', type: 'agent', agent: 'a', prompt: 'p' },
  ]);
  assert.deepEqual(run.path, ['x#1:agent']);
  assert.equal(run.status, 'success');
});

test('#179 run:start refuses a workflow the loader rejects, and no run is recorded', LIMIT, async (t) => {
  assert.deepEqual(await startError(t, []), { message: 'Workflow has no "steps".', runs: 0 });
  assert.deepEqual(
    await startError(t, [{ id: 'x', type: 'agent', agent: 'a', prompt: 'p', transitions: next('nowhere') }]),
    { message: 'Step "x" points to unknown step "nowhere".', runs: 0 },
  );
  assert.deepEqual(
    await startError(t, [{ id: 'x', type: 'nope', transitions: next('end') }]),
    { message: 'Step "x" references unknown agent "undefined".', runs: 0 },
  );
});
