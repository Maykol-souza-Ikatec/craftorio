// #227 the PRs screen's Files changed and Commits from the platform (not the worktree), and what changed since the
// owner's last review: pulls:detail answers them too, the new channel pulls:files loads one commit's changes or one
// (large) file's whole diff, the new channel pulls:viewed keeps the owner's "viewed" mark per PR and file.
// Acceptance tests, written before the code: the channels are reached inside each test.
// Seams (as pull-detail-226.test.js): the service on a scratch workspace (../service/helpers makeService) with one
// project on github.com/acme/shop, the platform's CLI through the host's readPrJson (the fake gh below), a finished
// run that opened PR 11 written to the workspace's runs (events.jsonl) with two fixed rounds carrying their commit.
// Under the test runner every service call is also checked against the channel's schema.result.
// The contract is pulls:detail's schema (packages/engine/service/channels/pulls.js, DETAIL): files, diffs, commits, sinceReview.
// The interface these tests assume (the developer implements it as named):
//   - pulls:detail({ projectId, url }) ALSO answers
//       files: [{ path, status: modified | added | removed | renamed, additions, deletions, fixRound, viewed }]
//         read from `gh api repos/<owner>/<repo>/pulls/<n>/files` (a query string or --paginate allowed): GitHub's
//         REST array [{ filename, status, additions, deletions, changes, patch, previous_filename? }];
//       diffs: { [path]: { commit, hunks: [{ header, lines: [{ kind: context | add | del, old, new, text }] }] } }
//         parsed from each file's patch: header = the whole `@@ -a,b +c,d @@ ctx` line, text without the leading
//         `+` / `-` / space, old / new the line numbers (null on the side that has none), commit = the PR head
//         commit's 7-char sha. A LARGE file (patch over 1000 lines) is left out of diffs (still in files) and loads
//         per file through pulls:files;
//       fixRound: for a run's PR, each pr.fix event with status fixed and a commit marks the files that commit touched
//         (the per-commit endpoint below) with its round, the latest round wins; other files, and a PR no run
//         opened → null;
//       commits: [{ sha (7 chars), message (messageHeadline), author (login, as actorOf), at (committedDate),
//         ci: passed | failed | running }] from `gh pr view --json commits`; ci per commit from
//         `gh api repos/acme/shop/commits/<sha>/check-runs` → { total_count, check_runs: [{ name, status, conclusion }] }
//         (any failure / cancelled / timed_out → failed; any not completed → running; else passed); the fake also
//         answers `.../commits/<sha>/status` → { state: success | failure | pending } consistently;
//       sinceReview: { commits: [sha7], files: [path] } | null: the owner is the platform's logged-in user
//         (`gh api user` → { login }); their last review = their latest entry in the PR's `reviews` (any state);
//         commits = those committed after its submittedAt; files = the union of those commits' files (per-commit
//         endpoint). The owner never reviewed → null;
//       viewed: the owner's mark kept by the app per PR and file (in the workspace).
//   - the per-commit endpoint: `gh api repos/acme/shop/commits/<sha>` → { sha, commit: { message },
//     files: [{ filename, status, additions, deletions, patch }] } (the fake takes a full sha or its 7-char prefix);
//   - pulls:files({ projectId, url, commit?, path? }) → { files, diffs }: with commit, only that commit's files and
//     diffs (diff commit = that sha7); with path, diffs holds only that file, even a large one (all its lines); a PR
//     the platform cannot read → { error } (no rejection);
//   - pulls:viewed({ projectId, url, path, viewed: boolean }) → resolves; afterwards pulls:detail's and pulls:files's
//     entry for that path has viewed: true (false clears it); the mark is per PR.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const projects = require('../../domains/project/projects');
const { makeService } = require('../service/helpers');

