// #230 the MR detail on GitLab (pulls:detail / pulls:files, domains/run/pull-detail.js readPullDetail, pull-files.js):
// everything #226 / #227 / #228 answer for a GitHub PR, for a GitLab merge request: the head (body, labels, reviewers),
// the run that opened it and one timeline, the changes (files with their status and +/-, hunks parsed from GitLab's
// diff text, a large file read alone, one commit's changes), the commits, the discussions (all, the resolved ones too,
// an agent's answer marked) and the approvals as reviews. Acceptance tests, written before the code.
// Seams (as pull-detail-226.test.js / pull-threads-228.test.js): the service on a scratch workspace
// (../service/helpers makeService) with one project on gitlab.com/acme/shop, glab through the host's readPrJson (the
// fake of ./pulls-glab-fake-230.js: `glab mr view`, `glab api projects/…/merge_requests/<iid>/{changes|diffs, commits,
// discussions, notes, approvals, reviewers}`, `repository/commits/<sha>[/diff]`), a finished run that opened MR 11 and
// took fix round 1 on discussion D1 (commit bbb2222). Every service call is checked against the channel's schema.result.
// The interface these tests assume (the developer implements it as named where the contract is silent):
//   - a GitLab file's status: new_file → added, deleted_file → removed, renamed_file → renamed (path = new_path),
//     otherwise modified; additions / deletions counted from the diff's + / - lines (GitLab's diffs give no counts);
//   - threads: the MR's resolvable discussions (diff notes), id = the discussion id, path / line = the first note's
//     position (new_path / new_line), resolved = every resolvable note resolved; comment id = String(note.id),
//     author = the username, at = created_at; system notes are never comments; a general note (not resolvable) is a
//     timeline comment;
//   - reviewers: [{ login, state }] from the approvals (APPROVED) and the reviewers asking for changes
//     (requested_changes → CHANGES_REQUESTED); reviews hold the approvals as { author, state: APPROVED };
//   - commits: oldest first (as GitHub's), sha = the short sha (7 chars), author = the commit's author name, ci from
//     the commit's pipeline (success → passed, failed → failed).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const projects = require('../../domains/project/projects');
const { makeService } = require('../service/helpers');
const { AGENT_REPLY, at, BIG_LINES, D1, D2, REPO, fakeGlab, urlOf } = require('./pulls-glab-fake-230');

const RUN = '20261120-100000-gitlab230';
const NO_ACCESS = 'glab: 403 Forbidden (GET https://gitlab.com/api/v4/projects/acme%2Fshop/merge_requests/11)';

// a finished run (workflow Fix, issue #902): plan approved by eduardo at 10:10, opened MR 11 at 10:20, fix round 1
// asked on discussion D1 at 11:05 and fixed at 11:20 with commit bbb2222
function writeRun(ws, projectId) {
  const runDir = path.join(ws.runs, RUN);
  fs.mkdirSync(runDir, { recursive: true });
  const request = { id: `discussion:${D1}`, kind: 'comment', author: 'bob', file: 'src/count.js', line: 12, url: `${urlOf(11)}#note_101`, thread: D1 };
  const events = [
    { ts: at('10:00'), type: 'workflow.started', workflow: 'Fix', project_id: projectId, issues: [{ number: 902, title: 'The MRs count is lost' }], inputs: { mode: 'remote' }, mock: false, run_dir: runDir },
    { ts: at('10:05'), type: 'approval.requested', approval_id: 'plan', step_id: 'plan', message: 'Approve the plan?' },
    { ts: at('10:10'), type: 'approval.resolved', approval_id: 'plan', step_id: 'plan', approved: true, by: 'eduardo', wait_ms: 300000 },
    { ts: at('10:19'), type: 'step.started', step_id: 'pr_open', step_type: 'action' },
    { ts: at('10:20'), type: 'step.finished', step_id: 'pr_open', duration_ms: 60000, output: { pr_url: urlOf(11), pr_number: 11 } },
    { ts: at('11:05'), type: 'pr.fix', step_id: 'pr_monitor', url: urlOf(11), round: 1, status: 'requested', ids: [request.id], note: '', requests: [request], by: 'eduardo' },
    { ts: at('11:20'), type: 'pr.fix', step_id: 'pr_monitor', url: urlOf(11), round: 1, status: 'fixed', ids: [request.id], note: '', requests: [request], commit: 'bbb2222', tokens: 18000 },
  ];
  fs.writeFileSync(path.join(runDir, 'events.jsonl'), `${events.map((e, i) => JSON.stringify({ seq: i + 1, run_id: RUN, ...e })).join('\n')}\n`);
}

