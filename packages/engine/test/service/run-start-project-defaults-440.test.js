// #440: a run started without a projectId (the drawer's Start sent none) still gets the project's settings: the
// run:start channel (packages/engine/service/channels/runs.js → withProjectDefaults) derives the project from the
// run's folder input and applies its auto-merge and parameters, saying so in the run's log.
//
// Mock runs only (CRAFTORIO_SIMULATION_ONLY, the service helpers' scratch workspace): no real run, no real CLI.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeService, until } = require('./helpers');

const FIXTURE = `apiVersion: craftorio/v1
kind: Workflow
metadata:
  name: fixture-440
inputs:
  task: { type: string, default: "" }
  repo_path: { type: string, required: true }
  review_depth: { label: "Review depth", group: Review, type: string, enum: [quick, deep], default: quick, project: true }
agents:
  a: { provider: claude, model: m, session: ephemeral }
steps:
  - id: work
    agent: a
    prompt: "{{ inputs.task }} at {{ inputs.review_depth }}"
`;

// a project with Merge automático on and a parameter of the fixture's kind, as Settings saves them
async function projectWithSettings(t) {
  const { service, api } = makeService(t);
  fs.writeFileSync(path.join(service.workspace().workflows, 'fixture-440.yaml'), FIXTURE);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'run-440-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'Settings', folder });
  const file = path.join(service.workspace().projects, `${p.id}.json`);
  const record = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({
    ...record,
    autoMerge: { enabled: true, method: 'squash' },
    workflowKinds: { feature: { name: 'fixture-440', inputs: {} } },
    workflowInputs: { feature: { review_depth: 'deep' } },
  }, null, 2));
  return { service, api, p, folder };
}

async function runEvents(service, api, payload) {
  const events = [];
  const onEv = (ev) => events.push(ev);
  service.events.on('run:event', onEv);
  const { runId } = await api['run:start']({ file: 'fixture-440.yaml', mock: true, workspace: true, ...payload });
  await until(() => events.some((e) => e.run_id === runId && e.type === 'workflow.finished'));
  service.events.off('run:event', onEv);
  return events.filter((e) => e.run_id === runId);
}

const startedInputs = (events) => events.find((e) => e.type === 'workflow.started')?.inputs || {};
const logLines = (events) => events.filter((e) => e.type === 'log').map((e) => String(e.message || ''));

test('#440 a run started without projectId on a project\'s folder gets its auto-merge and parameters, and its log says so', async (t) => {
  const { service, api, folder } = await projectWithSettings(t);
  const events = await runEvents(service, api, { inputs: { task: 'Add retries', repo_path: folder } });
  const lines = logLines(events);
  assert.deepEqual(
    [lines.some((m) => /Project settings: auto-merge on/.test(m)), startedInputs(events).review_depth],
    [true, 'deep'],
    `log lines: ${lines.join(' | ')}`,
  );
});

test('#440 guard: run:start with no argument answers a named error, never a raw TypeError (the #333 sweep)', async (t) => {
  const { api } = makeService(t);
  const error = await Promise.resolve().then(() => api['run:start']()).then(() => null, (e) => e);
  assert.ok(error && !(error instanceof TypeError), String(error?.stack || error));
});

test('#440 guard: with projectId the run gets the project\'s auto-merge (unchanged)', async (t) => {
  const { service, api, p, folder } = await projectWithSettings(t);
  const events = await runEvents(service, api, { inputs: { task: 'Add retries', repo_path: folder }, projectId: p.id });
  assert.ok(logLines(events).some((m) => /Project settings: auto-merge on/.test(m)), `log lines: ${logLines(events).join(' | ')}`);
});
