// #228 the PR detail's review threads and reviews (pulls:detail, domains/run/pull-detail.js readPullDetail): every
// review thread with all its comments, the resolved ones too, each comment marking an agent's answer for a run's PR,
// and the reviews with their state and body. Acceptance tests, written before the code.
// Seams (as pull-detail-226.test.js): the service on a scratch workspace (../service/helpers makeService) with one
// project on github.com/acme/shop, the platform's CLI through the host's readPrJson (the fake gh of
// pulls-gh-fake-228.js: `gh pr view --json …` and the `gh api graphql` reviewThreads query), a finished run that
// opened PR 11 and took one fix round on thread PRRT_T1 written to the workspace's runs (events.jsonl). Under the test
// runner every service call is also checked against the channel's schema.result.
// The contract is pulls:detail's schema (packages/engine/service/channels/pulls.js, DETAIL):
//   threads: [{ id, path, line, resolved, comments: [{ id, author, body, at, agent: { round } | null }] }]
//   reviews: [{ id, author, state: CHANGES_REQUESTED | APPROVED | COMMENTED, body, at }]
// The interface these tests assume (where the contract is silent; the developer implements it as named):
//   - pulls:detail's answer gains `threads` and `reviews` (above), for any PR;
//   - the threads are read with `gh api graphql` and a query naming `reviewThreads` (as run-pr.js THREADS_QUERY, with
//     each comment's createdAt): GitHub's order of threads and of comments is kept; thread id = the node id, comment
//     id = the comment's node id, author = its login, at = its createdAt;
//   - the reviews come from `gh pr view --json reviews` (DETAIL_FIELDS): id, author login, state, body, submittedAt;
//   - a comment is an agent's answer ({ round: N }) when the PR was opened by a run and the comment is the run's
//     reply on a thread its fix round N addressed (a `pr.fix` event of round N whose requests name the thread, the
//     comment posted after the round was asked, with run-pr.js replyToFixed's text); every other comment, and every
//     comment of a PR no run opened, has agent: null.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const projects = require('../../domains/project/projects');
const { makeService } = require('../service/helpers');
const { AGENT_REPLY, REPO, at, fakeGh, urlOf } = require('./pulls-gh-fake-228');

const RUN = '20261120-100000-threads228';

// a finished run that opened PR 11 and took fix round 1 on thread PRRT_T1 (asked 11:05, fixed 11:20 with bbb2222)
function writeRun(ws, projectId) {
  const runDir = path.join(ws.runs, RUN);
  fs.mkdirSync(runDir, { recursive: true });
  const request = { id: 'PRRT_T1', kind: 'comment', author: 'bob', file: 'src/count.js', line: 12, url: `${urlOf(11)}#discussion_rPRRC_c1`, thread: 'PRRT_T1' };
  const events = [
    { ts: at('10:00'), type: 'workflow.started', workflow: 'Fix', project_id: projectId, issues: [{ number: 902, title: 'The PRs count is lost' }], inputs: { mode: 'remote' }, mock: false, run_dir: runDir },
    { ts: at('10:19'), type: 'step.started', step_id: 'pr_open', step_type: 'action' },
    { ts: at('10:20'), type: 'step.finished', step_id: 'pr_open', duration_ms: 60000, output: { pr_url: urlOf(11), pr_number: 11 } },
    { ts: at('11:05'), type: 'pr.fix', step_id: 'pr_monitor', url: urlOf(11), round: 1, status: 'requested', ids: ['PRRT_T1'], note: '', requests: [request], by: 'eduardo' },
    { ts: at('11:20'), type: 'pr.fix', step_id: 'pr_monitor', url: urlOf(11), round: 1, status: 'fixed', ids: ['PRRT_T1'], note: '', requests: [request], commit: 'bbb2222', tokens: 18000 },
  ];
  fs.writeFileSync(path.join(runDir, 'events.jsonl'), `${events.map((e, i) => JSON.stringify({ seq: i + 1, run_id: RUN, ...e })).join('\n')}\n`);
}

// pulls:detail's answer for PR `n`
async function detailOf(t, n) {
  const gh = fakeGh();
  const { service, api } = makeService(t, { readPrJson: (cli, args) => gh.reader(cli, args) });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pull-threads-228-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  projects.updateProject(service.workspace().projects, p.id, { repo: REPO });
  writeRun(service.workspace(), p.id);
  return api['pulls:detail']({ projectId: p.id, url: urlOf(n) });
}
const threadsOf = (d) => (Array.isArray(d?.threads) ? d.threads : []);
const ms = (iso) => Date.parse(iso);

test('#228 every review thread is read, the resolved one too, with its path, line and resolved flag', async (t) => {
  const d = await detailOf(t, 11);
  const threads = threadsOf(d).map((th) => [th.id, th.path, th.line, th.resolved]);
  assert.deepEqual(threads, [['PRRT_T1', 'src/count.js', 12, false], ['PRRT_T2', 'src/badge.js', 4, true]], JSON.stringify(d?.error ?? null));
});

test('#228 a thread holds all its comments in order, not only the first: id, author, body and time', async (t) => {
  const d = await detailOf(t, 11);
  const t1 = threadsOf(d).find((th) => th.id === 'PRRT_T1') || { comments: [] };
  const comments = (t1.comments || []).map((c) => [c.id, c.author, c.body, ms(c.at)]);
  assert.deepEqual(comments, [
    ['PRRC_c1', 'bob', 'Rename this to itemCount.', ms('2026-11-20T11:00:00Z')],
    ['PRRC_c2', 'eduardo', AGENT_REPLY, ms('2026-11-20T11:21:00Z')],
    ['PRRC_c3', 'bob', 'Thanks, looks right.', ms('2026-11-20T11:30:00Z')],
  ]);
});

test('#228 a resolved thread keeps its comments too', async (t) => {
  const d = await detailOf(t, 11);
  const t2 = threadsOf(d).find((th) => th.id === 'PRRT_T2') || { comments: [] };
  assert.deepEqual((t2.comments || []).map((c) => [c.author, c.body]), [['ana', 'Missing a null check.'], ['eduardo', 'Added it.']]);
});

test('#228 on a run\'s PR the run\'s reply is marked as the agents\' answer of its fix round; the people\'s comments are not', async (t) => {
  const d = await detailOf(t, 11);
  const marks = threadsOf(d).flatMap((th) => (th.comments || []).map((c) => [c.id, c.agent ?? null]));
  assert.deepEqual(marks, [['PRRC_c1', null], ['PRRC_c2', { round: 1 }], ['PRRC_c3', null], ['PRRC_c4', null], ['PRRC_c5', null]]);
});

test('#228 on a PR no run opened no comment is an agent\'s answer, even one with a run\'s reply text', async (t) => {
  const d = await detailOf(t, 14);
  const marks = threadsOf(d).flatMap((th) => (th.comments || []).map((c) => [c.id, c.agent ?? null]));
  assert.deepEqual(marks, [['PRRC_c6', null], ['PRRC_c7', null]]);
});

test('#228 the reviews: id, author, state, body and time', async (t) => {
  const d = await detailOf(t, 11);
  const reviews = (Array.isArray(d?.reviews) ? d.reviews : []).map((r) => [r.id, r.author, r.state, r.body, ms(r.at)]);
  assert.deepEqual(reviews, [
    ['PRR_R1', 'bob', 'CHANGES_REQUESTED', 'Please rename the counter.', ms('2026-11-20T11:00:00Z')],
    ['PRR_R2', 'ana', 'APPROVED', 'Looks good.', ms('2026-11-20T12:00:00Z')],
  ]);
});
