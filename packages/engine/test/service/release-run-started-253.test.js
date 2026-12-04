// #253 (developer's own): every release run that starts takes back the mark of the version the Roadmap
// draws it by (areas/releases.js releaseRunStarted, called by startWorkflowRun): a named version and a
// release started without one ('(no version)', releases.js pendingName). The other marks stay.
const test = require('node:test');
const assert = require('node:assert/strict');
const roadmaps = require('../../domains/roadmap/roadmap');
const { makeService, roadmapProject, until } = require('./helpers');

const removed = (ws, p) => roadmaps.readRoadmap(ws.backlog, p.id).removedReleases || [];
const stopReleases = async (api) => {
  for (const r of api['runs:active']()) api['run:stop']({ runId: r.runId });
  await until(() => !api['runs:active']().length);
};

test('#253 a release run that starts takes back its version\'s mark, named or "(no version)", and leaves the others', async (t) => {
  const { service, api } = makeService(t);
  const ws = service.workspace();
  const p = await roadmapProject(api, ws, t, [1], 'release-run-started');
  roadmaps.updateRoadmap(ws.backlog, p.id, (r) => ({ ...r, removedReleases: ['2.0.0', '(no version)', '3.0.0'] }));

  await api['releases:start']({ projectId: p.id, version: '2.0.0', simulated: true });
  assert.deepEqual(removed(ws, p), ['(no version)', '3.0.0']);
  await stopReleases(api);

  await api['releases:start']({ projectId: p.id, simulated: true });
  assert.deepEqual(removed(ws, p), ['3.0.0']);
  await stopReleases(api);
});
