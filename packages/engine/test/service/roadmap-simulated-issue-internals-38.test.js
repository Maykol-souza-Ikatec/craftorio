// #38 (developer's tests, review round 1): whatever planned it, a roadmap item on a simulated local issue never
// starts a real run (service/areas/roadmap.js dispatch refuses it: the item records the error, the roadmap pauses);
// a simulated start takes it. And a local issue's number is never given again once removed (the simulated ones
// cleared): a new issue never inherits a removed one's runs or roadmap stage (local-backlog.js lastNumber).
process.env.CRAFTORIO_MOCK_DELAY_SCALE ??= '0.05';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const local = require('../../domains/backlog/local-backlog');
const { allowRealRuns, gitRepo, makeService, until } = require('./helpers');

const cfgFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-38-')), 'config');
fs.writeFileSync(cfgFile, '');
process.env.GIT_CONFIG_GLOBAL = cfgFile;
process.env.GIT_CONFIG_NOSYSTEM = '1';

const WORKFLOW = `apiVersion: craftorio/v1
kind: Workflow
metadata:
  name: fixture-gate
inputs:
  task: { type: string, default: "" }
  project_path: { type: string, required: true }
agents: {}
steps:
  - id: wait
    type: human_approval
    message: "Go?"
    transitions:
      - when: "approved"
        goto: end
      - when: "rejected"
        goto: end
`;

async function setup(t) {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'fixture-gate.yaml'), WORKFLOW);
  const repo = gitRepo(t);
  const p = await api['projects:create']({ name: 'field notes', folder: repo.dir });
  return { service, api, ws, p };
}

test('#38 a real start of a roadmap item on a simulated local issue is refused: the item records why, no run starts', async (t) => {
  const f = await setup(t);
  const issue = local.createLocalIssue(f.ws.backlog, f.p.id, { title: 'Export runs as CSV', simulated: true });
  await f.api['roadmap:save']({ projectId: f.p.id, stages: [{ items: [{ workflow: 'fixture-gate.yaml', number: issue.number, local: true, mock: false }] }] });
  allowRealRuns(t, f.api);
  try { await f.api['roadmap:start']({ projectId: f.p.id, simulated: false }); } catch { /* a refusal at the start is fine too */ }
  await until(() => f.api['roadmap:get']({ projectId: f.p.id })?.stages?.[0]?.items?.[0]?.error);
  const item = f.api['roadmap:get']({ projectId: f.p.id }).stages[0].items[0];
  assert.match(item.error, /simulated issue/);
  assert.equal(item.runId || null, null);
});

test('#38 local-backlog simulatedRefusal names the simulated issues only', () => {
  const label = (i) => `L-${i.number}`;
  assert.equal(local.simulatedRefusal([{ number: 1 }], label), null);
  assert.match(local.simulatedRefusal([{ number: 1, simulated: true }, { number: 2 }], label), /^L-1 is a simulated issue/);
  assert.match(local.simulatedRefusal([{ number: 1, simulated: true }, { number: 2, simulated: true }], label), /^L-1, L-2 are simulated issues/);
});

test('#38 a number freed by clearing the simulated issues is never given to a new local issue', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'local-38-numbers-'));
  try {
    const first = local.createLocalIssue(dir, 'p', { title: 'Simulated one', simulated: true });
    assert.deepEqual(local.clearSimulatedIssues(dir, 'p'), [first.number]);
    const next = local.createLocalIssue(dir, 'p', { title: 'A real one' });
    assert.equal(next.number, first.number + 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