const REPO = 'https://github.com/acme/shop';
const urlOf = (n) => `${REPO}/pull/${n}`;
const RUN = '20261120-100000-pull227';
const at = (hhmm) => `2026-11-20T${hhmm}:00Z`;
const full = (sha7) => `${sha7}${'0'.repeat(33)}`; // a 40-char sha
const NOT_FOUND = (n) => `GraphQL: Could not resolve to a PullRequest with the number of ${n}. (repository.pullRequest)`;
const API_NOT_FOUND = 'gh: Not Found (HTTP 404)';

// ---- patches (GitHub's `patch`: no trailing newline) --------------------------------------------------------
const numbered = (n, mark, fmt) => Array.from({ length: n }, (_, i) => `${mark}${fmt(i + 1)}`);
const patch = (header, lines) => [header, ...lines].join('\n');
// src/menu.js in the PR: two hunks, context / del / add
const MENU_PATCH = patch('@@ -10,3 +10,5 @@ function menu()', [
  ' const a = 1;', '-const b = 2;', '+const b = 3;', '+const c = 4;', '+const d = 5;', ' return a;',
  '@@ -40,2 +42,3 @@ function close()', ' x();', '+y();', ' z();',
]);
const BIG_LINES = 1200; // over 1000 lines: a large file
const BIG_PATCH = patch(`@@ -0,0 +1,${BIG_LINES} @@`, numbered(BIG_LINES, '+', (i) => `  "k${i}": ${i},`));
const PR11_FILES = [
  { filename: 'src/count.js', status: 'added', additions: 12, deletions: 0, changes: 12, patch: patch('@@ -0,0 +1,12 @@', numbered(12, '+', (i) => `count ${i}`)) },
  { filename: 'src/old-count.js', status: 'removed', additions: 0, deletions: 20, changes: 20, patch: patch('@@ -1,20 +0,0 @@', numbered(20, '-', (i) => `old ${i}`)) },
  { filename: 'src/menu.js', status: 'modified', additions: 4, deletions: 1, changes: 5, patch: MENU_PATCH },
  { filename: 'docs/guide.md', previous_filename: 'docs/old-guide.md', status: 'renamed', additions: 2, deletions: 1, changes: 3, patch: patch('@@ -1,3 +1,4 @@', [' # Guide', '-Old intro.', '+New intro.', '+More.', ' End.']) },
  { filename: 'src/big.json', status: 'added', additions: BIG_LINES, deletions: 0, changes: BIG_LINES, patch: BIG_PATCH },
  { filename: 'test/count.test.js', status: 'added', additions: 5, deletions: 0, changes: 5, patch: patch('@@ -0,0 +1,5 @@', numbered(5, '+', (i) => `test ${i}`)) },
];
const ONE_LINE = (from, to) => patch('@@ -1,1 +1,1 @@', [`-${from}`, `+${to}`]);
const PR12_FILES = [{ filename: 'src/menu.js', status: 'modified', additions: 1, deletions: 1, changes: 2, patch: ONE_LINE('const b = 2;', 'const b = 9;') }];
const PR14_FILES = [{ filename: 'package.json', status: 'modified', additions: 1, deletions: 1, changes: 2, patch: ONE_LINE('"electron": "33.2.0"', '"electron": "33.3.1"') }];
const FILES = { 11: PR11_FILES, 12: PR12_FILES, 14: PR14_FILES };

