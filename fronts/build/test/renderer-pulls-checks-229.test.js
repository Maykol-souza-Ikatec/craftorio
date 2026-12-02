// #229 the PRs screen's Preview tab (fronts/build/views/pulls/pulls-preview.js), a PR's Checks tab: drawn from
// pulls:detail's checks (never mock-data.js's fixture), each check with its name, status, duration and a link to the
// platform; a failed check shows its log excerpt; Rerun calls pulls:rerunCheck and repaints the statuses from its
// answer; on a PR no run opened, "Open a fix run" calls pulls:fixRun with the PR's url and the check's name.
// The page is the real one (@craftorio/ui-kit/test/renderer-app-harness loads index.html's scripts in a vm sandbox;
// nothing is parsed, the tests read the markup strings the views produce, and a click hands the clicked control's
// own data-* attributes, as drawn, to the view's handler); window.api is stubbed. Acceptance tests, written before
// the code.
//
// The interface these tests assume (the developer implements it as named where the contract is silent):
//   - window.api's methods are the contract's (packages/contract entries `pulls:rerunCheck`, `pulls:fixRun`; before
//     `npm run contract` names them, the stubs answer `rerunPullRequestCheck` and `startPullRequestFixRun`), called
//     with the header's project, the selected PR's url and the check's name (params projectId, url, name).
//   - The Checks tab is the inspector's tab button id="pp-tab-checks" (data-pp-act="tab", data-value="checks"); its
//     body draws, in #pulls-preview:
//       data-testid="pulls-check-row"      one per check, with data-name and data-bucket (pass | fail | pending |
//                                          skipping), the name and the duration in its text (47 → "47 s", 250 → "4 min")
//                                          and an <a href=<check url>> to the platform
//       data-testid="pulls-check-log"      a failed check's log excerpt (its text), only when the log is not null
//       data-testid="pulls-check-rerun"    the failed check's Rerun control
//       data-testid="pulls-check-fix-run"  the failed check's "Open a fix run" control, only on a PR no run opened
//     Each control carries on itself (not on an ancestor) every data-* its click needs: data-pp-act and data-name
//     (the check's name), an id unique to the check (pp-check-rerun-<name>, pp-check-fix-run-<name>) when it has one.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');
const contract = require('@craftorio/contract');

const PROJECTS = [{ id: 'shop', name: 'Shop', repo: 'https://github.com/acme/shop' }];
// #231: the new experience is the PRs screen for everyone, Simulation and Developer modes off, no Preview tab
const SETTINGS = { setupDone: true, simulationMode: false, developerMode: false };
// not a simulation-only app (the harness's default appInfo is one, which keeps Simulation mode on)
const APP_INFO = { simulationOnly: false };
// PR 909 is the one mock-data.js details (its fixture checks: lint, CodeQL, dependency review…): the channel's win
const NUMBER = 909;
const URL = `https://github.com/acme/shop/pull/${NUMBER}`;
const methodOf = (channel, fallback) => contract.entries.find((e) => e.channel === channel)?.method || fallback;
const DETAIL_METHOD = methodOf('pulls:detail', 'pullRequestDetail');
const RERUN_METHOD = methodOf('pulls:rerunCheck', 'rerunPullRequestCheck');
const FIX_METHOD = methodOf('pulls:fixRun', 'startPullRequestFixRun');
const jobUrl = (run, job) => `https://github.com/acme/shop/actions/runs/${run}/job/${job}`;

