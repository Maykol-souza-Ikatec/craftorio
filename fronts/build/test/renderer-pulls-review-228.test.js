// #228 the PRs screen's Preview tab (fronts/build/views/pulls/pulls-preview.js), a PR's Review: its file list
// switches the shown diff (each button data-testid="pr-review-file", data-pp-act="review-file", data-value=<path>),
// and a file absent from pulls:detail's diffs (a large one) is read alone with pulls:files and its path, once, then
// drawn as the review's diff lines (data-testid="pr-diff-line", data-path, data-line = the new side's number).
// The page is the real one (@craftorio/ui-kit/test/renderer-app-harness loads index.html's scripts in a vm sandbox;
// the tests read the markup strings the views produce); window.api is stubbed with the contract's method names.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');
const contract = require('@craftorio/contract');

const PROJECTS = [{ id: 'shop', name: 'Shop', repo: 'https://github.com/acme/shop' }];
// #231: the new experience is the PRs screen for everyone, Simulation and Developer modes off, no Preview tab
const SETTINGS = { setupDone: true, simulationMode: false, developerMode: false };
// not a simulation-only app (the harness's default appInfo is one, which keeps Simulation mode on)
const APP_INFO = { simulationOnly: false };
const URL = 'https://github.com/acme/shop/pull/501';
const methodOf = (channel) => contract.entries.find((e) => e.channel === channel).method;

const PULL = {
  number: 501, title: 'Channel PR 501', url: URL, author: 'eduardo', bot: false, draft: false,
  state: 'open', head: 'feat-501', base: 'main', createdAt: '2026-11-20T10:00:00Z', updatedAt: '2026-11-28T10:00:00Z',
  commits: 1, changedFiles: 3, additions: 38, deletions: 3, ci: { status: 'passed', passed: 1, total: 1, failed: [] },
  review: { status: 'none', by: [] }, conflicts: { status: 'none' }, runId: null, stack: null, group: 'needYou', next: { key: 'ready' },
  result: { ready: true, blockers: [] }, mergeOptions: { merge: true, bypass: false, close: true, blockers: [], ignores: [], askFix: false },
};
const LIST = async () => ({ projects: [{ projectId: 'shop', name: 'Shop', platform: 'github', repo: 'https://github.com/acme/shop', error: null, reason: null, counts: { open: 1, merged: 0, closed: 0 }, pulls: [PULL], groups: { needYou: [PULL], waiting: [], others: [] }, nextCursor: null }] });

// lib/alpha.js and docs/gamma.md come with the detail's diffs; lib/beta.js is large (absent from them)
const FILES = [
  { path: 'lib/alpha.js', status: 'modified', additions: 2, deletions: 1, fixRound: null, viewed: false },
  { path: 'docs/gamma.md', status: 'modified', additions: 1, deletions: 1, fixRound: null, viewed: false },
  { path: 'lib/beta.js', status: 'added', additions: 30, deletions: 0, fixRound: null, viewed: false },
];
const DIFFS = {
  'lib/alpha.js': { commit: 'c1c1c1c', hunks: [{ header: '@@ -20,2 +20,3 @@', lines: [
    { kind: 'context', old: 20, new: 20, text: 'keep();' },
    { kind: 'del', old: 21, new: null, text: 'oldCall();' },
    { kind: 'add', old: null, new: 21, text: 'newCall(1);' },
    { kind: 'add', old: null, new: 22, text: 'newCall(2);' },
  ] }] },
  'docs/gamma.md': { commit: 'c1c1c1c', hunks: [{ header: '@@ -4,1 +4,1 @@', lines: [
    { kind: 'del', old: 4, new: null, text: '# Old gamma title' },
    { kind: 'add', old: null, new: 4, text: '# Gamma title' },
  ] }] },
};
const BETA_DIFF = { commit: 'c1c1c1c', hunks: [{ header: '@@ -0,0 +1,30 @@', lines: Array.from({ length: 30 }, (_, i) => ({ kind: 'add', old: null, new: i + 1, text: `beta line ${i + 1}` })) }] };
const DETAIL = {
  body: 'Channel body of 501.', labels: [], reviewers: [], run: null, fixRounds: { used: 0, max: 3, tokens: 0 },
  timeline: [{ kind: 'opened', at: '2026-11-20T10:20:00Z', actor: 'eduardo', commits: 1, files: 3 }],
  threads: [], reviews: [], checks: [], reviewDraft: { comments: [] },
  files: FILES, diffs: DIFFS, commits: [{ sha: 'c1c1c1c', message: 'Add beta', author: 'eduardo', at: '2026-11-20T10:15:00Z', ci: 'passed' }],
  sinceReview: null,
};
const READ_BETA = async (projectId, url, commit, path) => (path === 'lib/beta.js' ? { files: FILES, diffs: { 'lib/beta.js': BETA_DIFF } } : { files: FILES, diffs: {} });

