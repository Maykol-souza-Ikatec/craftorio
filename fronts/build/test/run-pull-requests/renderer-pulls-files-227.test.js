// #227 the PRs screen's Preview tab (fronts/build/views/pulls/pulls-preview.js), a PR's Details: the Files changed
// and Commits tabs draw the platform's files, diffs and commits from pulls:detail (no sample fixture), a
// file opens its diff with line numbers (one absent from the detail's diffs, a large one, loads through pulls:files
// with its path), a commit shows only its changes (pulls:files with the commit), the "Since my review" toggle keeps
// only what changed since the owner's last review, and the viewed mark goes through pulls:viewed.
// The page is the real one (@craftorio/ui-kit/test/renderer-app-harness loads index.html's scripts in a vm sandbox;
// nothing is parsed, the tests read the markup strings the views produce); window.api is stubbed. Acceptance tests,
// written before the code: the view is reached inside each test.
//
// The interface these tests assume (the developer implements it as named where the contract is silent):
//   - window.api's methods are the contract's: pulls:detail's (pullRequestDetail), pulls:files' (before
//     `npm run contract` names it, the stub answers `pullRequestFiles`) called (projectId, url, commit, path) in the
//     contract's params order, pulls:viewed's (stub fallback `pullRequestFileViewed`) called (projectId, url, path,
//     viewed). pulls:detail answers its schema (packages/engine/service/channels/pulls.js, DETAIL) with files, diffs, commits, sinceReview (or
//     sinceReview null: the owner never reviewed).
//   - The Details screen's tabs (existing: data-pp-act="tab" data-value="files" | "commits") draw, in #pulls-preview:
//       data-testid="pull-file"          (Files changed tab) one per file of the detail (or of the chosen commit),
//                                        with data-path, data-status, data-additions, data-deletions,
//                                        data-viewed ("true" | "false"); clicking it (data-pp-act="file"
//                                        data-path="<path>") opens its diff; the path is shown in the text
//       data-testid="pull-file-viewed"   in each file's row, a checkbox with data-pp-act="viewed" data-path and
//                                        data-value = the mark a click sets ("true" when unchecked); `checked` and
//                                        data-viewed="true" when the file is viewed; a click calls pulls:viewed
//       data-testid="pull-diff"          the open file's diff, with data-path and data-commit
//       data-testid="pull-diff-hunk"     one per hunk, its header in the text
//       data-testid="pull-diff-line"     one per line, with data-kind (context | add | del), data-old and data-new
//                                        (the line numbers, "" on the side that has none), the line's text shown
//       data-testid="pull-since-review"  (Files changed and Commits tabs) the "Since my review" toggle,
//                                        data-pp-act="since" data-value="true" (shows only sinceReview's files /
//                                        commits); absent or `disabled` when sinceReview is null
//       data-testid="pull-commit"        (Commits tab) one per commit, with data-sha, data-author, data-ci; the
//                                        message, author and CI status shown; clicking it (data-pp-act="commit"
//                                        data-sha) calls pulls:files with that commit and opens the Files changed
//                                        tab with only that commit's files.
//     A file absent from the detail's diffs (a large one) is loaded on opening with pulls:files (its path) and drawn.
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
// the window.api methods, as the contract names them
const methodOf = (channel, fallback) => contract.entries.find((e) => e.channel === channel)?.method || fallback;
const detailMethod = () => methodOf('pulls:detail', 'pullRequestDetail');
const filesMethod = () => methodOf('pulls:files', 'pullRequestFiles');
const viewedMethod = () => methodOf('pulls:viewed', 'pullRequestFileViewed');

const pull = (number, extra = {}) => ({
  number, title: `Channel PR ${number}`, url: urlOf(number), author: 'eduardo', bot: false, draft: false,
  state: 'open', head: `feat-${number}`, base: 'main', createdAt: '2026-11-20T10:00:00Z', updatedAt: '2026-11-28T10:00:00Z',
  commits: 3, changedFiles: 4, additions: 38, deletions: 12, ci: { status: 'running', passed: 1, total: 2, failed: [] },
  review: { status: 'approved', by: ['ana'] }, conflicts: { status: 'none' }, runId: `r${number}`, stack: null, group: 'needYou', next: { key: 'ready' },
  result: { ready: true, blockers: [] }, mergeOptions: { merge: true, bypass: false, close: true, blockers: [], ignores: [], askFix: true },
  ...extra,
});
const PULLS = [pull(501)];
const LIST = async () => ({ projects: [{ projectId: 'shop', name: 'Shop', platform: 'github', repo: 'https://github.com/acme/shop', error: null, reason: null, counts: { open: 1, merged: 0, closed: 0 }, pulls: PULLS, groups: { needYou: PULLS, waiting: [], others: [] }, nextCursor: null }] });