// ---- commits: the PR's (gh pr view) and the per-commit endpoint's files and checks --------------------------
const run = (name, status, conclusion) => ({ name, status, conclusion });
const COMMITS = {
  // PR 11: aaa1111 adds and removes, bbb2222 is fix round 1, ccc3333 fix round 2, eee5555 a person's
  aaa1111: { message: 'Add the PRs count', hhmm: '10:15', login: 'craftorio-bot', checks: [run('test', 'completed', 'success')], state: 'success', files: [
    { filename: 'src/count.js', status: 'added', additions: 10, deletions: 0, patch: patch('@@ -0,0 +1,10 @@', numbered(10, '+', (i) => `count ${i}`)) },
    { filename: 'src/old-count.js', status: 'removed', additions: 0, deletions: 20, patch: patch('@@ -1,20 +0,0 @@', numbered(20, '-', (i) => `old ${i}`)) },
  ] },
  bbb2222: { message: 'Repaint the count after a language change', hhmm: '11:15', login: 'craftorio-bot', checks: [run('test', 'completed', 'failure'), run('lint', 'completed', 'success')], state: 'failure', files: [
    { filename: 'src/count.js', status: 'modified', additions: 2, deletions: 1, patch: patch('@@ -3,3 +3,4 @@', [' a', '-b', '+B', '+C', ' c']) },
    { filename: 'src/menu.js', status: 'modified', additions: 1, deletions: 0, patch: patch('@@ -10,2 +10,3 @@', [' const a = 1;', '+const c = 4;', ' return a;']) },
  ] },
  ccc3333: { message: 'Rename the guide', hhmm: '12:30', login: 'craftorio-bot', checks: [run('test', 'completed', 'success')], state: 'success', files: [
    { filename: 'docs/guide.md', status: 'renamed', additions: 2, deletions: 1, patch: patch('@@ -1,3 +1,4 @@', [' # Guide', '-Old intro.', '+New intro.', '+More.', ' End.']) },
    { filename: 'src/menu.js', status: 'modified', additions: 3, deletions: 1, patch: MENU_PATCH },
  ] },
  eee5555: { message: 'Add the big table and its test', hhmm: '12:50', login: 'carol', checks: [run('test', 'in_progress', null), run('lint', 'completed', 'success')], state: 'pending', files: [
    { filename: 'src/big.json', status: 'added', additions: BIG_LINES, deletions: 0, patch: BIG_PATCH },
    { filename: 'test/count.test.js', status: 'added', additions: 5, deletions: 0, patch: patch('@@ -0,0 +1,5 @@', numbered(5, '+', (i) => `test ${i}`)) },
  ] },
  // PR 12's commit has no CI at all: no check run, and its combined status answers as GitHub does then (pending,
  // no statuses, total_count 0): nothing ran, nothing failed
  fff6666: { message: 'Tweak the menu', hhmm: '09:30', login: 'dave', checks: [], state: 'pending', files: PR12_FILES },
  ddd4444: { message: 'Bump electron from 33.2.0 to 33.3.1', hhmm: '08:59', login: 'app/dependabot', checks: [run('test', 'completed', 'success')], state: 'success', files: PR14_FILES },
};
const prCommit = (sha7) => {
  const c = COMMITS[sha7];
  return { oid: full(sha7), messageHeadline: c.message, messageBody: '', authoredDate: at(c.hhmm), committedDate: at(c.hhmm), authors: [{ login: c.login, name: c.login, email: `${c.login}@example.com` }] };
};
const review = (id, login, state, hhmm) => ({ id, author: { login }, state, body: `${state} by ${login}`, submittedAt: at(hhmm) });

// ---- the PRs (gh pr view) ---------------------------------------------------------------------------------
const pr = (number, extra) => ({
  number, url: urlOf(number), state: 'OPEN', isDraft: false, body: `PR ${number}`, labels: [], comments: [], latestReviews: [], reviewRequests: [],
  createdAt: at('09:00'), updatedAt: at('13:00'), headRefName: `feat-${number}`, baseRefName: 'main', statusCheckRollup: [], ...extra,
});
// PR 11: the owner (eduardo, the logged-in user) reviewed at 11:00 and last at 11:40; ana reviewed later (12:40)
const PR11 = pr(11, {
  title: 'Fix the PRs count', author: { login: 'craftorio-bot', is_bot: false }, createdAt: at('10:20'),
  commits: ['aaa1111', 'bbb2222', 'ccc3333', 'eee5555'].map(prCommit), changedFiles: PR11_FILES.length,
  reviews: [review('R1', 'eduardo', 'CHANGES_REQUESTED', '11:00'), review('R2', 'eduardo', 'COMMENTED', '11:40'), review('R3', 'ana', 'APPROVED', '12:40')],
});
// PR 12: a person's, touches src/menu.js too; PR 14: Dependabot's, no run, reviewed by ana only (never by the owner)
const PR12 = pr(12, { title: 'Tweak the menu', author: { login: 'dave', is_bot: false }, commits: [prCommit('fff6666')], changedFiles: 1, reviews: [] });
const PR14 = pr(14, { title: 'Bump electron', author: { login: 'app/dependabot', is_bot: true }, commits: [prCommit('ddd4444')], changedFiles: 1, reviews: [review('R9', 'ana', 'COMMENTED', '09:10')] });
const PULLS = [PR11, PR12, PR14];