const pull = (extra = {}) => ({
  number: NUMBER, title: 'Bump electron from 32.1.0 to 33.0.0', url: URL, author: 'app/dependabot', bot: true, draft: false,
  state: 'open', head: 'dependabot/npm_and_yarn/electron-33', base: 'main', createdAt: '2026-11-20T08:55:00Z', updatedAt: '2026-11-20T09:01:00Z',
  commits: 1, changedFiles: 2, additions: 3, deletions: 3, ci: { status: 'failed', passed: 2, total: 4, failed: ['ts-lint'] },
  review: { status: 'none', by: [] }, conflicts: { status: 'none' }, runId: null, stack: null, group: 'needYou', next: { key: 'fix_ci' },
  result: { ready: false, blockers: ['ci'] }, mergeOptions: { merge: false, bypass: false, close: true, blockers: ['ci'], ignores: [], askFix: false },
  ...extra,
});
const listOf = (p) => async () => ({ projects: [{ projectId: 'shop', name: 'Shop', platform: 'github', repo: 'https://github.com/acme/shop', error: null, reason: null, counts: { open: 1, merged: 0, closed: 0 }, pulls: [p], groups: { needYou: [p], waiting: [], others: [] }, nextCursor: null }] });

const LOG = "src/count.js\n  3:7  error  'unused' is assigned a value but never used  no-unused-vars\n✖ 1 problem (1 error, 0 warnings)\n##[error]Process completed with exit code 1.";
const CHECKS = [
  { name: 'ts-lint', bucket: 'fail', durationSec: 47, url: jobUrl(7001, 8001), log: LOG },
  { name: 'unit-engine', bucket: 'pass', durationSec: 250, url: jobUrl(7001, 8002) },
  { name: 'e2e-chat', bucket: 'pending', durationSec: null, url: jobUrl(7002, 8003) },
  { name: 'docs-site', bucket: 'skipping', durationSec: 0, url: jobUrl(7002, 8004) },
];
const RERUN_CHECKS = CHECKS.map((c) => (c.name === 'ts-lint' ? { name: 'ts-lint', bucket: 'pending', durationSec: null, url: c.url } : c));
const detailOf = (extra = {}) => ({
  body: 'Bumps electron.', labels: ['dependencies'], reviewers: [], run: null, fixRounds: { used: 0, max: 3, tokens: 0 },
  timeline: [{ kind: 'opened', at: '2026-11-20T08:55:00Z', actor: 'dependabot', commits: 1, files: 2 }],
  threads: [], reviews: [], files: [], diffs: {}, commits: [], sinceReview: null, checks: CHECKS, ...extra,
});
const RUN = { id: 'run-909', workflow: 'Fix', issue: 902, gates: [{ name: 'plan', status: 'approved', by: 'eduardo', at: '2026-11-20T08:50:00Z' }] };

// the PRs screen (#231: opened directly) with the PR selected, its Details open on the Checks tab; `api` adds or replaces window.api's methods
async function openChecks({ detail = detailOf(), p = pull(), api = {} } = {}) {
  const app = loadApp({
    api: {
      listProjects: async () => PROJECTS, listPullRequests: listOf(p), getSettings: async () => SETTINGS, appInfo: async () => APP_INFO,
      [DETAIL_METHOD]: async () => detail,
      [methodOf('pulls:draft', 'pullRequestDraft')]: async () => ({ comments: [] }),
      [RERUN_METHOD]: async () => ({ ok: true, checks: RERUN_CHECKS }),
      [FIX_METHOD]: async () => ({ runId: '20261202-120000-fix229' }),
      ...api,
    },
    storage: { 'craftorio.currentProject': 'shop' },
  });
  await app.boot();
  app.run("showView('pulls')");
  await app.settle(20);
  await act(app, `#pp-entry-${NUMBER}`, { ppAct: 'select', number: String(NUMBER) });
  await act(app, '#pp-details', { ppAct: 'details' });
  await act(app, '#pp-tab-checks', { ppAct: 'tab', value: 'checks' });
  return app;
}
async function act(app, sel, dataset) {
  await app.click(sel, { dataset, within: ['#pulls-preview'] });
  await app.settle(30);
}
const box = (app) => String(app.el('#pulls-preview').innerHTML || '');
const tagsOf = (html, id) => [...html.matchAll(new RegExp(`<[a-z][a-z0-9]*\\b[^>]*data-testid="${id}"[^>]*>`, 'g'))]
  .map((m) => Object.fromEntries([...m[0].matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])));