// files whose paths no sample had; lib/beta.js is large (absent from diffs)
const FILES = [
  { path: 'lib/alpha.js', status: 'modified', additions: 7, deletions: 2, fixRound: 1, viewed: false },
  { path: 'lib/beta.js', status: 'added', additions: 30, deletions: 0, fixRound: null, viewed: false },
  { path: 'docs/gamma.md', status: 'removed', additions: 0, deletions: 9, fixRound: null, viewed: false },
  { path: 'lib/delta.js', status: 'renamed', additions: 1, deletions: 1, fixRound: null, viewed: false },
];
const DIFFS = {
  'lib/alpha.js': { commit: 'c3c3c3c', hunks: [{ header: '@@ -20,3 +20,4 @@ function alpha()', lines: [
    { kind: 'context', old: 20, new: 20, text: 'keep();' },
    { kind: 'del', old: 21, new: null, text: 'oldCall();' },
    { kind: 'add', old: null, new: 21, text: 'newCall(1);' },
    { kind: 'add', old: null, new: 22, text: 'newCall(2);' },
    { kind: 'context', old: 22, new: 23, text: 'done();' },
  ] }] },
  'docs/gamma.md': { commit: 'c3c3c3c', hunks: [{ header: '@@ -1,1 +0,0 @@', lines: [{ kind: 'del', old: 1, new: null, text: '# Gamma' }] }] },
  'lib/delta.js': { commit: 'c3c3c3c', hunks: [{ header: '@@ -1,1 +1,1 @@', lines: [{ kind: 'del', old: 1, new: null, text: 'a' }, { kind: 'add', old: null, new: 1, text: 'b' }] }] },
};
const COMMITS = [
  { sha: 'c1c1c1c', message: 'Start the alpha module', author: 'author-ann', at: '2026-11-20T10:15:00Z', ci: 'passed' },
  { sha: 'c2c2c2c', message: 'Rename delta', author: 'author-ben', at: '2026-11-20T11:15:00Z', ci: 'failed' },
  { sha: 'c3c3c3c', message: 'Tune the alpha call', author: 'author-cid', at: '2026-11-20T12:15:00Z', ci: 'running' },
];
const DETAIL = {
  body: 'Channel body of 501.', labels: [], reviewers: [], run: null, fixRounds: { used: 1, max: 3, tokens: 0 },
  timeline: [{ kind: 'opened', at: '2026-11-20T10:20:00Z', actor: 'eduardo', commits: 3, files: 4 }],
  threads: [], reviews: [], checks: [], reviewDraft: { comments: [] },
  files: FILES, diffs: DIFFS, commits: COMMITS, sinceReview: { commits: ['c3c3c3c'], files: ['lib/alpha.js'] },
};
// pulls:files: commit c2c2c2c → its one file; path lib/beta.js → that file's whole diff
const BETA_DIFF = { commit: 'c3c3c3c', hunks: [{ header: '@@ -0,0 +1,30 @@', lines: Array.from({ length: 30 }, (_, i) => ({ kind: 'add', old: null, new: i + 1, text: `beta line ${i + 1}` })) }] };
const COMMIT_FILES = {
  files: [{ path: 'lib/delta.js', status: 'renamed', additions: 1, deletions: 1, fixRound: null, viewed: false }],
  diffs: { 'lib/delta.js': { ...DIFFS['lib/delta.js'], commit: 'c2c2c2c' } },
};
// commit c1c1c1c → only lib/beta.js, large (absent from its diffs); with the path too → that file's diff at c1c1c1c
const C1_FILES = { files: [{ path: 'lib/beta.js', status: 'added', additions: 30, deletions: 0, fixRound: null, viewed: false }], diffs: {} };
const FILES_ANSWER = async (projectId, url, commit, path) => {
  if (commit === 'c2c2c2c') return COMMIT_FILES;
  if (commit === 'c1c1c1c' && path === 'lib/beta.js') return { files: C1_FILES.files, diffs: { 'lib/beta.js': { ...BETA_DIFF, commit: 'c1c1c1c' } } };
  if (commit === 'c1c1c1c') return C1_FILES;
  if (path === 'lib/beta.js') return { files: FILES, diffs: { 'lib/beta.js': BETA_DIFF } };
  return { files: FILES, diffs: {} };
};

