// #226 the PRs screen's Preview tab (fronts/build/views/pulls/pulls-preview.js) draws a PR's details from the channel
// pulls:detail (no sample fixture): the header (body, labels, a "GitHub ↗" link to the PR), the run's
// panel (gates with who and when, fix rounds used / max) for a run's PR and none for a PR no run opened, the timeline
// in the order the channel gives it with each event's actor, and the reason when a PR cannot be read.
// The page is the real one (@craftorio/ui-kit/test/renderer-app-harness loads index.html's scripts in a vm sandbox;
// nothing is parsed, the tests read the markup strings the views produce); window.api is stubbed. Acceptance tests,
// written before the code: the view is reached inside each test.
//
// The interface these tests assume (the developer implements it as named where the contract is silent):
//   - window.api's method for pulls:detail is the contract's (packages/contract entry `pulls:detail`'s method; before
//     `npm run contract` names it, the stub answers `pullRequestDetail`), called with the header's project and the
//     selected PR's url (params projectId, url); it answers pulls:detail's schema (packages/engine/service/channels/pulls.js, DETAIL), or { error }.
//   - The Details screen (the inbox's data-pp-act="details" on the selected PR, data-pp-act="select" data-number)
//     draws, in #pulls-preview:
//       data-testid="pull-detail-github"      an <a> with href = the PR's url (the "GitHub ↗" button)
//       data-testid="pull-detail-run"         the run's panel (only when the detail has a run)
//       data-testid="pull-detail-gate"        one per gate, with data-name, data-status, data-by, data-at (ISO)
//       data-testid="pull-detail-fix-rounds"  with data-used and data-max
//       data-testid="pull-detail-timeline"    the timeline, its events data-testid="pull-detail-event" with data-kind
//                                             and data-actor, in the channel's order, the actor shown in the text
//       data-testid="pull-detail-error"       the reason a PR cannot be read (the channel's error, or its rejection)
//     and the header shows the PR's body and its labels' names.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');
const contract = require('@craftorio/contract');

const PROJECTS = [{ id: 'shop', name: 'Shop', repo: 'https://github.com/acme/shop' }];
// #231: the new experience is the PRs screen for everyone, Simulation and Developer modes off, no Preview tab
const SETTINGS = { setupDone: true, simulationMode: false, developerMode: false };
// not a simulation-only app (the harness's default appInfo is one, which keeps Simulation mode on)
const APP_INFO = { simulationOnly: false };
const urlOf = (n) => `https://github.com/acme/shop/pull/${n}`;
// the window.api method of pulls:detail, as the contract names it
const detailMethod = () => contract.entries.find((e) => e.channel === 'pulls:detail')?.method || 'pullRequestDetail';

const pull = (number, extra = {}) => ({
  number, title: `Channel PR ${number}`, url: urlOf(number), author: 'eduardo', bot: false, draft: false,
  state: 'open', head: `feat-${number}`, base: 'main', createdAt: '2026-11-20T10:00:00Z', updatedAt: '2026-11-28T10:00:00Z',
  commits: 2, changedFiles: 3, additions: 10, deletions: 2, ci: { status: 'passed', passed: 2, total: 2, failed: [] },
  review: { status: 'approved', by: ['ana'] }, conflicts: { status: 'none' }, runId: `r${number}`, stack: null, group: 'needYou', next: { key: 'ready' },
  result: { ready: true, blockers: [] }, mergeOptions: { merge: true, bypass: false, close: true, blockers: [], ignores: [], askFix: true },
  ...extra,
});
const PULLS = [pull(501), pull(502, { author: 'app/dependabot', bot: true, runId: null, group: 'others' })];
const LIST = async () => ({ projects: [{ projectId: 'shop', name: 'Shop', platform: 'github', repo: 'https://github.com/acme/shop', error: null, reason: null, counts: { open: 2, merged: 0, closed: 0 }, pulls: PULLS, groups: { needYou: [PULLS[0]], waiting: [], others: [PULLS[1]] }, nextCursor: null }] });