// the service with the GitLab project and its run; reader: the fake glab's, or one that refuses every read
async function setup(t, { reader } = {}) {
  const glab = fakeGlab();
  const read = reader || glab.reader;
  const { service, api } = makeService(t, { readPrJson: (cli, args) => read(cli, args) });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pull-detail-gitlab-230-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  projects.updateProject(service.workspace().projects, p.id, { repo: REPO });
  writeRun(service.workspace(), p.id);
  const detail = (n) => api['pulls:detail']({ projectId: p.id, url: urlOf(n) });
  const files = (n, extra = {}) => api['pulls:files']({ projectId: p.id, url: urlOf(n), ...extra });
  return { detail, files };
}
const settle = (p) => Promise.resolve().then(() => p).then((value) => ({ value }), (e) => ({ thrown: String(e?.message || e) }));
const ms = (iso) => Date.parse(iso);
const threadsOf = (d) => (Array.isArray(d?.threads) ? d.threads : []);
const byPath = (list) => Object.fromEntries((Array.isArray(list) ? list : []).map((f) => [f.path, [f.status, f.additions, f.deletions]]));
const hunksOf = (diff) => (diff?.hunks || []).map((h) => ({ header: h.header, lines: (h.lines || []).map((l) => ({ kind: l.kind, old: l.old, new: l.new, text: l.text })) }));

// ---- the head, the run and the timeline (Parity with #226) -------------------------------------------------------

test('#230 a run\'s MR: its description as the body and its labels by name', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  assert.deepEqual([d?.error ?? null, d?.body, d?.labels], [null, 'Closes #902. The count is repainted after a language change.', ['bug', 'ui']]);
});

test('#230 a run\'s MR names the run that opened it (id, workflow, issue), its gates and its fix rounds', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const plan = (d?.run?.gates || []).find((g) => g.name === 'plan') || {};
  assert.deepEqual([d?.run?.id, d?.run?.workflow, d?.run?.issue, plan.status, plan.by, d?.fixRounds?.used], [RUN, 'Fix', 902, 'approved', 'eduardo', 1]);
});

test('#230 the reviewers: who approved (APPROVED) and who asked for changes (CHANGES_REQUESTED)', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const reviewers = (d?.reviewers || []).map((r) => [r.login, r.state]).sort();
  assert.deepEqual(reviewers, [['ana', 'APPROVED'], ['bob', 'CHANGES_REQUESTED']]);
});

test('#230 the reviews hold the MR\'s approvals: ana approved', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const reviews = (Array.isArray(d?.reviews) ? d.reviews : []).map((r) => [r.author, r.state]);
  assert.deepEqual(reviews.filter(([, s]) => s === 'APPROVED'), [['ana', 'APPROVED']]);
});

test('#230 the timeline interleaves the run\'s events and the MR\'s (opened, carol\'s note, the commits, the fix round) by time', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const list = d?.timeline || [];
  const times = list.map((e) => ms(e.at));
  const inOrder = times.every((x, i) => !Number.isNaN(x) && (i === 0 || x >= times[i - 1]));
  const kinds = new Set(list.map((e) => e.kind));
  const opened = list.find((e) => e.kind === 'opened') || {};
  assert.deepEqual(
    [inOrder, ['run_started', 'gate', 'opened', 'comment', 'commit', 'fix_round'].filter((k) => !kinds.has(k)), opened.actor, list.every((e) => typeof e.actor === 'string' && e.actor.length > 0)],
    [true, [], 'eduardo', true],
  );
});