// the PRs screen (#231: opened directly) with PR 501 selected, its Details opened and the tab `tab` chosen; `detail` answers pulls:detail
async function openTab(tab, detail = DETAIL) {
  const app = loadApp({
    api: {
      listProjects: async () => PROJECTS, listPullRequests: LIST, getSettings: async () => SETTINGS, appInfo: async () => APP_INFO,
      [detailMethod()]: async () => detail, [filesMethod()]: FILES_ANSWER, [viewedMethod()]: async () => ({ ok: true }),
    },
    storage: { 'craftorio.currentProject': 'shop' },
  });
  await app.boot();
  app.run("showView('pulls')");
  await app.settle(20);
  await app.click('#pp-entry-501', { dataset: { ppAct: 'select', number: '501' }, within: ['#pulls-preview'] });
  await app.settle(20);
  await app.click('#pp-details', { dataset: { ppAct: 'details' }, within: ['#pulls-preview'] });
  await app.settle(30);
  await act(app, `#pp-tab-${tab}`, { ppAct: 'tab', value: tab });
  return app;
}
// a click on an element of #pulls-preview with that data-pp-act (and its data)
async function act(app, sel, dataset, extra = {}) {
  await app.click(sel, { dataset, within: ['#pulls-preview'], ...extra });
  await app.settle(30);
}
const box = (app) => String(app.el('#pulls-preview').innerHTML || '');
// every tag with data-testid="<id>", in the markup's order: its attributes, and the raw tag under `_tag`
const tagsOf = (html, id) => [...html.matchAll(new RegExp(`<[a-z][a-z0-9]*\\b[^>]*data-testid="${id}"[^>]*>`, 'g'))]
  .map((m) => ({ _tag: m[0], ...Object.fromEntries([...m[0].matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])) }));
// the markup from the tag with data-testid="<id>" to the next tag with the same test id (or the end)
function sectionsOf(html, id) {
  return html.split(`data-testid="${id}"`).slice(1).map((s) => `<x ${s}`);
}
const filePaths = (app) => tagsOf(box(app), 'pull-file').map((f) => f['data-path']);

// ---- Files changed (criterion 1) ---------------------------------------------------------------------------

test('#227 the Files changed tab lists pulls:detail\'s files with their status and +/-', async () => {
  const app = await openTab('files');
  const rows = tagsOf(box(app), 'pull-file').map((f) => [f['data-path'], f['data-status'], f['data-additions'], f['data-deletions']]);
  assert.deepEqual(rows, [
    ['lib/alpha.js', 'modified', '7', '2'],
    ['lib/beta.js', 'added', '30', '0'],
    ['docs/gamma.md', 'removed', '0', '9'],
    ['lib/delta.js', 'renamed', '1', '1'],
  ]);
});

test('#227 opening a file draws its diff: the hunk header and each line with its old and new line numbers', async () => {
  const app = await openTab('files');
  await act(app, '#pp-file-alpha', { ppAct: 'file', path: 'lib/alpha.js' });
  const html = box(app);
  const [diff] = tagsOf(html, 'pull-diff');
  const lines = tagsOf(html, 'pull-diff-line').map((l) => [l['data-kind'], l['data-old'], l['data-new']]);
  assert.deepEqual(
    [diff?.['data-path'], diff?.['data-commit'], text(sectionsOf(html, 'pull-diff-hunk')[0] || '').includes('@@ -20,3 +20,4 @@'), lines, text(html).includes('newCall(2);')],
    ['lib/alpha.js', 'c3c3c3c', true, [['context', '20', '20'], ['del', '21', ''], ['add', '', '21'], ['add', '', '22'], ['context', '22', '23']], true],
  );
});

