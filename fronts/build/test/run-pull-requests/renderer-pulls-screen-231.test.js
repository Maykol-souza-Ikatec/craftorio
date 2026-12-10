// #231 the PRs screen's Preview becomes the PRs screen for everyone (fronts/build/views/pulls/pulls.js and
// pulls-preview.js): the PRs menu opens the GitHub-like experience with Simulation mode and Developer mode off, no
// Preview tab and no sample data; Merge, Merge ignoring protection, Close and the stack rule of the old list work on
// the selected PR; the run's PR card opens that PR's Details on the PRs screen.
// The page is the real one (@craftorio/ui-kit/test/renderer-app-harness loads index.html's scripts in a vm sandbox;
// nothing is parsed, the tests read the markup strings the views produce, and a click hands the clicked control's own
// attributes, as drawn, to the handlers of the screen's boxes and of the document); window.api is stubbed.
// Acceptance tests, written before the code: the view is reached inside each test.
//
// The contract these tests check (decided for #231):
//   - showView('pulls') with settings { setupDone: true, simulationMode: false, developerMode: false } (and an app
//     that is not simulation-only) draws the new experience inside [data-testid="pulls-screen"]: the inbox entries
//     data-testid="pulls-preview-entry" (data-number), the selected PR's pane with data-testid="pulls-preview-details",
//     the groups <section class="pulls-group" data-group="needYou|agents|waiting|others">. The new screen's test ids
//     (pulls-preview-*, pull-detail-*) are kept as they are.
//   - No tab bar: no data-pulls-tab, no data-testid pulls-tab-preview / pulls-tabs in the page; the old list's markup
//     is gone (no data-testid="pulls-entry").
//   - No sample data: window.PullsMockData is undefined; neither index.html (apps/desktop, apps/web) loads
//     views/pulls/mock-data.js; fronts/build/views/pulls/mock-data.js no longer exists (a fixture copy under a test
//     folder is allowed). window.PullsPreview.enabled is gone (typeof !== 'function').
//   - Nothing lost, on the selected PR (inbox pane; selected by clicking its pulls-preview-entry): an open PR whose
//     mergeOptions is { merge: true, bypass: true, close: true } offers buttons data-testid pr-merge, pr-merge-admin,
//     pr-close (the run card's ids). pr-merge calls api.mergePullRequest(projectId, url, false) with no question;
//     pr-merge-admin asks a confirmation, then api.mergePullRequest(projectId, url, true); pr-close asks a
//     confirmation, then api.closePullRequest(projectId, url); after the action the list is read again
//     (listPullRequests called again) and a toast says it was merged / closed. A refused confirmation calls nothing.
//     The stack rule is the engine's mergeOptions: a stacked PR that is not the bottom one (mergeOptions.merge false)
//     offers no enabled pr-merge. A merged / closed PR offers none of the three.
//   - The run's PR card (pr-monitor-card.js: the Run screen's #run-pr-monitor and the run chat's pr_card item) carries
//     a button data-testid="pr-open-pulls"; clicking it shows the PRs view (state.view === 'pulls') with that PR
//     selected and its Details open (pulls:detail's api method called with the PR's url, pull-detail-head drawn).
// Assumed where the contract is silent: the confirmation is app.js's confirmDialog (or window.confirm); the toast is
// app.js's showToast; a control's click handler is bound on the screen's box (#pulls-preview, #pulls-body or
// #view-pulls), the run card's box (#run-pr-monitor) or the document, and reads the control's own attributes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');
const contract = require('@craftorio/contract');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const PROJECTS = [{ id: 'shop', name: 'Shop', repo: 'https://github.com/acme/shop' }];
const SETTINGS = { setupDone: true, simulationMode: false, developerMode: false };
// not a simulation-only app (the harness's default appInfo is one, which keeps Simulation mode on)
const APP_INFO = { simulationOnly: false };
const urlOf = (n) => `https://github.com/acme/shop/pull/${n}`;
const methodOf = (channel, fallback) => contract.entries.find((e) => e.channel === channel)?.method || fallback;
const DETAIL_METHOD = methodOf('pulls:detail', 'pullRequestDetail');