// the fake gh: `gh pr view` answers the fields asked; `gh api` answers the user, a PR's files, a commit, its
// check runs and its status; an unknown PR or commit: gh's not-found error
function fakeGh() {
  const numberOf = (ref) => Number((/(\d+)\/?$/.exec(String(ref || '')) || [])[1]);
  const commitOf = (sha) => {
    const key = Object.keys(COMMITS).find((k) => String(sha).length >= 7 && full(k).startsWith(String(sha)));
    if (!key) throw new Error(API_NOT_FOUND);
    return [key, COMMITS[key]];
  };
  const api = (args) => {
    const all = args.map(String);
    const has = (re) => all.map((a) => re.exec(a)).find(Boolean);
    if (has(/^\/?user(\?|$)/)) return { login: 'eduardo', id: 1, type: 'User' };
    let m = has(/repos\/acme\/shop\/pulls\/(\d+)\/files/);
    if (m) {
      if (!FILES[m[1]]) throw new Error(API_NOT_FOUND);
      return FILES[m[1]];
    }
    m = has(/repos\/acme\/shop\/commits\/([0-9a-f]+)\/check-runs/);
    if (m) {
      const [, c] = commitOf(m[1]);
      return { total_count: c.checks.length, check_runs: c.checks };
    }
    m = has(/repos\/acme\/shop\/commits\/([0-9a-f]+)\/status/);
    if (m) {
      const [, c] = commitOf(m[1]);
      return { state: c.state, statuses: [], total_count: c.checks.length ? 1 : 0 };
    }
    m = has(/repos\/acme\/shop\/commits\/([0-9a-f]+)(\?|$)/);
    if (m) {
      const [key, c] = commitOf(m[1]);
      return { sha: full(key), commit: { message: c.message }, files: c.files };
    }
    return {};
  };
  const reader = async (cli, args = []) => {
    if (args[0] === 'api') return api(args);
    if (args[0] === 'pr' && args[1] === 'view') {
      const n = numberOf(args[2]);
      const found = PULLS.find((p) => p.number === n);
      if (!found) throw new Error(NOT_FOUND(n));
      const i = args.indexOf('--json');
      if (i < 0) return found;
      const keys = String(args[i + 1]).split(',');
      return Object.fromEntries(keys.filter((k) => k in found).map((k) => [k, found[k]]));
    }
    if (args[0] === 'pr' && args[1] === 'list') return PULLS;
    return {};
  };
  return { reader };
}