test('#227 opening a file absent from the detail\'s diffs (a large one) loads it with pulls:files and its path, and draws it', async () => {
  const app = await openTab('files');
  await act(app, '#pp-file-beta', { ppAct: 'file', path: 'lib/beta.js' });
  const asked = app.callsTo(filesMethod()).map((args) => [args[1], args[2] ?? null, args[3]]);
  const html = box(app);
  assert.deepEqual(
    [asked, tagsOf(html, 'pull-diff')[0]?.['data-path'], tagsOf(html, 'pull-diff-line').length, text(html).includes('beta line 30')],
    [[[urlOf(501), null, 'lib/beta.js']], 'lib/beta.js', 30, true],
  );
});

// ---- per commit (criterion 2) ------------------------------------------------------------------------------

test('#227 choosing a commit asks pulls:files for that commit and shows only its files', async () => {
  const app = await openTab('commits');
  await act(app, '#pp-commit-c2', { ppAct: 'commit', sha: 'c2c2c2c' });
  const asked = app.callsTo(filesMethod()).map((args) => [args[1], args[2]]);
  assert.deepEqual([asked, filePaths(app)], [[[urlOf(501), 'c2c2c2c']], ['lib/delta.js']]);
});

test('#227 opening a large file inside a chosen commit loads it with pulls:files, that commit and its path', async () => {
  const app = await openTab('commits');
  await act(app, '#pp-commit-c1', { ppAct: 'commit', sha: 'c1c1c1c' });
  await act(app, '#pp-file-beta', { ppAct: 'file', path: 'lib/beta.js' });
  const asked = app.callsTo(filesMethod()).map((args) => [args[1], args[2] ?? null, args[3] ?? null]);
  const html = box(app);
  const [diff] = tagsOf(html, 'pull-diff');
  assert.deepEqual(
    [asked, filePaths(app), diff?.['data-path'], diff?.['data-commit'], tagsOf(html, 'pull-diff-line').length],
    [[[urlOf(501), 'c1c1c1c', null], [urlOf(501), 'c1c1c1c', 'lib/beta.js']], ['lib/beta.js'], 'lib/beta.js', 'c1c1c1c', 30],
  );
});

// a large file opened inside commit c1c1c1c, then the commit left (All commits, or the Since my review toggle): the
// file is either closed or drawn at the PR's level (read again with pulls:files, no commit, its path); never the
// commit's stale diff, and never "the platform shows no diff" (the platform does show it)
const DIFF_NONE = 'The platform shows no diff for this file';
async function leaveCommitWithLargeFileOpen(leave) {
  const app = await openTab('commits');
  await act(app, '#pp-commit-c1', { ppAct: 'commit', sha: 'c1c1c1c' });
  await act(app, '#pp-file-beta', { ppAct: 'file', path: 'lib/beta.js' });
  await leave(app);
  const html = box(app);
  const diffs = tagsOf(html, 'pull-diff');
  const lastAsk = app.callsTo(filesMethod()).map((args) => [args[2] ?? null, args[3] ?? null]).pop();
  const state = diffs.length === 0 ? 'closed'
    : diffs[0]['data-commit'] === 'c3c3c3c' && tagsOf(html, 'pull-diff-line').length === 30 && JSON.stringify(lastAsk) === JSON.stringify([null, 'lib/beta.js']) ? 'pr-level'
      : `stale:${diffs[0]['data-commit']}`;
  return { noneShown: text(html).includes(DIFF_NONE), state };
}

test('#227 back to All commits with a large file open: the file is not said to have no diff', async () => {
  const { noneShown, state } = await leaveCommitWithLargeFileOpen((app) => act(app, '#pp-commit-clear', { ppAct: 'commit_clear' }));
  assert.deepEqual([noneShown, ['closed', 'pr-level'].includes(state) ? 'ok' : state], [false, 'ok']);
});

test('#227 the Since my review toggle with a large file open from a chosen commit: the file is not said to have no diff', async () => {
  const { noneShown, state } = await leaveCommitWithLargeFileOpen(async (app) => {
    await act(app, '#pp-tab-files', { ppAct: 'tab', value: 'files' });
    await act(app, '#pp-since', { ppAct: 'since', value: 'false' });
  });
  assert.deepEqual([noneShown, ['closed', 'pr-level'].includes(state) ? 'ok' : state], [false, 'ok']);
});

