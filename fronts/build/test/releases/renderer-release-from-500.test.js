// #500: the Releases screen shows the branch a release starts from before Run checks (rl-release-from: the
// overview's next.base, the project's default branch) and releases:start gets what the field holds, so a
// project that releases from another branch types it there. An empty field: the engine's default branch.
// The page is the real one (test/renderer-app-harness.js, as test/renderer-release-tag-314.test.js does).
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../roadmap-status-helpers');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');
const { buildOverview } = require('../../../../packages/engine/domains/releases/release-overview');

const LIST = {
  projectId: 'p1', candidates: [], run: null, line: null,
  releases: [{ version: '0.2.0', tag: 'v0.2.0', date: '2026-11-20T12:00:00.000Z', issues: [{ number: 100, title: 'Issue 100' }], runs: [], cost: 1 }],
  next: { issues: [{ number: 330, title: 'Fix the alert', labels: ['bug'] }], commits: 1, runs: [], notes: '' },
};

async function showReleases(base) {
  const overview = buildOverview({ list: LIST, now: Date.parse('2026-12-04T00:00:00.000Z'), base });
  const app = loadApp({ api: { listReleases: async () => LIST, releasesOverview: async () => overview, startRelease: async () => ({ runId: 'r1' }) } });
  await app.boot();
  app.run("showView('releases')");
  await app.settle(20);
  assert.equal(app.state().view, 'releases');
  return app;
}

const fromField = (app) => H.findEl(String(app.el('#rel-body').innerHTML), (e) => e.attrs['data-testid'] === 'rl-release-from');

// Run checks, simulated (no confirmation), with `typed` in the field as the page would hold it
async function runChecks(app, typed) {
  const input = app.el('#rel-from');
  input.value = typed;
  app.el('#rel-body').dispatchEvent({ type: 'input', target: input, currentTarget: app.el('#rel-body') });
  app.el('#rel-simulate').checked = true;
  await app.click('[data-rl-action="run-checks"]', { dataset: { rlAction: 'run-checks' }, within: ['#rel-body'] });
  await app.settle(20);
  return app.callsTo('startRelease');
}

test('#500 the Releases screen shows the default branch the release starts from before Run checks', async () => {
  const field = fromField(await showReleases('main'));
  assert.ok(field, 'a "Release from" field (data-testid="rl-release-from")');
  assert.equal(field.attrs.value, 'main');
});

test('#500 Run checks sends the branch in the field to releases:start', async () => {
  const app = await showReleases('main');
  assert.deepEqual((await runChecks(app, 'release/1.x')).map((args) => args[3]), ['release/1.x']);
});
