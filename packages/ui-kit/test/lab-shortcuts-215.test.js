// #215 shortcuts to lab screens while Developer mode is off (the default): Home leaves out the Inbox, Discovery and
// Ready stages and the production-error row, a link to a lab screen stays on Home with a toast that names the switch,
// and "Enrich in Documents" (writeDocForCard) never starts a run. Through the page (renderer-app-harness.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('./renderer-app-harness');

const api = (developerMode, extra = {}) => ({
  listProjects: async () => [{ id: 'p1', name: 'Demo', repo: 'o/r' }],
  getSettings: async () => ({ lastProject: 'p1', developerMode }),
  listDiscoveryCards: async () => [{ id: 'c1', column: 'inbox' }],
  listDiscoveryWaiting: async () => [{ id: 'c1', column: 'inbox', title: 'Idea', question: { author: 'oracle', text: 'Which?', ts: new Date().toISOString() } }],
  getBacklog: async () => ({ issues: [], epics: [], roadmap: { stages: [] } }),
  monitorState: async () => ({ groups: [{ fingerprint: 'f1', title: 'TypeError: x', count: 2, state: 'new' }] }),
  ...extra,
});

async function home(developerMode, extra) {
  const app = loadApp({ storage: { 'craftorio.currentProject': 'p1' }, api: api(developerMode, extra) });
  await app.boot();
  app.run("showView('dashboard')");
  await app.settle(30);
  return app;
}
const stages = (app) => [...String(app.el('#home-body').innerHTML).matchAll(/data-testid="home-flow-stage" data-stage="([a-z]+)"/g)].map((m) => m[1]);

test('Developer mode off: Home has no Inbox, Discovery or Ready stage, no question row and no error row', async () => {
  const app = await home(false);
  const body = String(app.el('#home-body').innerHTML);
  assert.ok(!stages(app).some((s) => ['inbox', 'discovery', 'ready'].includes(s)), stages(app).join());
  assert.doesNotMatch(body, /data-home-card=/);
  assert.doesNotMatch(body, /data-home-errors=/);
  assert.equal(app.run("ViewRegistry.available('inbox')"), false);
  assert.equal(app.run("ViewRegistry.available('backlog')"), true);
});

test('Developer mode on: the lab stages and rows come back', async () => {
  const app = await home(true);
  assert.ok(stages(app).includes('inbox'));
  assert.match(String(app.el('#home-body').innerHTML), /data-home-errors="f1"/);
});

test('Developer mode off: a link to a lab screen stays on Home and the toast names it a lab screen', async () => {
  const app = await home(false);
  app.run("showView('errors')");
  await app.settle();
  assert.equal(app.run('state.view'), 'dashboard');
  assert.match(text(app.el('#toast').innerHTML), /Developer mode/);
});

test('Developer mode off: Enrich in Documents starts no run', async () => {
  let started = 0;
  const app = await home(false, { startRun: async () => { started++; return { runId: 'r1' }; } });
  const out = await app.run("writeDocForCard({ projectId: 'p1', title: 'Spec', issue: { number: 1, title: 'Spec' } })");
  assert.equal(out, null);
  assert.equal(started, 0);
  assert.equal(app.run('state.view'), 'dashboard');
});