// ---- since my review (criterion 3) -------------------------------------------------------------------------

test('#227 the Since my review toggle shows only sinceReview\'s files in Files changed', async () => {
  const app = await openTab('files');
  const all = filePaths(app);
  await act(app, '#pp-since', { ppAct: 'since', value: 'true' });
  assert.deepEqual([all.length, tagsOf(box(app), 'pull-since-review').length > 0, filePaths(app)], [4, true, ['lib/alpha.js']]);
});

test('#227 the Since my review toggle shows only sinceReview\'s commits in Commits', async () => {
  const app = await openTab('commits');
  const all = tagsOf(box(app), 'pull-commit').map((c) => c['data-sha']);
  await act(app, '#pp-since', { ppAct: 'since', value: 'true' });
  const html = box(app);
  assert.deepEqual(
    [all, tagsOf(html, 'pull-since-review').length > 0, tagsOf(html, 'pull-commit').map((c) => c['data-sha'])],
    [['c1c1c1c', 'c2c2c2c', 'c3c3c3c'], true, ['c3c3c3c']],
  );
});

test('#227 when the owner never reviewed (sinceReview null) the toggle is absent or disabled, and every file is listed', async () => {
  const app = await openTab('files', { ...DETAIL, sinceReview: null });
  const toggles = tagsOf(box(app), 'pull-since-review');
  assert.deepEqual([toggles.every((x) => /\sdisabled(\s|>|=)/.test(x._tag)), filePaths(app).length], [true, 4]);
});

// ---- viewed (criterion 4) ----------------------------------------------------------------------------------

test('#227 marking a file viewed calls pulls:viewed with the PR\'s url, the path and true', async () => {
  const app = await openTab('files');
  const unchecked = tagsOf(box(app), 'pull-file-viewed').find((x) => x['data-path'] === 'lib/alpha.js');
  await act(app, '#pp-viewed-alpha', { ppAct: 'viewed', path: 'lib/alpha.js', value: 'true' }, { checked: true });
  const asked = app.callsTo(viewedMethod()).map((args) => args.slice(1));
  assert.deepEqual([unchecked?.['data-value'], asked], ['true', [[urlOf(501), 'lib/alpha.js', true]]]);
});

test('#227 a file viewed (reopened: the detail says viewed) shows its mark checked', async () => {
  const files = FILES.map((f) => (f.path === 'lib/alpha.js' ? { ...f, viewed: true } : f));
  const app = await openTab('files', { ...DETAIL, files });
  const html = box(app);
  const marks = Object.fromEntries(tagsOf(html, 'pull-file-viewed').map((x) => [x['data-path'], [x['data-viewed'], /\schecked(\s|>|=)/.test(x._tag)]]));
  const rows = Object.fromEntries(tagsOf(html, 'pull-file').map((f) => [f['data-path'], f['data-viewed']]));
  assert.deepEqual(
    [marks['lib/alpha.js'], marks['lib/beta.js'], rows['lib/alpha.js'], rows['lib/beta.js']],
    [['true', true], ['false', false], 'true', 'false'],
  );
});

// ---- Commits (criterion 5) ---------------------------------------------------------------------------------

test('#227 the Commits tab lists pulls:detail\'s commits with their author and CI status', async () => {
  const app = await openTab('commits');
  const rows = tagsOf(box(app), 'pull-commit').map((c) => [c['data-sha'], c['data-author'], c['data-ci']]);
  assert.deepEqual(rows, [['c1c1c1c', 'author-ann', 'passed'], ['c2c2c2c', 'author-ben', 'failed'], ['c3c3c3c', 'author-cid', 'running']]);
});

test('#227 each commit shows its message and author', async () => {
  const app = await openTab('commits');
  const shown = sectionsOf(box(app), 'pull-commit').map((s) => text(s));
  assert.deepEqual(
    COMMITS.map((c, i) => [String(shown[i] || '').includes(c.message), String(shown[i] || '').includes(c.author)]),
    [[true, true], [true, true], [true, true]],
  );
});