test('#230 the timeline\'s comments are the MR\'s people notes: carol\'s general note, never a system note', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const comments = (d?.timeline || []).filter((e) => e.kind === 'comment').map((e) => [e.actor, e.body]);
  assert.deepEqual(comments, [['carol', 'Looks good on Windows too.']]);
});

test('#230 the timeline\'s commits: each with its short sha and message, oldest first', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const commits = (d?.timeline || []).filter((e) => e.kind === 'commit').map((e) => [e.sha, e.message]);
  assert.deepEqual(commits, [['aaa1111', 'Add the MRs count'], ['bbb2222', 'Repaint the count after a language change']]);
});

test('#230 a bot\'s MR (renovate, no run) opens too: its body and labels, no run, no run event in its timeline', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(14);
  const kinds = (d?.timeline || []).map((e) => e.kind);
  assert.deepEqual(
    [d?.error ?? null, d?.body, d?.labels, d?.run ?? null, kinds.includes('opened'), kinds.includes('run_started'), kinds.includes('fix_round')],
    [null, 'This MR updates electron.', ['dependencies'], null, true, false, false],
  );
});

test('#230 a person\'s MR (no run) opens with run null and no fix round used', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(16);
  assert.deepEqual([d?.error ?? null, d?.body, d?.run ?? null, d?.fixRounds?.used], [null, 'Arrow keys move between the tabs.', null, 0]);
});

test('#230 a deleted MR (glab: 404 Not Found) answers an error that says it was not found, not a crash', async (t) => {
  const { detail } = await setup(t);
  const r = await settle(detail(99));
  assert.deepEqual([r.thrown ?? null, /not found|deleted/i.test(String(r.value?.error))], [null, true]);
});

test('#230 an MR the account cannot read (glab: 403 Forbidden) answers an error that says so, not a crash', async (t) => {
  const { detail } = await setup(t, { reader: async () => { throw new Error(NO_ACCESS); } });
  const r = await settle(detail(11));
  assert.deepEqual([r.thrown ?? null, /access|permission|forbidden/i.test(String(r.value?.error))], [null, true]);
});

// ---- the discussions (Parity with #228) --------------------------------------------------------------------------

test('#230 every discussion thread is read, the resolved one too, with its path, line and resolved flag', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const threads = threadsOf(d).filter((th) => [D1, D2].includes(th.id)).map((th) => [th.id, th.path, th.line, th.resolved]);
  assert.deepEqual(threads, [[D1, 'src/count.js', 12, false], [D2, 'src/badge.js', 4, true]], JSON.stringify(d?.error ?? null));
});

test('#230 a thread holds all its notes in order: id, author, body and time', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const d1 = threadsOf(d).find((th) => th.id === D1) || { comments: [] };
  assert.deepEqual((d1.comments || []).map((c) => [c.id, c.author, c.body, ms(c.at)]), [
    ['101', 'bob', 'Rename this to itemCount.', ms(at('11:00'))],
    ['102', 'eduardo', AGENT_REPLY, ms(at('11:21'))],
    ['103', 'bob', 'Thanks, looks right.', ms(at('11:30'))],
  ]);
});

test('#230 a resolved thread keeps its notes', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const d2 = threadsOf(d).find((th) => th.id === D2) || { comments: [] };
  assert.deepEqual((d2.comments || []).map((c) => [c.author, c.body]), [['ana', 'Missing a null check.'], ['eduardo', 'Added it.']]);
});

test('#230 no thread holds a system note', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const bodies = threadsOf(d).flatMap((th) => (th.comments || []).map((c) => c.body));
  assert.deepEqual([bodies.length > 0, bodies.some((b) => /^added 1 commit/.test(b))], [true, false]);
});

test('#230 on a run\'s MR the run\'s reply is marked as the agents\' answer of its fix round; the people\'s notes are not', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const d1 = threadsOf(d).find((th) => th.id === D1) || { comments: [] };
  assert.deepEqual((d1.comments || []).map((c) => [c.id, c.agent ?? null]), [['101', null], ['102', { round: 1 }], ['103', null]]);
});

test('#230 on an MR no run opened no note is an agent\'s answer, even one with a run\'s reply text', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(14);
  const marks = threadsOf(d).flatMap((th) => (th.comments || []).map((c) => [c.id, c.agent ?? null]));
  assert.deepEqual(marks, [['141', null], ['142', null]]);
});

