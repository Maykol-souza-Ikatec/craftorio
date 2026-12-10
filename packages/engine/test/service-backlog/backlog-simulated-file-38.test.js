// #38 acceptance, written before the code: in simulation, a project with no remote gets its first issues.
// 1. A simulated issue workflow run (run.mock) on a project with no remote files its approved drafts into the local
//    backlog, marked `simulated: true`, and its `issues` output names them (so "Create and plan" plans them); on a
//    project with a repository it still files nothing (guard). Driven through the backlog area's fileRunLocally (what
//    runs.js afterRunFinished calls), as backlog-local-renumber-35.test.js does.
// 2. The simulated issues are cleared in one action, never planned for a real (non-mock) run, and never offered for
//    filing on the platform once a repository is added.
// Names the developer provides (the only new ones here):
// - the issue record's `simulated: true` (as answered by backlog:get);
// - createLocalIssue(dir, projectId, { title, simulated: true }) (local-backlog.js), used here to plant a simulated issue;
// - the channel 'backlog:clear-simulated' { projectId } (method clearSimulatedIssues): removes the simulated local
//   issues in one call.
// Every result is read back through 'backlog:get' / 'roadmap:get'.
process.env.CRAFTORIO_MOCK_DELAY_SCALE ??= '0.05';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const local = require('../../domains/backlog/local-backlog');
const { ISSUE_WORKFLOW, makeService } = require('../service/helpers');

const REPO = 'https://github.com/o/field-notes';

async function setup(t, name, { repo = null } = {}) {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), `service-simulated-38-${name}-`));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'field notes', folder });
  if (repo) await api['projects:update']({ id: p.id, patch: { repo } });
  return { service, api, ws, p };
}

const issuesOf = async (api, projectId) => (await api['backlog:get']({ projectId }))?.issues || [];
const titles = (issues) => issues.map((i) => i.title).sort();
function channel(api, name) {
  assert.equal(typeof api[name], 'function', `the service has the channel ${name}`);
  return api[name];
}

function area(service) {
  const events = new EventEmitter();
  return require('../../service/areas/backlog')({ ws: service.workspace(), events, backlogWatching: () => false });
}
const mockIssueRun = (projectId) => ({
  runId: 'r-38', projectId, mock: true, wf: { metadata: { name: 'issue' } },
  ctx: { steps: {
    analyze: { output: { complexity: { score: 2 }, grouping: 'alone' } },
    write: { output: { issues: [{ title: 'Export runs as CSV', body: 'The runs table cannot be exported.', labels: [] }] } },
    review: { output: { choice: 'create' } },
  } },
});

// ---- 1. a simulated issue run --------------------------------------------------------------------------

test('#38 a simulated issue run on a project with no remote files its draft into the local backlog, marked simulated', async (t) => {
  const { service, api, p } = await setup(t, 'mock-run');
  backlogEnd(area(service), p.id, {});
  const filed = (await issuesOf(api, p.id)).map((i) => [i.title, i.state, i.simulated === true]);
  assert.deepEqual(filed, [['Export runs as CSV', 'open', true]]);
});

test('#38 a simulated issue run on a project with no remote names the filed issue in its issues output', async (t) => {
  const { service, api, p } = await setup(t, 'mock-run-output');
  const ev = backlogEnd(area(service), p.id, {});
  const listed = (await issuesOf(api, p.id)).find((i) => i.title === 'Export runs as CSV');
  assert.equal(Number.isInteger(listed?.number), true, 'the Backlog lists the filed issue');
  assert.deepEqual((ev.outputs?.issues || []).map((i) => [i.number, i.title]), [[listed.number, 'Export runs as CSV']]);
});

test('#38 a simulated issue run on a project with a repository still files nothing (guard)', async (t) => {
  const { service, ws, p } = await setup(t, 'mock-run-repo', { repo: REPO });
  const ev = backlogEnd(area(service), p.id, {});
  assert.equal(ev.outputs?.issues ?? null, null);
  assert.equal(local.readLocalIssues(ws.backlog, p.id), null, 'no local issue file');
});

function backlogEnd(backlogArea, projectId, extra) {
  const ev = { status: 'success', ...extra };
  backlogArea.fileRunLocally(mockIssueRun(projectId), ev);
  return ev;
}

// ---- 2. what follows a simulated issue -----------------------------------------------------------------

test('#38 backlog:clear-simulated removes the simulated local issues in one action and keeps the regular ones', async (t) => {
  const { api, ws, p } = await setup(t, 'clear');
  local.createLocalIssue(ws.backlog, p.id, { title: 'Simulated one', simulated: true });
  local.createLocalIssue(ws.backlog, p.id, { title: 'Regular issue' });
  local.createLocalIssue(ws.backlog, p.id, { title: 'Simulated two', simulated: true });
  await channel(api, 'backlog:clear-simulated')({ projectId: p.id });
  assert.deepEqual(titles(await issuesOf(api, p.id)), ['Regular issue']);
});

const planned = async (api, projectId) => ((await api['roadmap:get']({ projectId }))?.stages || [])
  .flatMap((s) => s.items || []).flatMap((item) => (item.issues || [item]).map((i) => i.number));

test('#38 a real (non-mock) assignment never plans a simulated issue', async (t) => {
  const { api, ws, p } = await setup(t, 'assign-real');
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue.yaml'), ISSUE_WORKFLOW);
  const sim = local.createLocalIssue(ws.backlog, p.id, { title: 'Simulated issue', simulated: true });
  let error = '';
  try {
    await api['backlog:assign']({ projectId: p.id, numbers: [sim.number], workflow: 'fixture-issue.yaml', mock: false });
  } catch (e) { error = String(e?.message || e); }
  assert.notEqual(error, '', 'the real assignment of a simulated issue is refused');
  assert.deepEqual(await planned(api, p.id), []);
});

test('#38 a real (non-mock) assignment still plans a regular local issue (guard)', async (t) => {
  const { api, ws, p } = await setup(t, 'assign-real-regular');
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue.yaml'), ISSUE_WORKFLOW);
  const issue = local.createLocalIssue(ws.backlog, p.id, { title: 'Regular issue' });
  await api['backlog:assign']({ projectId: p.id, numbers: [issue.number], workflow: 'fixture-issue.yaml', mock: false });
  assert.deepEqual(await planned(api, p.id), [issue.number]);
});

test('#38 a simulated assignment plans a simulated issue (guard: Create and plan in simulation)', async (t) => {
  const { api, ws, p } = await setup(t, 'assign-mock');
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue.yaml'), ISSUE_WORKFLOW);
  const sim = local.createLocalIssue(ws.backlog, p.id, { title: 'Simulated issue', simulated: true });
  await api['backlog:assign']({ projectId: p.id, numbers: [sim.number], workflow: 'fixture-issue.yaml', mock: true });
  assert.deepEqual(await planned(api, p.id), [sim.number]);
});

test('#38 once a repository is added, backlog:file-local\'s preview leaves the simulated issue out', async (t) => {
  const { api, ws, p } = await setup(t, 'file-local');
  local.createLocalIssue(ws.backlog, p.id, { title: 'Regular issue' });
  local.createLocalIssue(ws.backlog, p.id, { title: 'Simulated issue', simulated: true });
  await api['projects:update']({ id: p.id, patch: { repo: REPO } });
  const out = await api['backlog:file-local']({ projectId: p.id, preview: true });
  assert.deepEqual((out?.issues || []).map((i) => i.title), ['Regular issue']);
});