const ALL = { merge: true, bypass: true, close: true, blockers: [], ignores: ['approvals_missing'], askFix: false };
const pull = (number, extra = {}) => ({
  number, title: `Screen PR ${number}`, url: urlOf(number), author: 'eduardo', bot: false, draft: false,
  state: 'open', head: `feat-${number}`, base: 'main', createdAt: '2026-11-20T10:00:00Z', updatedAt: '2026-11-28T10:00:00Z',
  commits: 2, changedFiles: 3, additions: 10, deletions: 2, ci: { status: 'passed', passed: 2, total: 2, failed: [] },
  review: { status: 'required', by: [] }, conflicts: { status: 'none' }, runId: null, stack: null, group: 'needYou', next: { key: 'ready' },
  result: { ready: true, blockers: [] }, mergeOptions: ALL, ...extra,
});
const project = (pulls) => ({
  projectId: 'shop', name: 'Shop', platform: 'github', repo: 'https://github.com/acme/shop', error: null, reason: null,
  counts: { open: pulls.filter((p) => p.state === 'open').length, merged: 1, closed: 1 }, pulls,
  groups: { needYou: pulls.filter((p) => p.group === 'needYou'), waiting: pulls.filter((p) => p.group === 'waiting'), others: pulls.filter((p) => p.group === 'others') },
  nextCursor: null,
});
const OPEN = [pull(501), pull(502, { group: 'others', runId: 'r502' })];
const MERGED = [pull(601, { state: 'merged', group: 'others', next: { key: 'merged' }, mergedAt: '2026-11-30T10:00:00Z', mergedBy: 'ana' })];
const CLOSED = [pull(701, { state: 'closed', group: 'others', next: { key: 'closed' }, closedAt: '2026-11-30T10:00:00Z' })];
const DETAIL = {
  body: 'Body of the PR.', labels: [], reviewers: [], run: null, fixRounds: { used: 0, max: 3, tokens: 0 },
  timeline: [{ kind: 'opened', at: '2026-11-20T10:20:00Z', actor: 'eduardo', commits: 2, files: 3 }],
  threads: [], reviews: [], files: [], diffs: {}, checks: [], commits: [], sinceReview: null, reviewDraft: { comments: [] },
};

// the app with the PRs screen open (Simulation and Developer modes off); `pulls` the open PRs pulls:list answers
// (`after`: the open PRs it answers once a merge or a close went through; `answer`: the whole project answer instead);
// `confirm` the answer to every confirmation; `storage` the page's storage (the header's project); the confirmations
// asked and the toasts shown are recorded
async function openScreen({ pulls = OPEN, after = null, answer = null, confirm = true, api = {}, storage = { 'craftorio.currentProject': 'shop' } } = {}) {
  let acted = false;
  const byState = async (...args) => {
    const s = JSON.stringify(args);
    if (answer) return { projects: [answer] };
    return { projects: [project(s.includes('"merged"') ? MERGED : s.includes('"closed"') ? CLOSED : acted && after ? after : pulls)] };
  };
  const app = loadApp({
    api: {
      listProjects: async () => PROJECTS, listPullRequests: byState, getSettings: async () => SETTINGS, appInfo: async () => APP_INFO,
      mergePullRequest: async () => { acted = true; return { merged: true }; }, closePullRequest: async () => { acted = true; return { closed: true }; },
      [DETAIL_METHOD]: async () => DETAIL, [methodOf('pulls:draft', 'pullRequestDraft')]: async () => ({ comments: [] }),
      ...api,
    },
    storage,
  });
  await app.boot();
  app.asked = [];
  app.toasts = [];
  app.sandbox.confirmDialog = async (...a) => { app.asked.push(a.map(String).join(' ')); return confirm; };
  app.sandbox.confirm = (...a) => { app.asked.push(a.map(String).join(' ')); return confirm; };
  app.sandbox.showToast = (...a) => { app.toasts.push(a.filter((x) => typeof x === 'string').join(' ')); };
  app.run("showView('pulls')");
  await app.settle(30);
  return app;
}

