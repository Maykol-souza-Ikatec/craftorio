// #225 the PRs screen's Preview tab (fronts/build/views/pulls/pulls-preview.js) draws its list from the channel
// pulls:list (window.api.listPullRequests) instead of mock-data.js's fixture: the PRs, the state tabs with their
// counts, a state or a filter read again from the channel, the empty result and the platform's error said.
// The page is the real one (@craftorio/ui-kit/test/renderer-app-harness loads index.html's scripts in a vm sandbox;
// nothing is parsed, the tests read the markup strings the views produce); window.api.listPullRequests is stubbed.
// Acceptance tests, written before the code: the view is reached inside each test.
//
// The interface these tests assume (the developer implements it as named where the contract is silent):
//   The PRs screen (#231: the former Preview tab, now the screen itself for everyone, no tab to click) calls
//   window.api.listPullRequests with the header's project, the state and the filters (pulls:list params projectId,
//   state, filters, cursor) and draws answer.projects[0]: { counts: { open, merged, closed }, pulls: [Pull], error }.
//   Entries keep data-testid="pulls-preview-entry" data-number; the state tabs keep data-pp-act="state"
//   data-value="open|merged|closed" in the head's tools (#pulls-tools), their label with the count; a filter is a
//   click on data-pp-act="filter" data-filter="<author|fromRun|ci|review>" data-value="<value>"; the text search an
//   input [data-pp-search] (an input event); the empty list keeps .pulls-empty; a merged PR shows its mergedBy.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const PROJECTS = [{ id: 'shop', name: 'Shop', repo: 'https://github.com/acme/shop' }];
// #231: the new experience is the PRs screen for everyone, Simulation and Developer modes off, no Preview tab
const SETTINGS = { setupDone: true, simulationMode: false, developerMode: false };
// not a simulation-only app (the harness's default appInfo is one, which keeps Simulation mode on)
const APP_INFO = { simulationOnly: false };
const RATE_LIMIT = 'GraphQL: API rate limit exceeded for user ID 1234.';

const pull = (number, extra = {}) => ({
  number, title: `Channel PR ${number}`, url: `https://github.com/acme/shop/pull/${number}`, author: 'eduardo', bot: false, draft: false,
  state: 'open', head: `feat-${number}`, base: 'main', createdAt: '2026-11-20T10:00:00Z', updatedAt: '2026-11-28T10:00:00Z',
  commits: 2, changedFiles: 3, additions: 10, deletions: 2, ci: { status: 'passed', passed: 2, total: 2, failed: [] },
  review: { status: 'approved', by: ['ana'] }, conflicts: { status: 'none' }, runId: `r${number}`, stack: null, group: 'needYou', next: { key: 'ready' },
  result: { ready: true, blockers: [] }, mergeOptions: { merge: true, bypass: false, close: true, blockers: [], ignores: [], askFix: true },
  ...extra,
});
const COUNTS = { open: 2, merged: 7, closed: 3 };
const project = (pulls, extra = {}) => ({
  projectId: 'shop', name: 'Shop', platform: 'github', repo: 'https://github.com/acme/shop', error: null, reason: null, counts: COUNTS,
  pulls, groups: { needYou: pulls.filter((p) => p.state === 'open'), waiting: [], others: [] }, nextCursor: null, ...extra,
});
const OPEN = [pull(501), pull(502)];
const MERGED = [
  pull(601, { state: 'merged', group: 'others', next: { key: 'merged' }, mergedAt: '2026-11-30T10:00:00Z', mergedBy: 'merger-ana' }),
  pull(602, { state: 'merged', group: 'others', next: { key: 'merged' }, mergedAt: '2026-11-29T10:00:00Z', mergedBy: 'merger-ana' }),
];

// the channel: the answer of the state and filters it is asked (read from its arguments, whatever their order)
const channel = (pick) => async (...args) => ({ projects: [pick(JSON.stringify(args))] });
const byState = channel((s) => (s.includes('"merged"') ? project(MERGED) : project(OPEN)));

async function openPreview(listPullRequests = byState) {
  const app = loadApp({
    api: { listProjects: async () => PROJECTS, listPullRequests, getSettings: async () => SETTINGS, appInfo: async () => APP_INFO },
    storage: { 'craftorio.currentProject': 'shop' },
  });
  await app.boot();
  app.run("showView('pulls')");
  await app.settle(20);
  return app;
}
const box = (app) => String(app.el('#pulls-preview').innerHTML || '');
const tools = (app) => String(app.el('#pulls-tools').innerHTML || '');
const entries = (html) => [...html.matchAll(/data-testid="pulls-preview-entry"[^>]*data-number="(\d+)"/g)].map((m) => Number(m[1]));
const said = (app, value) => app.callsTo('listPullRequests').some((args) => JSON.stringify(args).includes(value));
const stateLabel = (html, state) => text((new RegExp(`<button[^>]*data-value="${state}"[^>]*>([\\s\\S]*?)</button>`).exec(html) || [])[1] || '');
async function clickTool(app, id, dataset) {
  await app.click(`#${id}`, { dataset, within: ['#pulls-tools'] });
  await app.settle(20);
}

test('#225 the Preview draws the PRs the channel answers, not the sample data', async () => {
  const app = await openPreview();
  const html = box(app);
  assert.deepEqual([entries(html), html.includes('data-number="909"')], [[501, 502], false]);
});