// a finished run (workflow Fix, issue #902) that opened PR 11 and took two fix rounds from it: round 1 fixed with
// commit bbb2222 (src/count.js, src/menu.js), round 2 fixed with commit ccc3333 (docs/guide.md, src/menu.js)
function writeRun(ws, projectId) {
  const runDir = path.join(ws.runs, RUN);
  fs.mkdirSync(runDir, { recursive: true });
  const events = [
    { ts: at('10:00'), type: 'workflow.started', workflow: 'Fix', project_id: projectId, issues: [{ number: 902, title: 'The PRs count is lost' }], inputs: { mode: 'remote' }, mock: false, run_dir: runDir },
    { ts: at('10:19'), type: 'step.started', step_id: 'pr_open', step_type: 'action' },
    { ts: at('10:20'), type: 'step.finished', step_id: 'pr_open', duration_ms: 60000, output: { pr_url: urlOf(11), pr_number: 11 } },
    { ts: at('11:05'), type: 'pr.fix', step_id: 'pr_monitor', url: urlOf(11), round: 1, status: 'requested', ids: ['R1'], note: '', requests: [], by: 'eduardo' },
    { ts: at('11:20'), type: 'pr.fix', step_id: 'pr_monitor', url: urlOf(11), round: 1, status: 'fixed', ids: ['R1'], note: '', requests: [], commit: 'bbb2222', tokens: 18000 },
    { ts: at('12:20'), type: 'pr.fix', step_id: 'pr_monitor', url: urlOf(11), round: 2, status: 'requested', ids: ['R2'], note: '', requests: [], by: 'eduardo' },
    { ts: at('12:35'), type: 'pr.fix', step_id: 'pr_monitor', url: urlOf(11), round: 2, status: 'fixed', ids: ['R2'], note: '', requests: [], commit: 'ccc3333', tokens: 9000 },
  ];
  fs.writeFileSync(path.join(runDir, 'events.jsonl'), `${events.map((e, i) => JSON.stringify({ seq: i + 1, run_id: RUN, ...e })).join('\n')}\n`);
}

async function setup(t) {
  const { reader } = fakeGh();
  const { service, api } = makeService(t, { readPrJson: (cli, args) => reader(cli, args) });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'service-pulls-227-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  projects.updateProject(service.workspace().projects, p.id, { repo: REPO });
  writeRun(service.workspace(), p.id);
  // the channels are reached through these (they do not exist before the change)
  const detail = (n) => {
    assert.equal(typeof api['pulls:detail'], 'function', 'the service has a pulls:detail channel');
    return api['pulls:detail']({ projectId: p.id, url: urlOf(n) });
  };
  const files = (n, extra = {}) => {
    assert.equal(typeof api['pulls:files'], 'function', 'the service has a pulls:files channel');
    return api['pulls:files']({ projectId: p.id, url: urlOf(n), ...extra });
  };
  const viewed = (n, file, value) => {
    assert.equal(typeof api['pulls:viewed'], 'function', 'the service has a pulls:viewed channel');
    return api['pulls:viewed']({ projectId: p.id, url: urlOf(n), path: file, viewed: value });
  };
  return { detail, files, viewed };
}
// { path: [status, additions, deletions] } of a files list
const byPath = (list) => Object.fromEntries((Array.isArray(list) ? list : []).map((f) => [f.path, [f.status, f.additions, f.deletions]]));
// a diff's hunks with only the contract's fields
const hunksOf = (diff) => (diff?.hunks || []).map((h) => ({ header: h.header, lines: (h.lines || []).map((l) => ({ kind: l.kind, old: l.old, new: l.new, text: l.text })) }));
const entry = (list, file) => (Array.isArray(list) ? list : []).find((f) => f.path === file);
const sameTime = (a, b) => Date.parse(a) === Date.parse(b);

// ---- Files changed (criterion 1) ---------------------------------------------------------------------------

test('#227 pulls:detail lists the PR\'s files from the platform, each with its status and +/- (added, removed, renamed, modified)', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  assert.deepEqual(byPath(d?.files), {
    'src/count.js': ['added', 12, 0],
    'src/old-count.js': ['removed', 0, 20],
    'src/menu.js': ['modified', 4, 1],
    'docs/guide.md': ['renamed', 2, 1],
    'src/big.json': ['added', 1200, 0],
    'test/count.test.js': ['added', 5, 0],
  });
});

