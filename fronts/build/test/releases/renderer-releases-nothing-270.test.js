// #270 nothing to release (owner, 2026-12-04): right after a release, with no commit on the main since its tag and
// no issue, the Releases screen (fronts/build/views/releases/releases.js) says "Nothing to release since vX" in
// place of the readiness list and disables Run checks and Regenerate, saying why. A commit since the tag, an
// issue, or a git that cannot tell (ahead null) keep the screen as before.
// The page is the real one (test/renderer-app-harness.js); its data ./releases-overview-stub.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');
const { overviewOf } = require('../releases-overview-stub');

const SHIPPED = [{ version: 'v1.7.0', tag: 'v1.7.0', date: '2026-12-04T16:47:00.000Z', issues: [{ number: 270, title: 'Releases' }], runs: 1, cost: 1, status: 'shipped' }];
const EMPTY = { projectId: 'p1', releases: SHIPPED, next: { issues: [], commits: 0, runs: [], notes: '' } };

async function screen(list, ahead) {
  const api = { listReleases: async () => list, releasesOverview: async () => overviewOf(list, ahead), startRelease: async () => { throw new Error('no release may start'); } };
  const app = loadApp({ api });
  await app.boot();
  app.sandbox.CurrentProject.get = () => 'p1';
  app.run("showView('releases')");
  await app.settle(20);
  return { app, html: String(app.el('#rel-body').innerHTML || '') };
}
const button = (html, action) => (new RegExp(`<button[^>]*data-rl-action="${action}"[^>]*>`).exec(html) || [''])[0];

test('#270 no commit since the last tag and no issue: "Nothing to release since v1.7.0", Run checks and Regenerate disabled with the reason', async () => {
  const { html } = await screen(EMPTY, 0);
  assert.match(html, /data-testid="rl-nothing"/);
  assert.match(html, /Nothing to release since v1\.7\.0/);
  assert.doesNotMatch(html, /class="rl-checks"/, 'no readiness list of 0 of 0');
  for (const action of ['run-checks', 'regenerate-notes']) {
    const b = button(html, action);
    assert.match(b, /\sdisabled\b/, `${action} disabled`);
    assert.match(b, /title="Nothing to release since v1\.7\.0: no commit since its tag"/, `${action} says why`);
  }
});

test('#270 a commit since the tag, an issue, or an unknown count: the readiness list and the actions as before', async () => {
  for (const [list, ahead] of [[EMPTY, 3], [{ ...EMPTY, next: { ...EMPTY.next, issues: [{ number: 15, title: 'Refund' }] } }, 0], [EMPTY, null]]) {
    const { html } = await screen(list, ahead);
    assert.doesNotMatch(html, /data-testid="rl-nothing"/);
    assert.match(html, /class="rl-checks"/);
    assert.doesNotMatch(button(html, 'run-checks'), /\sdisabled\b/);
  }
});