// every markup string the page holds: the views' own markup, what was written into an element, what was inserted
function pageMarkup(app) {
  const parts = [];
  for (const def of app.defs.values()) parts.push(String(def.markup || ''));
  for (const el of [...app.elements.values(), ...app.created]) {
    parts.push(String(el.innerHTML || ''));
    for (const [, html] of el.inserted || []) parts.push(String(html || ''));
  }
  return parts.join('\n');
}
// the new screen's markup: every element's markup that holds its inbox or a PR's details (each once)
function screenHtml(app) {
  const all = [...app.elements.values(), ...app.created].map((el) => String(el.innerHTML || ''));
  return [...new Set(all.filter((h) => /data-testid="(pulls-preview-entry|pulls-preview-details|pull-detail-head|pulls-preview-empty)"/.test(h)))].join('\n');
}
// the start tags carrying data-testid="<id>", each with its attributes, whether it is disabled and its text
function tagsOf(html, id) {
  return [...html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*>/gi)].filter((m) => m[0].includes(`data-testid="${id}"`)).map((m) => {
    const attrs = Object.fromEntries([...m[0].slice(m[1].length + 1).matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map((a) => [a[1], a[2] ?? '']));
    const end = html.indexOf(`</${m[1]}`, m.index);
    return { tag: m[0], name: m[1], attrs, disabled: 'disabled' in attrs, inner: text(html.slice(m.index + m[0].length, end < 0 ? undefined : end)) };
  });
}
const entries = (html) => tagsOf(html, 'pulls-preview-entry').map((e) => Number(e.attrs['data-number']));
// the pane's enabled buttons among the three merge / close ones, in the markup's order
const enabledActions = (html) => ['pr-merge', 'pr-merge-admin', 'pr-close'].filter((id) => tagsOf(html, id).some((b) => !b.disabled));