// ---- changes and commits (Parity with #227) -----------------------------------------------------------------------

test('#230 pulls:detail lists the MR\'s files, each with its status (added, removed, renamed, modified) and +/- counted from the diff', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  assert.deepEqual(byPath(d?.files), {
    'src/count.js': ['modified', 2, 1],
    'src/badge.js': ['added', 3, 0],
    'old/legacy.js': ['removed', 0, 2],
    'docs/the-guide.md': ['renamed', 1, 1],
    'big/data.json': ['added', BIG_LINES, 0],
  });
});

test('#230 a file\'s diff: hunks parsed from GitLab\'s diff text, each line with its kind and old / new numbers, from the head commit', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const diff = d?.diffs?.['src/count.js'];
  assert.deepEqual([diff?.commit, hunksOf(diff)], ['bbb2222', [
    { header: '@@ -10,3 +10,4 @@ function count(items) {', lines: [
      { kind: 'context', old: 10, new: 10, text: 'const list = items || [];' },
      { kind: 'del', old: 11, new: null, text: 'let n = 0;' },
      { kind: 'add', old: null, new: 11, text: 'let itemCount = 0;' },
      { kind: 'add', old: null, new: 12, text: '// counted once' },
      { kind: 'context', old: 12, new: 13, text: 'return list.length;' },
    ] },
  ]]);
});

test('#230 a large file (diff over 1000 lines) is in the files but left out of pulls:detail\'s diffs', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const files = (d?.files || []).map((f) => f.path);
  assert.deepEqual([files.includes('big/data.json'), 'big/data.json' in (d?.diffs || {}), 'src/count.js' in (d?.diffs || {})], [true, false, true]);
});

test('#230 pulls:files with a path loads that one file\'s whole diff, even a large one', async (t) => {
  const { files } = await setup(t);
  const r = await files(11, { path: 'big/data.json' });
  const lines = hunksOf(r?.diffs?.['big/data.json']).flatMap((h) => h.lines);
  assert.deepEqual(
    [r?.error ?? null, Object.keys(r?.diffs || {}), lines.length, lines[0], lines[BIG_LINES - 1]],
    [null, ['big/data.json'], BIG_LINES, { kind: 'add', old: null, new: 1, text: '  "k1": 1,' }, { kind: 'add', old: null, new: BIG_LINES, text: `  "k${BIG_LINES}": ${BIG_LINES},` }],
  );
});

test('#230 pulls:files with a commit gives only that commit\'s files and diffs, each naming the commit', async (t) => {
  const { files } = await setup(t);
  const r = await files(11, { commit: 'bbb2222' });
  const diffs = r?.diffs || {};
  assert.deepEqual(
    [r?.error ?? null, byPath(r?.files), Object.keys(diffs), Object.values(diffs).map((x) => x?.commit)],
    [null, { 'src/count.js': ['modified', 2, 1] }, ['src/count.js'], ['bbb2222']],
  );
});

test('#230 pulls:detail lists the commits oldest first with their short sha, message, author and pipeline status', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  assert.deepEqual((d?.commits || []).map((c) => [c.sha, c.message, c.author, c.ci]), [
    ['aaa1111', 'Add the MRs count', 'eduardo', 'failed'],
    ['bbb2222', 'Repaint the count after a language change', 'eduardo', 'passed'],
  ]);
});

test('#230 a run\'s MR: each file names the fix round whose commit touched it (bbb2222: round 1), null for the others', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(11);
  const rounds = Object.fromEntries((d?.files || []).map((f) => [f.path, f.fixRound]));
  assert.deepEqual(rounds, { 'src/count.js': 1, 'src/badge.js': null, 'old/legacy.js': null, 'docs/the-guide.md': null, 'big/data.json': null });
});

test('#230 a bot\'s MR (no run): its files have no fix round', async (t) => {
  const { detail } = await setup(t);
  const d = await detail(14);
  assert.deepEqual((d?.files || []).map((f) => [f.path, f.status, f.fixRound]), [['package.json', 'modified', null]]);
});
