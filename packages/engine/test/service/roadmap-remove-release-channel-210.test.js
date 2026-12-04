// #210 through the service: roadmap:remove-release drops a release entry (its cut line and block),
// records the edit Undo takes back (#281), keeps the version in `removedReleases` across later edits
// (roadmap:save) and the Undo, and refuses (400) a release whose run is alive. The pure rules are in
// test/roadmap/roadmap-remove-release-210.test.js and roadmap-removed-releases-210.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const roadmaps = require('../../domains/roadmap/roadmap');
const RoadmapModel = require('@craftorio/shared/roadmap-model');
const { ISSUE_WORKFLOW, makeService, roadmapProject, until } = require('./helpers');

const item = (number) => ({ workflow: 'fixture-issue.yaml', number, mock: true });
const order = (stages) => stages.map((s) => (s.kind === 'release' ? `release:${s.name}` : s.name));

// stages One, Release 1.0.0 (`status`, its run rel-run-210), Two
async function withRelease(t, name, status) {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue.yaml'), ISSUE_WORKFLOW);
  const p = await roadmapProject(api, ws, t, [1, 2], name);
  const first = await api['roadmap:save']({ projectId: p.id, stages: [{ name: 'One', items: [item(1)] }, { name: 'Two', items: [item(2)] }] });
  const [one, two] = first.roadmap.stages;
  const r = roadmaps.readRoadmap(ws.backlog, p.id);
  roadmaps.writeRoadmap(ws.backlog, p.id, { ...r, state: 'paused', stages: [one, { kind: 'release', id: 'rel-210', name: '1.0.0', items: [], status, runId: 'rel-run-210' }, two] });
  return { api, ws, p };
}

test('#210 roadmap:remove-release drops the release, keeps its version in removedReleases, and roadmap:undo puts the entry back', async (t) => {
  const { api, ws, p } = await withRelease(t, 'rm-release-undo', 'shipped');
  const out = await api['roadmap:remove-release']({ projectId: p.id, releaseId: 'rel-210' });
  assert.deepEqual(order(out.roadmap.stages), ['One', 'Two']);
  assert.match(String(out.edit?.label), /1\.0\.0/);
  assert.deepEqual(roadmaps.readRoadmap(ws.backlog, p.id).removedReleases, ['1.0.0']);

  const back = await api['roadmap:undo']({ projectId: p.id, editId: out.edit.id });
  assert.deepEqual(order(back.roadmap.stages), ['One', 'release:1.0.0', 'Two']);
  const entry = roadmaps.readRoadmap(ws.backlog, p.id).stages.find((s) => s.id === 'rel-210');
  assert.deepEqual([entry?.status, entry?.runId], ['shipped', 'rel-run-210']);
});

test('#210 a later roadmap edit (roadmap:save) keeps the removed release\'s mark', async (t) => {
  const { api, ws, p } = await withRelease(t, 'rm-release-save', 'failed');
  const out = await api['roadmap:remove-release']({ projectId: p.id, releaseId: 'rel-210' });
  const renamed = out.roadmap.stages.map((s, i) => (i === 0 ? { ...s, name: 'Renamed' } : s));
  await api['roadmap:save']({ projectId: p.id, stages: renamed, label: 'Renamed stage 1' });
  const r = roadmaps.readRoadmap(ws.backlog, p.id);
  assert.deepEqual([order(r.stages), r.removedReleases], [['Renamed', 'Two'], ['1.0.0']]);
});

test('#210 roadmap:remove-release refuses (400) a release whose run is alive in another app, and changes nothing', async (t) => {
  const { api, ws, p } = await withRelease(t, 'rm-release-running', 'running');
  // the run alive in another process of this host (as stray-resumed-worktree-406 does): a fresh owner.json
  const runDir = path.join(ws.runs, 'rel-run-210');
  fs.mkdirSync(runDir, { recursive: true });
  const now = new Date().toISOString();
  fs.writeFileSync(path.join(runDir, 'owner.json'), JSON.stringify({ pid: process.ppid, host: os.hostname(), started_at: now, heartbeat_at: now }));
  await assert.rejects(() => api['roadmap:remove-release']({ projectId: p.id, releaseId: 'rel-210' }), (e) => e.status === 400 && /running|stop/i.test(e.message));
  assert.deepEqual(order(roadmaps.readRoadmap(ws.backlog, p.id).stages), ['One', 'release:1.0.0', 'Two']);
});

