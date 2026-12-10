// #440: the drawer's Start (packages/ui-kit/start-drawer.js sendStart) names the chosen project in api.startRun, so the
// engine applies the project's settings (auto-merge, parameters) to the run. On the real page
// (renderer-app-harness.js: a fake DOM, the markup read as a string).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('../renderer-app-harness');

const FILE = 'fixture.yaml';
const WORKFLOW = { file: FILE, name: 'Fixture', steps: [], inputs: { task: { type: 'string', required: true }, repo_path: { type: 'string', required: true } } };
const PROJECT = { id: 'p1', name: 'Shop', folder: 'C:/p/shop', exists: true, autoMerge: { enabled: true, method: 'squash' } };

test('#440 a drawer start on a project sends its projectId to api.startRun', async () => {
  const app = loadApp({
    api: {
      getSettings: async () => ({ setupDone: true }),
      setSettings: async (s) => ({ setupDone: true, ...s }),
      listWorkflows: async () => [WORKFLOW],
      listProjects: async () => [PROJECT],
      startRun: async () => ({ runId: 'r-440' }),
    },
  });
  await app.boot();
  await app.run(`openDrawer({ workflow: '${FILE}', project: 'p1' })`);
  await app.settle(10);
  await app.click('#btn-start');
  await app.settle(10);
  const calls = app.callsTo('startRun');
  assert.equal(calls.length, 1, 'Start reached api.startRun');
  assert.equal(calls[0][0].projectId, 'p1', JSON.stringify(calls[0][0]));
});