// the PRs screen (#231: opened directly) with PR 501's Review open; `files` answers pulls:files
async function openReview(files = READ_BETA) {
  const app = loadApp({
    api: {
      listProjects: async () => PROJECTS, listPullRequests: LIST, getSettings: async () => SETTINGS, appInfo: async () => APP_INFO,
      [methodOf('pulls:detail')]: async () => DETAIL,
      [methodOf('pulls:files')]: files,
      [methodOf('pulls:draft')]: async () => ({ comments: [] }),
    },
    storage: { 'craftorio.currentProject': 'shop' },
  });
  await app.boot();
  app.run("showView('pulls')");
  await app.settle(20);
  await act(app, '#pp-entry-501', { ppAct: 'select', number: '501' });
  await act(app, '#pp-details', { ppAct: 'details' });
  await act(app, '#pp-review', { ppAct: 'review' });
  return app;
}
async function act(app, sel, dataset) {
  await app.click(sel, { dataset, within: ['#pulls-preview'] });
  await app.settle(30);
}
const chooseFile = (app, path) => act(app, `#pp-review-file-${path.replace(/\W/g, '-')}`, { ppAct: 'review-file', value: path, path });
const box = (app) => String(app.el('#pulls-preview').innerHTML || '');
const tagsOf = (html, id) => [...html.matchAll(new RegExp(`<[a-z][a-z0-9]*\\b[^>]*data-testid="${id}"[^>]*>`, 'g'))]
  .map((m) => Object.fromEntries([...m[0].matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])));
// the diff shown: [path, line] of each pr-diff-line (a removed line has no new-side number: '')
const diffLines = (app) => tagsOf(box(app), 'pr-diff-line').map((l) => [l['data-path'], l['data-line']]);
const pressedFile = (app) => tagsOf(box(app), 'pr-review-file').filter((f) => f['aria-pressed'] === 'true').map((f) => f['data-path']);
const filesReads = (app) => app.callsTo(methodOf('pulls:files')).map((args) => [args[1], args[2] ?? null, args[3] ?? null]);

test('#228 the review opens on the first file with a diff and lists every changed file', async () => {
  const app = await openReview();
  assert.deepEqual(
    [tagsOf(box(app), 'pr-review-file').map((f) => f['data-path']), pressedFile(app), diffLines(app)],
    [['lib/alpha.js', 'docs/gamma.md', 'lib/beta.js'], ['lib/alpha.js'], [['lib/alpha.js', '20'], ['lib/alpha.js', ''], ['lib/alpha.js', '21'], ['lib/alpha.js', '22']]],
  );
});

test('#228 choosing another file in the review shows that file\'s diff, without reading it again', async () => {
  const app = await openReview();
  await chooseFile(app, 'docs/gamma.md');
  const html = box(app);
  assert.deepEqual(
    [pressedFile(app), diffLines(app), text(html).includes('# Gamma title'), text(html).includes('newCall(2);'), filesReads(app)],
    [['docs/gamma.md'], [['docs/gamma.md', ''], ['docs/gamma.md', '4']], true, false, []],
  );
});

test('#228 choosing a large file in the review reads it with pulls:files and its path, and draws its lines', async () => {
  const app = await openReview();
  await chooseFile(app, 'lib/beta.js');
  const lines = diffLines(app);
  assert.deepEqual(
    [filesReads(app), pressedFile(app), lines.length, lines[0], lines[29], text(box(app)).includes('beta line 30')],
    [[[URL, null, 'lib/beta.js']], ['lib/beta.js'], 30, ['lib/beta.js', '1'], ['lib/beta.js', '30'], true],
  );
});

test('#228 a large file already read is shown again from what was read, without a second pulls:files call', async () => {
  const app = await openReview();
  await chooseFile(app, 'lib/beta.js');
  await chooseFile(app, 'lib/alpha.js');
  await chooseFile(app, 'lib/beta.js');
  assert.deepEqual([filesReads(app).length, diffLines(app).length, pressedFile(app)], [1, 30, ['lib/beta.js']]);
});

test('#228 a large file whose read fails shows no other file\'s diff in its place', async () => {
  const app = await openReview(async () => ({ error: 'HTTP 502: Bad Gateway' }));
  await chooseFile(app, 'lib/beta.js');
  assert.deepEqual([filesReads(app).length, pressedFile(app), diffLines(app)], [1, ['lib/beta.js'], []]);
});