test('#210 roadmap:remove-release refuses (400) an id that is no release', async (t) => {
  const { api, ws, p } = await withRelease(t, 'rm-release-none', 'held');
  await assert.rejects(() => api['roadmap:remove-release']({ projectId: p.id, releaseId: 'release-none' }), (e) => e.status === 400);
  assert.deepEqual(order(roadmaps.readRoadmap(ws.backlog, p.id).stages), ['One', 'release:1.0.0', 'Two']);
});

// #253: a release run that did not ship since the last release (failed, held, checking, waiting) draws a block on
// the Roadmap with no release entry in the stages; roadmap:remove-release takes it by `version`.
const RELEASE_RUN = '20261123-165134-9752910a';
// stages One, Two (no release entry) and the release run of 1.0.0 in the workspace: ended `failed` (its summary.json),
// or alive in another process of this host (no summary, a fresh owner.json)
async function withReleaseRun(t, name, { alive = false } = {}) {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  fs.writeFileSync(path.join(ws.workflows, 'fixture-issue.yaml'), ISSUE_WORKFLOW);
  const p = await roadmapProject(api, ws, t, [1, 2], name);
  await api['roadmap:save']({ projectId: p.id, stages: [{ name: 'One', items: [item(1)] }, { name: 'Two', items: [item(2)] }] });
  const runDir = path.join(ws.runs, RELEASE_RUN);
  fs.mkdirSync(runDir, { recursive: true });
  const startedAt = new Date(Date.now() - 60e3).toISOString();
  const inputs = { version: '1.0.0' };
  // the run's `file` (what tells a release run) is its first event's (domains/run/runs.js readRun)
  fs.writeFileSync(path.join(runDir, 'events.jsonl'), `${JSON.stringify({ seq: 1, type: 'workflow.started', ts: startedAt, run_id: RELEASE_RUN, workflow: 'Release', file: 'release.yaml', project_id: p.id, inputs, mock: true })}\n`);
  if (alive) {
    const now = new Date().toISOString();
    fs.writeFileSync(path.join(runDir, 'owner.json'), JSON.stringify({ pid: process.ppid, host: os.hostname(), started_at: now, heartbeat_at: now }));
  } else {
    fs.writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify({
      run_id: RELEASE_RUN, workflow: 'Release', project_id: p.id, mock: true, inputs, sessions: [], status: 'failed',
      started_at: startedAt, finished_at: new Date().toISOString(), cost_usd: 0,
    }));
  }
  return { api, ws, p, runDir };
}
// the releases the Roadmap knows from the screen's view (backlog:get through RoadmapModel.releaseView, All, no filter)
const viewReleases = (api, p) => { const view = api['backlog:get']({ projectId: p.id }); return RoadmapModel.releaseView(view.roadmap, view, '', true).list.map((r) => r.version); };
const removed = (ws, p) => roadmaps.readRoadmap(ws.backlog, p.id).removedReleases || [];

test('#253 roadmap:remove-release by version removes a failed release run\'s block (no entry): removedReleases has it, the stages stay, the run folder stays', async (t) => {
  const { api, ws, p, runDir } = await withReleaseRun(t, 'rm-release-version');
  assert.ok(viewReleases(api, p).includes('1.0.0'), 'the failed release run draws its block before the removal');
  const before = order(roadmaps.readRoadmap(ws.backlog, p.id).stages);
  const out = await api['roadmap:remove-release']({ projectId: p.id, version: '1.0.0' });
  const r = roadmaps.readRoadmap(ws.backlog, p.id);
  assert.deepEqual(r.removedReleases, ['1.0.0']);
  assert.deepEqual(order(r.stages), before);
  assert.deepEqual(order(r.stages), ['One', 'Two']);
  assert.match(String(out.edit?.label), /1\.0\.0/);
  assert.ok(fs.existsSync(runDir), 'the run folder stays (run history)');
  assert.equal(viewReleases(api, p).includes('1.0.0'), false);
});