test('#225 the state tabs show the counts the channel answers', async () => {
  const app = await openPreview();
  const html = tools(app);
  const count = (state) => Number((/(\d+)/.exec(stateLabel(html, state)) || [])[1]);
  assert.deepEqual([count('open'), count('merged'), count('closed')], [2, 7, 3]);
});

test('#225 the Merged tab reads the merged PRs from the channel and draws them', async () => {
  const app = await openPreview();
  await clickTool(app, 'pp-state-merged', { ppAct: 'state', value: 'merged' });
  assert.deepEqual([said(app, '"merged"'), entries(box(app))], [true, [601, 602]]);
});

test('#225 a merged PR says who merged it', async () => {
  const app = await openPreview();
  await clickTool(app, 'pp-state-merged', { ppAct: 'state', value: 'merged' });
  assert.equal(box(app).includes('merger-ana'), true);
});

test('#225 a filter (CI failed) reads the list again from the channel with that filter', async () => {
  const app = await openPreview();
  await clickTool(app, 'pp-filter-ci', { ppAct: 'filter', filter: 'ci', value: 'failed' });
  assert.deepEqual([said(app, '"ci"'), said(app, '"failed"')], [true, true]);
});

test('#225 the text search reads the list again from the channel with the text', async () => {
  const app = await openPreview();
  const input = app.el('#pp-search');
  Object.assign(input.dataset, { ppSearch: '' });
  input.value = 'electron';
  for (const sel of ['#pulls-tools', '#pulls-preview']) {
    for (const type of ['input', 'change']) for (const fn of app.el(sel).listeners[type] || []) await fn({ type, target: input, currentTarget: app.el(sel), preventDefault() {}, stopPropagation() {} });
  }
  for (let i = 0; i < 20 && !said(app, 'electron'); i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(said(app, 'electron'), true);
});

test('#225 an empty answer says no pull request matches, with no entry', async () => {
  const app = await openPreview(channel(() => project([], { counts: { open: 0, merged: 0, closed: 0 } })));
  const html = box(app);
  assert.deepEqual([entries(html).length, /pulls-empty/.test(html), text(html).length > 0], [0, true, true]);
});

// ---- paging (review 1): the channel's 4th argument is the cursor; a page answers its nextCursor -----------------
const cursorOf = (args) => args[3] ?? null;
const paged = (second) => async (...args) => ({
  projects: [cursorOf(args) === '2' ? second() : project(OPEN, { nextCursor: '2' })],
});
async function loadMore(app) {
  await app.click('#pp-more', { dataset: { ppAct: 'more' }, within: ['#pulls-preview'] });
  await app.settle(20);
}

test('#225 Load more reads the next page with the cursor and adds its PRs, never one twice', async () => {
  const app = await openPreview(paged(() => project([pull(502), pull(503)])));
  const before = box(app);
  await loadMore(app);
  assert.deepEqual(
    [before.includes('data-testid="pulls-preview-more"'), said(app, '"2"'), entries(box(app)), box(app).includes('data-testid="pulls-preview-more"')],
    [true, true, [501, 502, 503], false],
  );
});

test('#225 scrolling to the end of the list reads the next page', async () => {
  const app = await openPreview(paged(() => project([pull(503)])));
  const list = { classList: { contains: (c) => c === 'pulls-list' }, scrollTop: 900, clientHeight: 100, scrollHeight: 1000 };
  for (const fn of app.el('#pulls-preview').listeners.scroll || []) await fn({ type: 'scroll', target: list });
  await app.settle(20);
  assert.deepEqual([said(app, '"2"'), entries(box(app))], [true, [501, 502, 503]]);
});

test('#225 a next page that fails keeps the list and Load more, and says the error next to it', async () => {
  const app = await openPreview(paged(() => project([], { error: RATE_LIMIT })));
  await loadMore(app);
  const html = box(app);
  const errorAt = /data-testid="pulls-preview-more-error"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  assert.deepEqual(
    [entries(html), /rate limit/i.test(text(errorAt?.[1] || '')), html.includes('data-testid="pulls-preview-more"')],
    [[501, 502], true, true],
  );
});

test('#225 a page where nothing matched yet, with a cursor, says so and still offers Load more', async () => {
  const app = await openPreview(channel(() => project([], { nextCursor: '30' })));
  const html = box(app);
  assert.deepEqual(
    [entries(html).length, html.includes('data-testid="pulls-preview-empty"'), html.includes('data-testid="pulls-preview-more"')],
    [0, true, true],
  );
});

test('#225 a PR the platform tells little about (no dates, no size) draws without NaN, undefined or 0 commits', async () => {
  const bare = { createdAt: null, updatedAt: null, commits: null, changedFiles: null, additions: null, deletions: null, runId: null };
  const app = await openPreview(channel((s) => (s.includes('"closed"')
    ? project([pull(702, { ...bare, state: 'closed', group: 'others', next: { key: 'closed' }, closedAt: null })])
    : project([pull(701, bare)]))));
  const open = text(box(app));
  await clickTool(app, 'pp-state-closed', { ppAct: 'state', value: 'closed' });
  const closed = text(box(app));
  const bad = (s) => /NaN|undefined|\b0 commits?\b/.test(s);
  assert.deepEqual([open.includes('701'), bad(open), closed.includes('702'), bad(closed)], [true, false, true, false]);
});

test('#225 the platform\'s rate limit is shown, not an empty list', async () => {
  const app = await openPreview(channel(() => project([], { error: RATE_LIMIT, counts: { open: 0, merged: 0, closed: 0 } })));
  const html = box(app);
  assert.deepEqual([entries(html).length, /rate limit/i.test(text(html))], [0, true]);
});
