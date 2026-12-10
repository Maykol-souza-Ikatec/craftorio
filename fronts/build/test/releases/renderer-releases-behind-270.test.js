// #270 the local main behind origin (owner, 2026-12-04): when origin has commits the local main has not, the
// Releases screen (fronts/build/views/releases/releases.js) lists "The local main is N commits behind the origin"
// in "Ready to ship?" and disables Run checks, saying to update first (a release from there is refused at Ship).
// The page is the real one (test/renderer-app-harness.js); its data ./releases-overview-stub.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');
const { overviewOf } = require('../releases-overview-stub');

const SHIPPED = [{ version: 'v1.8.0', tag: 'v1.8.0', date: '2026-12-04T18:45:00.000Z', issues: [], runs: 1, cost: 1, status: 'shipped' }];
const list = (behind) => ({ projectId: 'p1', releases: SHIPPED, next: { issues: [{ number: 15, title: 'Refund' }], commits: 2, behind, runs: [], notes: '' } });

async function screen(behind) {
  const api = { listReleases: async () => list(behind), releasesOverview: async () => overviewOf(list(behind), 3), startRelease: async () => { throw new Error('no release may start'); } };
  const app = loadApp({ api });
  await app.boot();
  app.sandbox.CurrentProject.get = () => 'p1';
  app.run("showView('releases')");
  await app.settle(20);
  return String(app.el('#rel-body').innerHTML || '');
}
const runChecks = (html) => (/<button[^>]*data-rl-action="run-checks"[^>]*>/.exec(html) || [''])[0];

test('#270 the local main 3 commits behind origin: the readiness says so and Run checks is disabled with the reason', async () => {
  const html = await screen(3);
  assert.match(html, /The local main is 3 commits behind the origin/);
  assert.match(runChecks(html), /\sdisabled\b/);
  assert.match(runChecks(html), /title="The local main is 3 commits behind the origin: update it first \(Backlog › Update\)"/);
});

test('#270 a local main not behind origin: no such line, Run checks enabled', async () => {
  const html = await screen(0);
  assert.doesNotMatch(html, /behind the origin/);
  assert.doesNotMatch(runChecks(html), /\sdisabled\b/);
});