test('#253 roadmap:undo takes back a removal by version', async (t) => {
  const { api, ws, p } = await withReleaseRun(t, 'rm-release-version-undo');
  const out = await api['roadmap:remove-release']({ projectId: p.id, version: '1.0.0' });
  assert.ok(out.edit?.id, 'the removal is recorded as an edit');
  await api['roadmap:undo']({ projectId: p.id, editId: out.edit.id });
  assert.equal(removed(ws, p).includes('1.0.0'), false);
  assert.equal(viewReleases(api, p).includes('1.0.0'), true, 'the block is drawn again');
});

test('#253 roadmap:remove-release by version refuses (400) a version whose release run is alive, and changes nothing', async (t) => {
  const { api, ws, p } = await withReleaseRun(t, 'rm-release-version-running', { alive: true });
  await assert.rejects(() => api['roadmap:remove-release']({ projectId: p.id, version: '1.0.0' }), (e) => e.status === 400 && /running|stop/i.test(e.message));
  assert.equal(removed(ws, p).includes('1.0.0'), false);
  assert.deepEqual(order(roadmaps.readRoadmap(ws.backlog, p.id).stages), ['One', 'Two']);
});

test('#253 after a removal by version, a new cut line of that version draws its block again (an entry wins over the mark)', async (t) => {
  const { api, ws, p } = await withReleaseRun(t, 'rm-release-version-cut');
  await api['roadmap:remove-release']({ projectId: p.id, version: '1.0.0' });
  const [one, two] = roadmaps.readRoadmap(ws.backlog, p.id).stages;
  await api['roadmap:save']({ projectId: p.id, stages: [{ ...one, release: { name: '1.0.0' } }, two], label: 'Cut 1.0.0 again' });
  assert.equal(viewReleases(api, p).includes('1.0.0'), true);
});

test('#253 roadmap:remove-release refuses (400) without a releaseId or a version', async (t) => {
  const { api, ws, p } = await withReleaseRun(t, 'rm-release-version-none');
  await assert.rejects(() => api['roadmap:remove-release']({ projectId: p.id }), (e) => e.status === 400);
  assert.deepEqual(removed(ws, p), []);
});

// #253 (review): the release runs started in this process (simulated) are stopped before the service closes
const stopRuns = async (api) => {
  for (const r of api['runs:active']()) api['run:stop']({ runId: r.runId });
  await until(() => !api['runs:active']().length);
};

test('#253 roadmap:remove-release refuses (400) a version the Roadmap does not draw, and records no mark', async (t) => {
  const { api, ws, p } = await withReleaseRun(t, 'rm-release-version-unknown');
  await assert.rejects(() => api['roadmap:remove-release']({ projectId: p.id, version: '9.9.9' }), (e) => e.status === 400 && /9\.9\.9/.test(e.message));
  assert.deepEqual(removed(ws, p), []);
  assert.deepEqual(order(roadmaps.readRoadmap(ws.backlog, p.id).stages), ['One', 'Two']);
});

test('#253 roadmap:remove-release by version refuses (400) a release run going in this app (checking or waiting at Ship)', async (t) => {
  const { api, ws, p } = await withReleaseRun(t, 'rm-release-version-active');
  t.after(() => stopRuns(api));
  await api['releases:start']({ projectId: p.id, version: '2.0.0', simulated: true });
  assert.equal(viewReleases(api, p).includes('2.0.0'), true, 'the release run going draws its block');
  await assert.rejects(() => api['roadmap:remove-release']({ projectId: p.id, version: '2.0.0' }), (e) => e.status === 400 && /running|stop/i.test(e.message));
  assert.equal(removed(ws, p).includes('2.0.0'), false);
});

test('#253 a resumed release run of a version removed from the roadmap draws its block again', async (t) => {
  const { api, ws, p } = await withReleaseRun(t, 'rm-release-version-resume');
  t.after(() => stopRuns(api));
  // a simulated release run of 3.0.0, stopped (on hold), then removed from the roadmap by its version
  await api['releases:start']({ projectId: p.id, version: '3.0.0', simulated: true });
  const runId = api['runs:active']()[0]?.runId;
  assert.ok(runId, 'the release run is going');
  await stopRuns(api);
  await api['roadmap:remove-release']({ projectId: p.id, version: '3.0.0' });
  assert.equal(viewReleases(api, p).includes('3.0.0'), false);
  await api['runs:resume']({ runId, step: 'version' });
  assert.equal(removed(ws, p).includes('3.0.0'), false, 'the resumed run takes back the mark');
  assert.equal(viewReleases(api, p).includes('3.0.0'), true);
});