test('#227 a file\'s diff: its hunks with their header and each line\'s kind, old and new line numbers and text, from the head commit', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const diff = d?.diffs?.['src/menu.js'];
  assert.deepEqual([diff?.commit, hunksOf(diff)], ['eee5555', [
    { header: '@@ -10,3 +10,5 @@ function menu()', lines: [
      { kind: 'context', old: 10, new: 10, text: 'const a = 1;' },
      { kind: 'del', old: 11, new: null, text: 'const b = 2;' },
      { kind: 'add', old: null, new: 11, text: 'const b = 3;' },
      { kind: 'add', old: null, new: 12, text: 'const c = 4;' },
      { kind: 'add', old: null, new: 13, text: 'const d = 5;' },
      { kind: 'context', old: 12, new: 14, text: 'return a;' },
    ] },
    { header: '@@ -40,2 +42,3 @@ function close()', lines: [
      { kind: 'context', old: 40, new: 42, text: 'x();' },
      { kind: 'add', old: null, new: 43, text: 'y();' },
      { kind: 'context', old: 41, new: 44, text: 'z();' },
    ] },
  ]]);
});

test('#227 a large file (patch over 1000 lines) is in the files but left out of pulls:detail\'s diffs', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  assert.deepEqual(
    [entry(d?.files, 'src/big.json')?.additions, d?.diffs != null && typeof d.diffs === 'object', 'src/big.json' in (d?.diffs || {}), 'src/menu.js' in (d?.diffs || {})],
    [1200, true, false, true],
  );
});

test('#227 pulls:files with a path loads that one file\'s whole diff, even a large one', async (t) => {
  const { files } = await setup(t);
  const r = await files(11, { path: 'src/big.json' });
  const lines = hunksOf(r?.diffs?.['src/big.json']).flatMap((h) => h.lines);
  assert.deepEqual(
    [Object.keys(r?.diffs || {}), lines.length, lines[0], lines[1199]],
    [['src/big.json'], 1200, { kind: 'add', old: null, new: 1, text: '  "k1": 1,' }, { kind: 'add', old: null, new: 1200, text: '  "k1200": 1200,' }],
  );
});

// ---- per commit (criterion 2) ------------------------------------------------------------------------------

test('#227 pulls:files with a commit gives only that commit\'s files, with its +/-', async (t) => {
  const { files } = await setup(t);
  const r = await files(11, { commit: 'bbb2222' });
  assert.deepEqual(byPath(r?.files), { 'src/count.js': ['modified', 2, 1], 'src/menu.js': ['modified', 1, 0] });
});

test('#227 pulls:files with a commit gives that commit\'s diffs, each naming the commit', async (t) => {
  const { files } = await setup(t);
  const r = await files(11, { commit: 'bbb2222' });
  const diffs = r?.diffs || {};
  assert.deepEqual(
    [Object.keys(diffs).sort(), Object.values(diffs).map((x) => x?.commit), hunksOf(diffs['src/count.js'])],
    [['src/count.js', 'src/menu.js'], ['bbb2222', 'bbb2222'], [{ header: '@@ -3,3 +3,4 @@', lines: [
      { kind: 'context', old: 3, new: 3, text: 'a' },
      { kind: 'del', old: 4, new: null, text: 'b' },
      { kind: 'add', old: null, new: 4, text: 'B' },
      { kind: 'add', old: null, new: 5, text: 'C' },
      { kind: 'context', old: 5, new: 6, text: 'c' },
    ] }]],
  );
});

// ---- the agents' round per file (criterion 1, files[].fixRound) ----------------------------------------

test('#227 a run\'s PR: each file names the fix round whose commit last touched it, null for the others', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const rounds = Object.fromEntries((d?.files || []).map((f) => [f.path, f.fixRound]));
  assert.deepEqual(rounds, {
    'src/count.js': 1, // round 1 (bbb2222)
    'src/old-count.js': null,
    'src/menu.js': 2, // rounds 1 and 2: the latest wins
    'docs/guide.md': 2, // round 2 (ccc3333)
    'src/big.json': null,
    'test/count.test.js': null,
  });
});