const checkRows = (app) => tagsOf(box(app), 'pulls-check-row').map((r) => [r['data-name'], r['data-bucket']]);
// clicks the control drawn with data-testid `id` for the check `name`, with its own data-* attributes as drawn
async function clickControl(app, id, name) {
  const tag = tagsOf(box(app), id).find((x) => x['data-name'] === name);
  if (!tag) return false;
  const camel = (k) => k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const dataset = Object.fromEntries(Object.entries(tag).filter(([k]) => k.startsWith('data-')).map(([k, v]) => [camel(k), v]));
  await act(app, tag.id ? `#${tag.id}` : `[data-testid="${id}"][data-name="${name}"]`, dataset);
  return true;
}
// the tail of the markup from the first tag with data-testid `id` (its text, the excerpt's lines with it)
const fromTag = (html, id) => { const i = html.indexOf(`data-testid="${id}"`); return i < 0 ? '' : text(html.slice(i)); };

test('#229 the Checks tab draws one row per check of pulls:detail, with its name and status', async () => {
  const app = await openChecks();
  assert.deepEqual(checkRows(app), [['ts-lint', 'fail'], ['unit-engine', 'pass'], ['e2e-chat', 'pending'], ['docs-site', 'skipping']]);
});

test('#229 the Checks tab draws the channel\'s checks, not the fixture\'s of mock-data.js', async () => {
  const app = await openChecks();
  const words = text(box(app));
  assert.deepEqual([words.includes('unit-engine'), words.includes('CodeQL'), words.includes('dependency review')], [true, false, false]);
});

// (mock-data.js's 909 has neither 47 s nor 4 min: the durations shown are the channel's)
test('#229 each check shows its duration (47 s, 4 min)', async () => {
  const app = await openChecks();
  const words = text(box(app));
  assert.deepEqual([words.includes('47 s'), words.includes('4 min')], [true, true]);
});

test('#229 each check links to its page on the platform', async () => {
  const app = await openChecks();
  const html = box(app);
  assert.deepEqual(CHECKS.map((c) => html.includes(`href="${c.url}"`)), [true, true, true, true]);
});

test('#229 a failed check shows the last lines of its log', async () => {
  const app = await openChecks();
  const excerpt = fromTag(box(app), 'pulls-check-log');
  assert.deepEqual(
    [tagsOf(box(app), 'pulls-check-log').length, excerpt.includes('Process completed with exit code 1.'), excerpt.includes('no-unused-vars')],
    [1, true, true],
  );
});

test('#229 a failed check whose log could not be read (log null) shows no log excerpt but keeps its row', async () => {
  const app = await openChecks({ detail: detailOf({ checks: CHECKS.map((c) => (c.name === 'ts-lint' ? { ...c, log: null } : c)) }) });
  assert.deepEqual([tagsOf(box(app), 'pulls-check-log').length, checkRows(app)[0]], [0, ['ts-lint', 'fail']]);
});

test('#229 Rerun on a failed check calls pulls:rerunCheck with the PR\'s url and the check\'s name', async () => {
  const app = await openChecks();
  const clicked = await clickControl(app, 'pulls-check-rerun', 'ts-lint');
  const calls = app.callsTo(RERUN_METHOD).map((a) => [a[0], a[1], a[2]]);
  assert.deepEqual([clicked, calls], [true, [['shop', URL, 'ts-lint']]]);
});

test('#229 after a rerun the Checks tab repaints the statuses from pulls:rerunCheck\'s answer (ts-lint pending)', async () => {
  const app = await openChecks();
  await clickControl(app, 'pulls-check-rerun', 'ts-lint');
  assert.deepEqual(checkRows(app), [['ts-lint', 'pending'], ['unit-engine', 'pass'], ['e2e-chat', 'pending'], ['docs-site', 'skipping']]);
});

test('#229 a rerun refused keeps the failed status and says the reason', async () => {
  const app = await openChecks({ api: { [RERUN_METHOD]: async () => ({ error: 'HTTP 403: Must have admin rights to Repository.' }) } });
  await clickControl(app, 'pulls-check-rerun', 'ts-lint');
  assert.deepEqual([checkRows(app)[0], text(box(app)).includes('Must have admin rights')], [['ts-lint', 'fail'], true]);
});