// a selector against a fake element: the last compound of each comma part, tag, #id, .class and [attr(="v")]
function cssMatch(el, sel) {
  return String(sel).split(',').some((one) => {
    const last = one.trim().split(/[\s>+~]+/).filter(Boolean).pop() || '';
    const m = /^([a-z][a-z0-9]*)?((?:#[\w-]+|\.[\w-]+|\[[\w-]+(?:=["']?[^"'\]]*["']?)?\])*)$/i.exec(last);
    if (!m || (!m[1] && !m[2])) return false;
    if (m[1] && m[1].toUpperCase() !== el.tagName) return false;
    return (m[2].match(/#[\w-]+|\.[\w-]+|\[[^\]]+\]/g) || []).every((part) => {
      if (part[0] === '#') return el.id === part.slice(1);
      if (part[0] === '.') return el.classList.contains(part.slice(1));
      const [, name, v] = /^\[([\w-]+)(?:=["']?([^"']*)["']?)?\]$/.exec(part) || [];
      return !!name && name in el.attrs && (v === undefined || el.attrs[name] === v);
    });
  });
}
const BOXES = ['#pulls-preview', '#pulls-body', '#view-pulls', '#run-pr-monitor', '#view-run', '#view-runchat'];
let seq = 0;
// clicks a control drawn as `tag` (tagsOf's): a fake element with its attributes, its data-*, its class and its text,
// through the boxes that listen to clicks and the document
async function clickTag(app, tag, boxes = BOXES) {
  if (!tag) return;
  const key = `#t231-target-${++seq}`;
  const el = app.el(key);
  el.tagName = tag.name.toUpperCase();
  for (const [k, v] of Object.entries(tag.attrs)) {
    el.attrs[k] = v;
    if (k.startsWith('data-')) el.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
  }
  if (tag.attrs.id) el.id = tag.attrs.id;
  if (tag.attrs.class) el.className = tag.attrs.class;
  el.disabled = tag.disabled;
  el.textContent = tag.inner;
  el.closest = (sel) => (cssMatch(el, sel) ? el : null);
  el.matches = (sel) => cssMatch(el, sel);
  const within = boxes.filter((s) => app.elements.has(s) && (app.elements.get(s).listeners.click || []).length);
  await app.click(key, { within });
  await app.settle(30);
}
// selects the PR `number` in the inbox (a click on its entry)
const select = (app, number) => clickTag(app, tagsOf(screenHtml(app), 'pulls-preview-entry').find((e) => e.attrs['data-number'] === String(number)));
// clicks the selected PR's button with that test id
const press = (app, id) => clickTag(app, tagsOf(screenHtml(app), id)[0]);
// the screen's state tab (Merged / Closed), in the head's tools as the screen draws it
// (drawn in the head's tools, #pulls-tools, or in the screen's box: clicked through the one that holds it)
async function stateTab(app, state) {
  const inTools = tagsOf(String(app.el('#pulls-tools').innerHTML || ''), 'pulls-preview-state-tab').find((t) => t.attrs['data-state'] === state);
  const inBox = tagsOf(screenHtml(app), 'pulls-preview-state-tab').find((t) => t.attrs['data-state'] === state);
  await clickTag(app, inTools || inBox, inTools ? ['#pulls-tools'] : BOXES);
}

// ---- 1. one screen ------------------------------------------------------------------------------------------------

test('#231 the PRs menu opens the new experience with Simulation and Developer modes off: the inbox and the selected PR\'s Details button', async () => {
  const app = await openScreen();
  const html = screenHtml(app);
  assert.deepEqual([entries(html), tagsOf(html, 'pulls-preview-details').length], [[501, 502], 1]);
});

test('#231 the screen groups the open PRs by next step: needYou, agents, waiting, others, in that order', async () => {
  const app = await openScreen({ pulls: [pull(801, { group: 'others' }), pull(802, { group: 'waiting' }), pull(803, { group: 'agents' }), pull(804)] });
  const html = screenHtml(app);
  const groups = [...html.matchAll(/<section\b[^>]*class="[^"]*\bpulls-group\b[^"]*"[^>]*data-group="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual([groups, entries(html)], [['needYou', 'agents', 'waiting', 'others'], [804, 803, 802, 801]]);
});

test('#231 the screen is its section\'s: the PRs view\'s markup is data-testid="pulls-screen"', async () => {
  const app = await openScreen();
  assert.deepEqual([String(app.defs.get('pulls')?.markup || '').includes('data-testid="pulls-screen"'), entries(screenHtml(app)).length], [true, 2]);
});

test('#231 no tab bar: the page has no data-pulls-tab, no pulls-tabs and no pulls-tab-preview', async () => {
  const html = pageMarkup(await openScreen());
  assert.deepEqual([html.includes('data-pulls-tab'), html.includes('data-testid="pulls-tabs"'), html.includes('data-testid="pulls-tab-preview"')], [false, false, false]);
});

test('#231 the old list is gone: no pulls-entry card on the screen, and the new inbox is drawn instead', async () => {
  const app = await openScreen();
  assert.deepEqual([pageMarkup(app).includes('data-testid="pulls-entry"'), entries(screenHtml(app))], [false, [501, 502]]);
});

test('#231 no sample data in the page: window.PullsMockData is undefined', async () => {
  const app = await openScreen();
  assert.equal(app.run('typeof window.PullsMockData'), 'undefined');
});

test('#231 neither index.html (desktop, web) loads views/pulls/mock-data.js', () => {
  const loads = ['apps/desktop/renderer/index.html', 'apps/web/renderer/index.html']
    .map((rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').includes('views/pulls/mock-data.js'));
  assert.deepEqual(loads, [false, false]);
});

test('#231 the sample data file fronts/build/views/pulls/mock-data.js no longer exists', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'fronts', 'build', 'views', 'pulls', 'mock-data.js')), false);
});

test('#231 the Simulation-only switch is gone: window.PullsPreview.enabled is not a function', async () => {
  const app = await openScreen();
  assert.equal(app.run("typeof (window.PullsPreview || {}).enabled"), 'undefined');
});

// ---- 2. nothing lost: Merge, Merge ignoring protection, Close and the stack rule on the selected PR -----------------

test('#231 an open PR that can be merged, merged ignoring protection and closed offers pr-merge, pr-merge-admin and pr-close', async () => {
  const app = await openScreen();
  await select(app, 501);
  assert.deepEqual(enabledActions(screenHtml(app)), ['pr-merge', 'pr-merge-admin', 'pr-close']);
});

test('#231 Merge merges the selected PR with no question: mergePullRequest(project, url, false)', async () => {
  const app = await openScreen();
  await select(app, 501);
  await press(app, 'pr-merge');
  assert.deepEqual([app.callsTo('mergePullRequest')[0] || null, app.asked.length], [['shop', urlOf(501), false], 0]);
});

test('#231 Merge ignoring protection asks first, then mergePullRequest(project, url, true)', async () => {
  const app = await openScreen();
  await select(app, 501);
  await press(app, 'pr-merge-admin');
  assert.deepEqual([app.asked.length > 0, app.callsTo('mergePullRequest')[0] || null], [true, ['shop', urlOf(501), true]]);
});

test('#231 Close asks first, then closePullRequest(project, url)', async () => {
  const app = await openScreen();
  await select(app, 501);
  await press(app, 'pr-close');
  assert.deepEqual([app.asked.length > 0, app.callsTo('closePullRequest')[0] || null], [true, ['shop', urlOf(501)]]);
});

test('#231 a refused confirmation merges and closes nothing', async () => {
  const app = await openScreen({ confirm: false });
  await select(app, 501);
  await press(app, 'pr-merge-admin');
  await press(app, 'pr-close');
  assert.deepEqual([app.asked.length >= 2, app.callsTo('mergePullRequest').length, app.callsTo('closePullRequest').length], [true, 0, 0]);
});

test('#231 after a merge the list is read again and a toast says the PR was merged', async () => {
  const app = await openScreen();
  await select(app, 501);
  const before = app.callsTo('listPullRequests').length;
  await press(app, 'pr-merge');
  await app.settle(30);
  const toast = app.toasts.find((s) => /merged/i.test(s)) || '';
  assert.deepEqual([app.callsTo('mergePullRequest').length > 0, app.callsTo('listPullRequests').length > before, toast.includes('501')], [true, true, true]);
});

test('#231 after a close the list is read again and a toast says the PR was closed', async () => {
  const app = await openScreen();
  await select(app, 501);
  const before = app.callsTo('listPullRequests').length;
  await press(app, 'pr-close');
  await app.settle(30);
  const toast = app.toasts.find((s) => /closed/i.test(s)) || '';
  assert.deepEqual([app.callsTo('closePullRequest').length > 0, app.callsTo('listPullRequests').length > before, toast.includes('501')], [true, true, true]);
});

test('#231 a stack: Merge only on its bottom PR (the engine\'s mergeOptions), Close on both', async () => {
  const notBottom = { merge: false, bypass: false, close: true, blockers: ['stack_below'], ignores: [], askFix: false };
  const app = await openScreen({ pulls: [
    pull(21, { head: 'stage-1', stack: { position: 1, size: 2 }, mergeOptions: { ...ALL, bypass: false } }),
    pull(22, { head: 'stage-2', base: 'stage-1', stack: { position: 2, size: 2 }, mergeOptions: notBottom }),
  ] });
  await select(app, 21);
  const bottom = enabledActions(screenHtml(app));
  await select(app, 22);
  const top = enabledActions(screenHtml(app));
  assert.deepEqual([bottom, top], [['pr-merge', 'pr-close'], ['pr-close']]);
});

test('#231 a merged PR and a closed PR offer none of Merge, Merge ignoring protection and Close', async () => {
  const app = await openScreen();
  await stateTab(app, 'merged');
  await select(app, 601);
  const merged = [entries(screenHtml(app)), enabledActions(screenHtml(app))];
  await stateTab(app, 'closed');
  await select(app, 701);
  const closed = [entries(screenHtml(app)), enabledActions(screenHtml(app))];
  assert.deepEqual([merged, closed], [[[601], []], [[701], []]]);
});

// ---- 2b. Merge and Close from a PR's Details -----------------------------------------------------------------------
// (review of #231) the Details offer the same buttons; once the action went through the screen is back on the list,
// read again (the PR gone from it), with no error, and the menu's count is read again. The count is the sidebar
// entry's badge (pulls.js paintMenu: data-testid pulls-menu-count inserted into the entry, its text the number of
// Need-you PRs): it reads 1 before (501) and 2 after (the platform now answers 502 and 503, both Need you).

// the sidebar entry's badge as last drawn ('' when none was drawn)
function menuCount(app) {
  const inserted = (app.el('nav.sidebar .nav-item[data-view="pulls"]').inserted || []).map(([, html]) => String(html || ''));
  const last = inserted.filter((h) => h.includes('data-testid="pulls-menu-count"')).pop() || '';
  return text(last);
}
const AFTER = [pull(502), pull(503)];
// opens the PR's Details (select it, then its Details button)
async function openDetails(app, number) {
  await select(app, number);
  await press(app, 'pulls-preview-details');
}

test('#231 a PR\'s Details offer Merge, Merge ignoring protection and Close too', async () => {
  const app = await openScreen();
  await openDetails(app, 501);
  const html = screenHtml(app);
  assert.deepEqual([tagsOf(html, 'pull-detail-head').length, enabledActions(html)], [1, ['pr-merge', 'pr-merge-admin', 'pr-close']]);
});

test('#231 Merge from a PR\'s Details: the screen is back on the list read again (the PR gone), no error, the menu\'s count read again', async () => {
  const app = await openScreen({ after: AFTER });
  await openDetails(app, 501);
  const countBefore = menuCount(app);
  await press(app, 'pr-merge');
  await app.settle(40);
  const html = screenHtml(app);
  const errors = ['pull-detail-error', 'pulls-preview-error'].map((id) => tagsOf(html, id).length);
  assert.deepEqual(
    [app.callsTo('mergePullRequest')[0] || null, tagsOf(html, 'pull-detail-head').length, entries(html), errors, countBefore, menuCount(app)],
    [['shop', urlOf(501), false], 0, [502, 503], [0, 0], '1', '2'],
  );
});

test('#231 Close from a PR\'s Details: asked first, then the screen is back on the list read again, no error, the menu\'s count read again', async () => {
  const app = await openScreen({ after: AFTER });
  await openDetails(app, 501);
  await press(app, 'pr-close');
  await app.settle(40);
  const html = screenHtml(app);
  const errors = ['pull-detail-error', 'pulls-preview-error'].map((id) => tagsOf(html, id).length);
  assert.deepEqual(
    [app.asked.length > 0, app.callsTo('closePullRequest')[0] || null, tagsOf(html, 'pull-detail-head').length, entries(html), errors, menuCount(app)],
    [true, ['shop', urlOf(501)], 0, [502, 503], [0, 0], '2'],
  );
});

test('#231 a refused Merge from a PR\'s Details: a toast names the PR and its blockers, no error, the PR still listed', async () => {
  const app = await openScreen({ api: { mergePullRequest: async () => ({ merged: false, blockers: ['checks failing'] }) } });
  await openDetails(app, 501);
  await press(app, 'pr-merge');
  await app.settle(40);
  const html = screenHtml(app);
  const errors = ['pull-detail-error', 'pulls-preview-error'].map((id) => tagsOf(html, id).length);
  const toast = app.toasts.join(' | ');
  assert.deepEqual(
    [app.callsTo('mergePullRequest').length, toast.includes('501'), toast.includes('checks failing'), errors, entries(html).includes(501)],
    [1, true, true, [0, 0], true],
  );
});

// ---- 2c. the empty states (the old list's, kept) --------------------------------------------------------------------
// (review of #231) pulls:list's reason and the header with no project each say why the list is empty, on the screen's
// empty line: data-testid="pulls-preview-empty" with data-reason="none | no_remote | no_cli | no_project" (the old
// list's pulls-empty data-reason, carried over), its text the catalog's (pulls.empty_none, pulls.empty_no_remote,
// pulls.empty_no_cli with the platform's CLI, a "no project" line).

const emptyOf = (app) => tagsOf(screenHtml(app), 'pulls-preview-empty')[0] || { attrs: {}, inner: '' };

test('#231 no open PR at all: the empty line says so (data-reason none)', async () => {
  const e = emptyOf(await openScreen({ pulls: [] }));
  assert.deepEqual([e.attrs['data-reason'], e.inner], ['none', 'This project has no open pull request.']);
});

test('#231 a project with no remote: the empty line says to add one (data-reason no_remote), never "no open pull request"', async () => {
  const e = emptyOf(await openScreen({ answer: { ...project([]), counts: null, reason: 'no_remote' } }));
  assert.deepEqual([e.attrs['data-reason'], e.inner], ['no_remote', 'This project has no remote repository: add one in the project\'s settings to list its pull requests.']);
});

test('#231 no gh on the machine: the empty line names the CLI to install (data-reason no_cli)', async () => {
  const e = emptyOf(await openScreen({ answer: { ...project([]), counts: null, reason: 'no_cli' } }));
  assert.deepEqual([e.attrs['data-reason'], e.inner], ['no_cli', 'gh is not installed or not on the PATH: install it and sign in, then refresh.']);
});

test('#231 no project in the header: the empty line says so (data-reason no_project) and no project\'s PRs are read', async () => {
  // no project at all (with one, the header picks it by itself)
  const app = await openScreen({ storage: {}, api: { listProjects: async () => [] } });
  const e = emptyOf(app);
  const read = app.callsTo('listPullRequests').some((args) => typeof args[0] === 'string' && args[0]);
  assert.deepEqual([e.attrs['data-reason'], /project/i.test(e.inner), /open pull request/i.test(e.inner), read], ['no_project', true, false, false]);
});

// ---- 3. the run's PR card opens the PR on the PRs screen ----------------------------------------------------------

const RUN_PR = pull(42, { title: 'Run PR 42', runId: 'r231', group: 'agents' });
const MONITOR = {
  type: 'pr.monitor', step_id: 'pr_monitor', ts: '2026-12-02T10:00:00.000Z', url: urlOf(42), number: 42, state: 'ready', checked_at: '2026-12-02T10:00:00.000Z',
  ci: { status: 'passed', failed: [] }, review: { status: 'approved', by: ['bob'] }, conflicts: { status: 'none' }, comments: { unanswered: 0 },
  result: { ready: true, blockers: [] }, merge_options: { merge: true, bypass: false, close: true, blockers: [], ignores: [] },
};
const RUN_VIEW = { prMonitor: MONITOR, prFixes: [], run: { id: 'r231', status: 'running' } };

// the app (PRs screen not open) with the Run screen's PR card of run r231 drawn; `list` pulls:list's answer (its
// arguments → the PRs), `view` the run's view
async function openRunCard({ list = () => [pull(501), RUN_PR], view = RUN_VIEW } = {}) {
  const app = loadApp({
    api: {
      listProjects: async () => PROJECTS, getSettings: async () => SETTINGS, appInfo: async () => APP_INFO,
      listPullRequests: async (...args) => ({ projects: [project(list(JSON.stringify(args)))] }),
      [DETAIL_METHOD]: async () => ({ ...DETAIL, body: 'Body of the run PR.' }), [methodOf('pulls:draft', 'pullRequestDraft')]: async () => ({ comments: [] }),
    },
    storage: { 'craftorio.currentProject': 'shop' },
  });
  await app.boot();
  app.sandbox.__runView = view;
  app.run('window.PrMonitorCard.renderRun(window.__runView)');
  await app.settle(10);
  return app;
}
const runCard = (app) => String(app.el('#run-pr-monitor').innerHTML || '');

test('#231 the Run screen\'s PR card offers to open the PR on the PRs screen (pr-open-pulls)', async () => {
  const app = await openRunCard();
  assert.deepEqual([runCard(app).includes('data-testid="pr-monitor-card"'), tagsOf(runCard(app), 'pr-open-pulls').length], [true, 1]);
});

test('#231 the run chat\'s PR card offers to open the PR on the PRs screen (pr-open-pulls)', async () => {
  const app = await openRunCard();
  app.sandbox.__chatCard = { kind: 'pr_card', url: urlOf(42), number: 42, state: 'ready', pr: MONITOR, lines: [], buttons: [], checkedAt: MONITOR.checked_at };
  const html = String(app.run("window.PrMonitorCard.html(window.__chatCard, { item: 'pr-1', runId: 'r231' })") || '');
  assert.deepEqual([html.includes('data-testid="pr-monitor-card"'), tagsOf(html, 'pr-open-pulls').length], [true, 1]);
});

test('#231 the PR card\'s pr-open-pulls shows the PRs screen with that PR selected and its Details open', async () => {
  const app = await openRunCard();
  await clickTag(app, tagsOf(runCard(app), 'pr-open-pulls')[0]);
  await app.settle(40);
  const html = screenHtml(app);
  const detailAsked = app.callsTo(DETAIL_METHOD).some((args) => JSON.stringify(args).includes(urlOf(42)));
  const head = tagsOf(html, 'pull-detail-head').length;
  assert.deepEqual([app.state().view, detailAsked, head, text(html).includes('Run PR 42')], ['pulls', true, 1, true]);
});

// (review of #231) a PR the run's card opens that is not among the open ones (merged since): the Details show its own
// title and its state (Merged), never a placeholder title or "Open", and no Merge / Close. pulls:list answers it in
// the Merged state, or to a search for its number (either way the screen may read it); pulls:detail has no title.
test('#231 the run\'s card opens a merged PR (not in the open list): its Details show its title and Merged, and no Merge / Close', async () => {
  const merged = pull(42, { title: 'Run PR 42', runId: 'r231', state: 'merged', group: 'others', next: { key: 'merged' }, mergedAt: '2026-11-30T10:00:00Z', mergedBy: 'ana', mergeOptions: { merge: false, bypass: false, close: false, blockers: [], ignores: [] } });
  const list = (args) => (args.includes('"merged"') || /"search":"#?42"/.test(args) ? [merged] : [pull(501)]);
  const app = await openRunCard({ list, view: { ...RUN_VIEW, prMonitor: { ...MONITOR, state: 'merged' } } });
  await clickTag(app, tagsOf(runCard(app), 'pr-open-pulls')[0]);
  await app.settle(40);
  const html = screenHtml(app);
  const head = tagsOf(html, 'pull-detail-head').length ? html.slice(html.indexOf('data-testid="pull-detail-head"')) : '';
  const headText = text(head);
  assert.deepEqual(
    [app.state().view, tagsOf(html, 'pull-detail-head').length, headText.includes('Run PR 42'), /\bMerged\b/.test(headText), enabledActions(html)],
    ['pulls', 1, true, true, []],
  );
});