test('#227 a PR no run opened (Dependabot\'s): its files have no fix round', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(14);
  assert.deepEqual((d?.files || []).map((f) => [f.path, f.fixRound]), [['package.json', null]]);
});

// ---- Commits (criterion 5) ---------------------------------------------------------------------------------

test('#227 pulls:detail lists the commits with their short sha, message, author and CI status (passed, failed, running)', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  assert.deepEqual((d?.commits || []).map((c) => [c.sha, c.message, c.author, c.ci]), [
    ['aaa1111', 'Add the PRs count', 'craftorio-bot', 'passed'],
    ['bbb2222', 'Repaint the count after a language change', 'craftorio-bot', 'failed'],
    ['ccc3333', 'Rename the guide', 'craftorio-bot', 'passed'],
    ['eee5555', 'Add the big table and its test', 'carol', 'running'],
  ]);
});

test('#227 a commit with no CI (no check run, a pending status with no statuses) reads passed, not running', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(12);
  assert.deepEqual((d?.commits || []).map((c) => [c.sha, c.ci]), [['fff6666', 'passed']]);
});

test('#227 each commit carries its time', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const times = (d?.commits || []).map((c) => c.at);
  assert.deepEqual(
    [times.length, sameTime(times[0], at('10:15')), sameTime(times[1], at('11:15')), sameTime(times[2], at('12:30')), sameTime(times[3], at('12:50'))],
    [4, true, true, true, true],
  );
});

// ---- since my review (criterion 3) -------------------------------------------------------------------------

test('#227 sinceReview: the commits after the owner\'s last review (another person\'s later review does not count)', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  // eduardo last reviewed at 11:40 (ana's 12:40 review is not the owner's): ccc3333 (12:30) and eee5555 (12:50)
  assert.deepEqual(d?.sinceReview?.commits, ['ccc3333', 'eee5555']);
});

test('#227 sinceReview: the files those commits touched', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  assert.deepEqual([...(d?.sinceReview?.files || [])].sort(), ['docs/guide.md', 'src/big.json', 'src/menu.js', 'test/count.test.js']);
});

test('#227 sinceReview is null when the owner never reviewed the PR (others did)', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(14);
  assert.deepEqual([d?.error ?? null, d != null && 'sinceReview' in d, d?.sinceReview], [null, true, null]);
});

// ---- viewed (criterion 4) ----------------------------------------------------------------------------------

test('#227 a file marked viewed reads viewed on pulls:detail and pulls:files; the same path on another PR does not', async (t) => {
  const { detail, files, viewed } = await setup(t);
  const before = entry((await detail(11))?.files, 'src/menu.js')?.viewed;
  await viewed(11, 'src/menu.js', true);
  const d11 = await detail(11);
  const f11 = await files(11, { path: 'src/menu.js' });
  const d12 = await detail(12);
  assert.deepEqual(
    [before, entry(d11?.files, 'src/menu.js')?.viewed, entry(d11?.files, 'src/count.js')?.viewed, entry(f11?.files, 'src/menu.js')?.viewed, entry(d12?.files, 'src/menu.js')?.viewed],
    [false, true, false, true, false],
  );
});

test('#227 a viewed mark is cleared with viewed: false', async (t) => {
  const { detail, viewed } = await setup(t);
  await viewed(11, 'src/menu.js', true);
  await viewed(11, 'src/menu.js', false);
  const d = await detail(11);
  assert.equal(entry(d?.files, 'src/menu.js')?.viewed, false);
});

// ---- a PR that cannot be read ------------------------------------------------------------------------------

test('#227 pulls:files on a PR the platform cannot read answers an error in words, not a crash', async (t) => {
  const { files } = await setup(t);
  const r = await files(99).then((value) => ({ value }), (e) => ({ thrown: String(e?.message || e) }));
  assert.deepEqual([r.thrown ?? null, typeof r.value?.error, String(r.value?.error || '').length > 0], [null, 'string', true]);
});
