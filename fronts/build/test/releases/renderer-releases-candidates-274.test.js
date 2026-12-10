// #274 the release candidates on the Releases screen (fronts/build/views/releases/releases.js), as the owner's
// multiagent-orchestrator had them: ten, one with 20 issues, one on Hold. The newest three are cards, the older
// ones a compact list behind "Show 7 older candidates"; issues show as the first six and "+N"; the run is a short
// link naming its id in the title, never the raw id as text; Hold on each; Promote shown on the newest not on hold
// only (another one's in its "More actions" menu). The #489 test ids stay.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');
const { overviewOf } = require('../releases-overview-stub');

const SHIPPED = [{ version: 'v1.4.0', tag: 'v1.4.0', date: '2026-10-27T12:00:00.000Z', issues: [], runs: 1, cost: 1, status: 'shipped' }];
// newest first, as releases:list gives them; rc.10 (the newest) is on Hold, rc.4 carries 20 issues
const CANDIDATES = Array.from({ length: 10 }, (_, k) => {
  const n = 10 - k;
  return {
    tag: `v1.5.0-rc.${n}`, commit: `c${n}`.padEnd(40, '0'), date: new Date(Date.UTC(2026, 10, n)).toISOString(), runId: `2026110${k}-080023-36042d0${k}`,
    issues: (n === 4 ? Array.from({ length: 20 }, (_, i) => 100 + i) : [n]).map((number) => ({ number })), held: n === 10, stable: 'v1.5.0',
  };
});

async function screen() {
  const list = { releases: SHIPPED, candidates: CANDIDATES, next: { issues: [], commits: 1, runs: [], notes: '' } };
  const app = loadApp({ api: { listReleases: async () => list, releasesOverview: async () => overviewOf(list, 1) } });
  await app.boot();
  app.sandbox.CurrentProject.get = () => 'p1';
  app.run("showView('releases')");
  await app.settle(20);
  return { app, html: () => String(app.el('#rel-body').innerHTML || '') };
}
const blocks = (html) => html.split('data-testid="release-candidate"').slice(1);
const of = (html, tag) => blocks(html).find((b) => b.includes(`data-tag="${tag}"`)) || '';

test('#274 ten candidates: three cards, the rest behind "Show 7 older candidates"; Promote only on the newest not on hold', async () => {
  const { app, html } = await screen();
  assert.equal(blocks(html()).length, 3, 'the newest three as cards');
  assert.match(html(), /data-testid="rl-older-candidates-toggle"[^>]*>Show 7 older candidates</);
  const held = of(html(), 'v1.5.0-rc.10');
  const target = of(html(), 'v1.5.0-rc.9');
  assert.match(held, /Held/);
  assert.match(held.split('rl-rc-more')[0], /data-testid="hold-candidate"/, 'Hold on each');
  assert.doesNotMatch(held.split('<details')[0], /data-testid="promote-to-stable"/, 'the held one\'s Promote is in its menu');
  assert.match(target, /<button type="button" class="btn sm primary" data-testid="promote-to-stable"[^>]*data-tag="v1\.5\.0-rc\.9"/, 'Promote on the newest not on hold');
  assert.doesNotMatch(target, /<details/);
  assert.match(target, /data-testid="candidate-run"[^>]*title="Open the run 20261101-080023-36042d01">Run</, 'the run as a short link');
  assert.doesNotMatch(html(), />20261101-080023-36042d01</, 'never the raw run id as text');

  await app.click('[data-testid="rl-older-candidates-toggle"]', { attrs: { 'data-rl-rc-all': '' }, within: ['#rel-body'] });
  await app.settle(5);
  assert.equal(blocks(html()).length, 10, 'all ten once shown');
  const many = of(html(), 'v1.5.0-rc.4');
  assert.match(many, />#100 #101 #102 #103 #104 #105 <span class="muted">\+14<\/span>/, 'the first six issues and +14');
  assert.match(many, /title="#100 #101[^"]*#119"/, 'all of them in the title');
  assert.match(many, /<details class="rl-rc-more"><summary[^>]*aria-label="More actions"[\s\S]*data-testid="promote-to-stable"/);
  assert.match(html(), />Hide the older candidates</);
});