test('#229 on a PR no run opened, "Open a fix run" calls pulls:fixRun with the PR\'s url and the failed check\'s name', async () => {
  const app = await openChecks();
  const clicked = await clickControl(app, 'pulls-check-fix-run', 'ts-lint');
  const calls = app.callsTo(FIX_METHOD).map((a) => [a[0], a[1], a[2]]);
  assert.deepEqual([clicked, calls], [true, [['shop', URL, 'ts-lint']]]);
});

test('#229 "Open a fix run" is offered for the failed check only', async () => {
  const app = await openChecks();
  assert.deepEqual(tagsOf(box(app), 'pulls-check-fix-run').map((x) => x['data-name']), ['ts-lint']);
});

for (const state of ['merged', 'closed']) {
  test(`#229 on a ${state} PR no run opened there is no "Open a fix run" (its branch may be gone)`, async () => {
    const app = await openChecks({ p: pull({ state, mergeOptions: { merge: false, bypass: false, close: false, blockers: [], ignores: [], askFix: false } }) });
    assert.deepEqual([checkRows(app).length, tagsOf(box(app), 'pulls-check-fix-run').length], [4, 0]);
  });
}

test('#229 two checks with one name (a matrix in two workflows) get distinct, safe element ids', async () => {
  const twins = [
    { name: 'unit · node (22)', bucket: 'fail', durationSec: 47, url: jobUrl(7004, 8006), log: 'AssertionError: expected 2 to equal 3' },
    { name: 'unit · node (22)', bucket: 'fail', durationSec: 52, url: jobUrl(7005, 8007), log: 'TypeError: fetch is not a function' },
  ];
  const app = await openChecks({ detail: detailOf({ checks: twins }) });
  const html = box(app);
  const ids = [...html.matchAll(/\bid="(pp-(?:check|log)-[^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(
    [tagsOf(html, 'pulls-check-rerun').length, ids.length >= 6, new Set(ids).size === ids.length, ids.filter((id) => !/^[A-Za-z0-9_-]+$/.test(id))],
    [2, true, true, []], JSON.stringify(ids),
  );
});

test('#229 a rerun refused after the owner moved to another PR does not show its error on that PR', async () => {
  const other = pull({ number: 910, url: 'https://github.com/acme/shop/pull/910', title: 'Bump eslint from 9.1.0 to 9.2.0' });
  let refuse = () => {};
  const app = await openChecks({
    api: {
      listPullRequests: async () => ({ projects: [{ projectId: 'shop', name: 'Shop', platform: 'github', repo: 'https://github.com/acme/shop', error: null, reason: null, counts: { open: 2, merged: 0, closed: 0 }, pulls: [pull(), other], groups: { needYou: [pull(), other], waiting: [], others: [] }, nextCursor: null }] }),
      [RERUN_METHOD]: () => new Promise((resolve) => { refuse = () => resolve({ error: 'HTTP 403: Must have admin rights to Repository.' }); }),
    },
  });
  await clickControl(app, 'pulls-check-rerun', 'ts-lint');
  await act(app, '#pp-entry-910', { ppAct: 'select', number: '910' });
  await act(app, '#pp-details', { ppAct: 'details' });
  await act(app, '#pp-tab-checks', { ppAct: 'tab', value: 'checks' });
  refuse();
  await app.settle(30);
  const html = box(app);
  assert.deepEqual([html.includes('Bump eslint'), text(html).includes('Must have admin rights')], [true, false]);
});

test('#229 on a run\'s PR there is no "Open a fix run" (its run takes the fix rounds)', async () => {
  const app = await openChecks({ detail: detailOf({ run: RUN }), p: pull({ runId: 'run-909', author: 'eduardo', bot: false }) });
  assert.deepEqual([checkRows(app).length, tagsOf(box(app), 'pulls-check-fix-run').length], [4, 0]);
});