// a run's PR: two gates, one fix round of 3, a timeline mixing the run's and the PR's events (the order given)
const RUN_DETAIL = {
  body: 'Channel body of 501: the count is repainted.', labels: ['bug', 'needs-qa'], reviewers: [{ login: 'bob', state: 'CHANGES_REQUESTED' }],
  run: {
    id: 'run-501', workflow: 'Fix', issue: 902,
    gates: [
      { name: 'plan', status: 'approved', by: 'eduardo', at: '2026-11-20T10:10:00Z' },
      { name: 'tests', status: 'passed', by: 'tests', at: '2026-11-20T10:15:00Z' },
    ],
  },
  fixRounds: { used: 1, max: 3, tokens: 18000 },
  timeline: [
    { kind: 'run_started', at: '2026-11-20T10:00:00Z', actor: 'craftorio', issue: 902, agents: 'dev, tests' },
    { kind: 'gate', at: '2026-11-20T10:10:00Z', actor: 'eduardo', name: 'plan', status: 'approved' },
    { kind: 'opened', at: '2026-11-20T10:20:00Z', actor: 'opener-zed', commits: 2, files: 3 },
    { kind: 'comment', at: '2026-11-20T10:50:00Z', actor: 'commenter-carol', body: 'Looks good.' },
    { kind: 'review', at: '2026-11-20T11:00:00Z', actor: 'reviewer-bob', state: 'CHANGES_REQUESTED', requests: 1 },
    { kind: 'fix_round', at: '2026-11-20T11:20:00Z', actor: 'craftorio-bot', round: 1, commit: 'bbb2222' },
    { kind: 'commit', at: '2026-11-20T11:21:00Z', actor: 'committer-eve', sha: 'bbb2222', message: 'Fix the count' },
    { kind: 'checks', at: '2026-11-20T11:30:00Z', actor: 'GitHub Actions', status: 'passed', passed: 2, total: 2 },
  ],
  threads: [], reviews: [], files: [], diffs: {}, checks: [], commits: [], sinceReview: { commits: [], files: [] }, reviewDraft: { comments: [] },
};
// Dependabot's PR: no run
const OUTSIDE_DETAIL = {
  body: 'Channel body of 502: bumps electron.', labels: ['dependencies'], reviewers: [], run: null, fixRounds: { used: 0, max: 3, tokens: 0 },
  timeline: [{ kind: 'opened', at: '2026-11-21T09:00:00Z', actor: 'dependabot-bot', commits: 1, files: 1 }],
  threads: [], reviews: [], files: [], diffs: {}, checks: [], commits: [], sinceReview: { commits: [], files: [] }, reviewDraft: { comments: [] },
};
const byNumber = async (...args) => (JSON.stringify(args).includes('/pull/502') ? OUTSIDE_DETAIL : RUN_DETAIL);

// the PRs screen (#231: opened directly) with the list above, PR `number` selected and its Details opened; `detail` answers pulls:detail
async function openDetail(number, detail = byNumber) {
  const app = loadApp({
    api: { listProjects: async () => PROJECTS, listPullRequests: LIST, getSettings: async () => SETTINGS, appInfo: async () => APP_INFO, [detailMethod()]: detail },
    storage: { 'craftorio.currentProject': 'shop' },
  });
  await app.boot();
  app.run("showView('pulls')");
  await app.settle(20);
  await app.click(`#pp-entry-${number}`, { dataset: { ppAct: 'select', number: String(number) }, within: ['#pulls-preview'] });
  await app.settle(20);
  await app.click('#pp-details', { dataset: { ppAct: 'details' }, within: ['#pulls-preview'] });
  await app.settle(30);
  return app;
}
const box = (app) => String(app.el('#pulls-preview').innerHTML || '');
// the attributes of every tag with data-testid="<id>", in the markup's order
const tagsOf = (html, id) => [...html.matchAll(new RegExp(`<[a-z][a-z0-9]*\\b[^>]*data-testid="${id}"[^>]*>`, 'g'))]
  .map((m) => Object.fromEntries([...m[0].matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])));
// the markup from the tag with data-testid="<id>" to the next tag with the same test id (or the end)
function sectionOf(html, id) {
  const at = html.indexOf(`data-testid="${id}"`);
  if (at < 0) return '';
  const next = html.indexOf(`data-testid="${id}"`, at + 1);
  return `<x ${html.slice(at, next < 0 ? undefined : next)}`;
}

// ---- header and the GitHub link (criteria 1 and 4) ----------------------------------------------------------

