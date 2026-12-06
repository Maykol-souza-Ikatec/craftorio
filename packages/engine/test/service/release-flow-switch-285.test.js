// #285: the release flow switch ("change to release candidates" on the Releases screen / Project Settings): the run it
// starts and the project's release flow once that run merged. Acceptance tests written before the code: the module
// (packages/engine/domains/releases/release-flow-templates.js) is required inside each test.
// Contract assumed by these tests (pure functions, the service calls them):
// - releaseFlowSwitchRun(project, flow, { base = 'main' } = {}) → the request the service passes to
//   ctx.startWorkflowRun, shaped as the other areas' (releases.js startRelease, local-push.js):
//   { file: 'ci.yaml', projectId: project.id, inputs: { task, template: flow, repo_path: project.folder, base_branch: base } },
//   the task a sentence naming the flow. An unknown flow throws.
// - projectAfterFlowSwitch(project, flow) → a new project whose `release` workflow entry has `variant: flow` (so
//   release-overview.js flowOf reads the new flow); the other workflow entries and the entry's other keys untouched;
//   the given project not mutated; a project with no release entry gets { name: 'release', variant: flow }.
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../../domains/releases/release-flow-templates');
const { flowOf } = require('../../domains/releases/release-overview');

const project = () => ({
  id: 'p-285', name: 'Demo', folder: '/repos/demo',
  workflows: [
    { name: 'feature', variant: 'local-e2e' },
    { name: 'release', variant: 'milestone', origin: 'bundled' },
  ],
});

test('#285 the switch starts ci.yaml with the flow\'s template on the project\'s repository', () => {
  const { releaseFlowSwitchRun } = load();
  const req = releaseFlowSwitchRun(project(), 'rc-stable');
  assert.equal(req.file, 'ci.yaml');
  assert.equal(req.projectId, 'p-285');
  assert.equal(req.inputs.template, 'rc-stable');
  assert.equal(req.inputs.repo_path, '/repos/demo');
  assert.equal(req.inputs.base_branch, 'main');
  assert.equal(typeof req.inputs.task, 'string');
  assert.ok(req.inputs.task.includes('rc-stable'), req.inputs.task);
});

test('#285 the switch run takes the base branch it is given', () => {
  const { releaseFlowSwitchRun } = load();
  assert.equal(releaseFlowSwitchRun(project(), 'train', { base: 'develop' }).inputs.base_branch, 'develop');
});

test('#285 the switch refuses a flow Craftorio does not know', () => {
  const { releaseFlowSwitchRun } = load();
  assert.throws(() => releaseFlowSwitchRun(project(), 'weekly'));
});

test('#285 after the merge the project\'s release flow is the new one; the other workflows and the given project are untouched', () => {
  const { projectAfterFlowSwitch } = load();
  const before = project();
  const snapshot = JSON.stringify(before);
  const after = projectAfterFlowSwitch(before, 'rc-stable');
  assert.equal(flowOf(after), 'rc_stable');
  assert.equal(JSON.stringify(before), snapshot, 'the given project is not mutated');
  assert.equal(flowOf(before), 'milestone');
  const feature = after.workflows.find((w) => w.name === 'feature');
  assert.equal(feature.variant, 'local-e2e');
  const release = after.workflows.find((w) => w.name === 'release');
  assert.equal(release.origin, 'bundled');
  assert.equal(after.workflows.length, 2);
  assert.equal(after.id, 'p-285');
});

test('#285 a project with no release entry gets one with the new flow', () => {
  const { projectAfterFlowSwitch } = load();
  const after = projectAfterFlowSwitch({ id: 'p-2', folder: '/repos/two', workflows: [{ name: 'feature' }] }, 'per-merge');
  assert.equal(flowOf(after), 'per_merge');
  assert.equal(after.workflows.length, 2);
  const none = projectAfterFlowSwitch({ id: 'p-3', folder: '/repos/three' }, 'train');
  assert.equal(flowOf(none), 'train');
});

// ---- review round: the service's afterFlowSwitch (packages/engine/service/areas/releases.js), called when a run ends ----
// A ci.yaml run with a template that succeeded and merged its pull request (events.jsonl: pr.merge merged) makes the
// project's release flow the template's; a simulated run, a run with no template, a failed run or one whose pull
// request was not merged leaves the project as it was.
const fs = require('fs');
const os = require('os');
const path = require('path');

function switchSetup(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'svc-flow285-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const ws = { root, releases: path.join(root, 'releases'), backlog: path.join(root, 'backlog'), runs: path.join(root, 'runs'), projects: path.join(root, 'projects'), discovery: path.join(root, 'discovery') };
  for (const d of Object.values(ws)) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(ws.projects, 'p1.json'), JSON.stringify({ name: 'demo', folder: root, workflows: [{ name: 'feature' }, { name: 'release', variant: 'milestone' }] }));
  const notices = [];
  const svc = require('../../service/areas/releases')({ ws, active: new Map(), notify: (n) => notices.push(n) });
  const runOf = (runId, { merged = true, ...extra } = {}) => {
    fs.mkdirSync(path.join(ws.runs, runId), { recursive: true });
    const events = merged ? `${JSON.stringify({ type: 'pr.merge', merged: true })}\n` : `${JSON.stringify({ type: 'step.completed', step: 'ci' })}\n`;
    fs.writeFileSync(path.join(ws.runs, runId, 'events.jsonl'), events);
    return { runId, file: 'ci.yaml', projectId: 'p1', inputs: { template: 'rc-stable' }, ...extra };
  };
  const flow = () => flowOf(JSON.parse(fs.readFileSync(path.join(ws.projects, 'p1.json'), 'utf8')));
  return { svc, runOf, flow, notices };
}
const success = { summary: { status: 'success' } };

test('#285 a ci run with a template that succeeded and merged its pull request switches the project\'s release flow', async (t) => {
  const { svc, runOf, flow, notices } = switchSetup(t);
  assert.equal(flow(), 'milestone');
  await svc.afterFlowSwitch(runOf('run-1'), success);
  assert.equal(flow(), 'rc_stable');
  assert.equal(notices.length, 1);
});

test('#285 a simulated run, a run with no template, a failed run or an unmerged pull request leave the release flow', async (t) => {
  const { svc, runOf, flow } = switchSetup(t);
  await svc.afterFlowSwitch(runOf('run-mock', { mock: true }), success);
  await svc.afterFlowSwitch(runOf('run-none', { inputs: { template: '' } }), success);
  await svc.afterFlowSwitch(runOf('run-failed'), { summary: { status: 'failed' } });
  await svc.afterFlowSwitch(runOf('run-open', { merged: false }), success);
  await svc.afterFlowSwitch(runOf('run-fix', { file: 'fix.yaml' }), success);
  await svc.afterFlowSwitch(runOf('run-weekly', { inputs: { template: 'weekly' } }), success);
  assert.equal(flow(), 'milestone');
});
