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
const { ISSUE_WORKFLOW, makeService, roadmapProject } = require('./helpers');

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