test('#226 the Details read the selected PR from pulls:detail (project and url) and show its body and labels', async () => {
  const app = await openDetail(501);
  const asked = app.callsTo(detailMethod()).some((args) => JSON.stringify(args).includes(urlOf(501)) && JSON.stringify(args).includes('shop'));
  const shown = text(box(app));
  assert.deepEqual([asked, shown.includes(RUN_DETAIL.body), shown.includes('needs-qa')], [true, true, true]);
});

test('#226 the Details keep a GitHub link to the PR\'s url', async () => {
  const app = await openDetail(501);
  const links = tagsOf(box(app), 'pull-detail-github').map((a) => a.href);
  assert.deepEqual(links.slice(0, 1), [urlOf(501)]);
});

// ---- the run's panel (criteria 1 and 2) --------------------------------------------------------------------

test('#226 a run\'s PR shows its run panel with each gate\'s status, who and when', async () => {
  const app = await openDetail(501);
  const html = box(app);
  const gates = tagsOf(html, 'pull-detail-gate').map((g) => [g['data-name'], g['data-status'], g['data-by'], g['data-at']]);
  assert.deepEqual([tagsOf(html, 'pull-detail-run').length, gates], [1, [
    ['plan', 'approved', 'eduardo', '2026-11-20T10:10:00Z'],
    ['tests', 'passed', 'tests', '2026-11-20T10:15:00Z'],
  ]]);
});

test('#226 a run\'s PR shows its fix rounds, used of max', async () => {
  const app = await openDetail(501);
  const [rounds] = tagsOf(box(app), 'pull-detail-fix-rounds');
  assert.deepEqual([rounds?.['data-used'], rounds?.['data-max']], ['1', '3']);
});

test('#226 a PR no run opened (Dependabot\'s) has no run panel, and still shows its body and timeline', async () => {
  const app = await openDetail(502);
  const html = box(app);
  assert.deepEqual(
    [tagsOf(html, 'pull-detail-run').length, tagsOf(html, 'pull-detail-gate').length, text(html).includes(OUTSIDE_DETAIL.body), tagsOf(html, 'pull-detail-event').map((e) => e['data-kind'])],
    [0, 0, true, ['opened']],
  );
});

// ---- one timeline (criterion 3) ----------------------------------------------------------------------------

test('#226 the timeline lists the run\'s and the PR\'s events in the channel\'s order, each with its actor', async () => {
  const app = await openDetail(501);
  const html = box(app);
  const events = tagsOf(html, 'pull-detail-event').map((e) => [e['data-kind'], e['data-actor']]);
  assert.deepEqual([tagsOf(html, 'pull-detail-timeline').length, events], [1, [
    ['run_started', 'craftorio'], ['gate', 'eduardo'], ['opened', 'opener-zed'], ['comment', 'commenter-carol'],
    ['review', 'reviewer-bob'], ['fix_round', 'craftorio-bot'], ['commit', 'committer-eve'], ['checks', 'GitHub Actions'],
  ]]);
});

test('#226 each timeline event shows its actor\'s name', async () => {
  const app = await openDetail(501);
  const html = box(app);
  const actors = ['opener-zed', 'commenter-carol', 'committer-eve'];
  const items = actors.map((who) => {
    const i = tagsOf(html, 'pull-detail-event').findIndex((e) => e['data-actor'] === who);
    const parts = html.split('data-testid="pull-detail-event"');
    return i >= 0 && text(`<x ${parts[i + 1] || ''}`).includes(who);
  });
  assert.deepEqual(items, [true, true, true]);
});

// ---- a PR that cannot be read (criterion 5) ----------------------------------------------------------------

test('#226 a PR the platform cannot read says why (the channel\'s error), with no run panel or timeline', async () => {
  const why = 'The pull request was not found: it may have been deleted.';
  const app = await openDetail(501, async () => ({ error: why }));
  const html = box(app);
  assert.deepEqual(
    [text(sectionOf(html, 'pull-detail-error')).includes(why), tagsOf(html, 'pull-detail-run').length, tagsOf(html, 'pull-detail-event').length],
    [true, 0, 0],
  );
});

test('#226 a pulls:detail call that fails says why, instead of an empty or broken detail', async () => {
  const app = await openDetail(501, async () => { throw new Error('No access to acme/shop: the token cannot read it.'); });
  assert.equal(text(sectionOf(box(app), 'pull-detail-error')).includes('No access to acme/shop'), true);
});
