// #267: a run started for a project takes the project's own workflow parameters of its kind (Settings › "Parâmetros do
// workflow", saved as `workflowInputs` on the project record) for the inputs the run was not given, and its log says
// which project values it took. Acceptance tests written before the code.
//
// Seam: the run:start channel (packages/engine/service/channels/runs.js → withProjectDefaults), mock runs only
// (CRAFTORIO_SIMULATION_ONLY, the service helpers' scratch workspace): no real run, no real CLI.
// Contract assumed here:
// - the kind of a run's workflow is the kind whose project workflow (projects.workflowForKind) is that file
//   (here `workflowKinds.feature = fixture-267`);
// - withProjectDefaults puts `project.workflowInputs[kind][input]` on every `project: true` input the run left
//   empty (precedence: workflow → repository kinds → this project → the run: a value the run was given wins);
// - the run's log has a `log` event (after workflow.started) whose message names each project value taken as
//   its input and value (e.g. "Project settings: review_depth=deep").
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeService, until } = require('./helpers');

const FIXTURE = `apiVersion: craftorio/v1
kind: Workflow
metadata:
  name: fixture-267
inputs:
  task: { type: string, default: "" }
  review_depth: { label: "Review depth", group: Review, type: string, enum: [quick, deep], default: quick, project: true }
agents:
  a: { provider: claude, model: m, session: ephemeral }
steps:
  - id: work
    agent: a
    prompt: "{{ inputs.task }} at {{ inputs.review_depth }}"
`;

async function projectWithParams(t, workflowInputs) {
  const { service, api } = makeService(t);
  fs.writeFileSync(path.join(service.workspace().workflows, 'fixture-267.yaml'), FIXTURE);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'run-267-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'Params', folder });
  // the record as Settings saves it (written directly: this file tests the run start, not the save's cleaning)
  const file = path.join(service.workspace().projects, `${p.id}.json`);
  const record = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...record, workflowKinds: { feature: { name: 'fixture-267', inputs: {} } }, workflowInputs }, null, 2));
  return { service, api, p };
}

// starts a mock run of the fixture and resolves with its events once it finished
async function runEvents(service, api, projectId, inputs) {
  const events = [];
  const onEv = (ev) => events.push(ev);
  service.events.on('run:event', onEv);
  const { runId } = await api['run:start']({ file: 'fixture-267.yaml', inputs, mock: true, projectId, workspace: true });
  await until(() => events.some((e) => e.run_id === runId && e.type === 'workflow.finished'));
  service.events.off('run:event', onEv);
  return events.filter((e) => e.run_id === runId);
}

const startedInputs = (events) => events.find((e) => e.type === 'workflow.started')?.inputs || {};
const logLines = (events) => events.filter((e) => e.type === 'log').map((e) => String(e.message || ''));

test('#267 a run that was not given a project parameter takes the project\'s value for its kind', async (t) => {
  const { service, api, p } = await projectWithParams(t, { feature: { review_depth: 'deep' } });
  const events = await runEvents(service, api, p.id, { task: 'Add retries' });
  assert.equal(startedInputs(events).review_depth, 'deep');
});

test('#267 the run\'s log says which project values it took', async (t) => {
  const { service, api, p } = await projectWithParams(t, { feature: { review_depth: 'deep' } });
  const events = await runEvents(service, api, p.id, { task: 'Add retries' });
  const said = logLines(events).filter((m) => /review_depth/.test(m) && /deep/.test(m));
  assert.equal(said.length, 1, `log lines: ${logLines(events).join(' | ')}`);
});

test('#267 guard: a value the run was given wins over the project\'s, and the log names no project value for it', async (t) => {
  const { service, api, p } = await projectWithParams(t, { feature: { review_depth: 'deep' } });
  const events = await runEvents(service, api, p.id, { task: 'Add retries', review_depth: 'quick' });
  assert.deepEqual([startedInputs(events).review_depth, logLines(events).some((m) => /review_depth\W+deep/.test(m))], ['quick', false]);
});

test('#267 guard: another kind\'s project values never reach the run (fix values on the feature workflow)', async (t) => {
  const { service, api, p } = await projectWithParams(t, { fix: { review_depth: 'deep' } });
  const events = await runEvents(service, api, p.id, { task: 'Add retries' });
  assert.equal(startedInputs(events).review_depth, 'quick');
});
