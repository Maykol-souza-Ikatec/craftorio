// #274 the Releases screen (fronts/build/views/releases/releases.js) with a project's existing releases: an imported
// release says so (its source chip, "—" for runs and cost, no tests, its platform link, the owner's PRs it shipped),
// next to a Craftorio one as before; a fork's list is titled with its upstream, says it is read only, and Run checks
// is off saying why; a platform that could not be read is said; a long history shows a page at a time; Refresh asks
// releases:overview again with `refresh`.
// The page is the real one (test/renderer-app-harness.js); its data ./releases-overview-stub.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');
const { overviewOf } = require('../releases-overview-stub');

const imported = (tag, date, extra = {}) => ({ version: tag, tag, date, commit: `${tag}-sha`, source: 'imported', status: 'shipped', issues: [], runs: null, cost: null, tests: null, notes: '', ...extra });
const OWN = { version: 'v3.8.0', tag: 'v3.8.0', date: '2026-12-05T10:00:00.000Z', source: 'craftorio', issues: [{ number: 9, title: 'Nine' }], runs: ['r1'], cost: 2, tests: { unit: { status: 'pass', passed: 40 } }, notes: '# v3.8.0', status: 'shipped' };
const UPSTREAM = imported('v3.7.2', '2026-12-04T16:52:39.000Z', {
  url: 'https://github.com/akitaonrails/ai-memory/releases/tag/v3.7.2', title: 'Memory 3.7.2', notes: 'Fixes', upstream: 'akitaonrails/ai-memory',
  contributions: [{ number: 41, url: 'https://github.com/akitaonrails/ai-memory/pull/41', title: 'Faster search' }],
});
const NEXT = { issues: [], commits: 1, runs: [], notes: '' };

async function screen(list, extra = {}) {
  const asked = [];
  const api = {
    listReleases: async () => list,
    releasesOverview: async (...args) => { asked.push(args); return { ...overviewOf(list, 1), ...extra }; },
    startRelease: async () => { throw new Error('no release may start'); },
  };
  const app = loadApp({ api });
  await app.boot();
  app.sandbox.CurrentProject.get = () => 'p1';
  app.run("showView('releases')");
  await app.settle(20);
  return { app, asked, html: () => String(app.el('#rel-body').innerHTML || '') };
}
const card = (html, tag) => (new RegExp(`<article[^>]*data-release="${tag.replace(/\./g, '\\.')}"[\\s\\S]*?</article>`).exec(html) || [''])[0];
const button = (html, action) => (new RegExp(`<button[^>]*data-rl-action="${action}"[^>]*>`).exec(html) || [''])[0];

test('#274 an imported release next to a Craftorio one: its source, "—" for runs and cost, its platform link and the PRs it shipped', async () => {
  const { html } = await screen({ releases: [OWN, UPSTREAM], next: NEXT }, { platformLabel: 'GitHub' });
  const own = card(html(), 'v3.8.0');
  const imp = card(html(), 'v3.7.2');
  assert.match(own, /1 run · \$2\.00/, 'a Craftorio release keeps its runs and cost');
  assert.doesNotMatch(own, /data-testid="release-source"/);
  assert.match(imp, /data-testid="release-source" data-source="imported"/);
  assert.match(imp, /Runs — · cost —/, 'no runs nor cost: "—", never $0.00');
  assert.doesNotMatch(imp, /\$0\.00/);
  assert.match(imp, /<a class="btn sm" data-testid="release-platform-link" href="https:\/\/github\.com\/akitaonrails\/ai-memory\/releases\/tag\/v3\.7\.2" target="_blank" rel="noopener">View on GitHub<\/a>/);
  assert.match(imp, /Memory 3\.7\.2/);
  assert.match(imp, /data-testid="release-contributions"[\s\S]*#41<\/a> Faster search/);
  assert.match(imp, /data-testid="release-show-map"/, 'the city still opens at its tag');
});

test('#274 a fork: "Releases of akitaonrails/ai-memory", read only, Run checks off saying why', async () => {
  const { html } = await screen({ releases: [UPSTREAM], next: NEXT }, { upstream: { repo: 'akitaonrails/ai-memory', url: 'https://github.com/akitaonrails/ai-memory' } });
  assert.match(html(), /data-testid="rl-shipped-title">Releases of akitaonrails\/ai-memory</);
  assert.match(html(), /data-testid="rl-upstream-hint">Read only: this project is a fork/);
  const run = button(html(), 'run-checks');
  assert.match(run, /\sdisabled\b/);
  assert.match(run, /title="A fork&#39;s releases are its upstream&#39;s \(akitaonrails\/ai-memory\): no release run starts here"|title="A fork's releases are its upstream's \(akitaonrails\/ai-memory\): no release run starts here"/);
});

test('#274 a platform that could not be read is said; the timeline shows a page at a time; Refresh reads again with refresh', async () => {
  const many = Array.from({ length: 45 }, (_, i) => imported(`v1.0.${44 - i}`, new Date(Date.UTC(2026, 0, 1 + 44 - i)).toISOString()));
  const { app, asked, html } = await screen({ releases: many, next: NEXT }, { importError: 'GitHub (o/r): offline' });
  assert.match(html(), /data-testid="rl-import-error">The platform&#39;s releases could not be read \(GitHub \(o\/r\): offline\): listing the git tags\.|data-testid="rl-import-error">The platform's releases could not be read \(GitHub \(o\/r\): offline\): listing the git tags\./);
  assert.equal((html().match(/data-testid="release-row"/g) || []).length, 20, 'the first page');
  assert.match(html(), /Show 20 more \(25 left\)/);
  await app.click('[data-testid="rl-show-more"]', { attrs: { 'data-rl-more': '' }, within: ['#rel-body'] });
  await app.settle(5);
  assert.equal((html().match(/data-testid="release-row"/g) || []).length, 40);
  assert.equal(asked.length, 1);
  await app.click('[data-testid="rl-refresh-history"]', { attrs: { 'data-rl-action': 'refresh-history' }, dataset: { rlAction: 'refresh-history' }, within: ['#rel-body'] });
  await app.settle(20);
  assert.deepEqual(asked.at(-1), ['p1', true], 'Refresh asks releases:overview with refresh');
});
