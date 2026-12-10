// #226 the channel pulls:detail ({ projectId, url } → the detail of one PR) for the PRs screen: any PR (a run's, a
// person's, Dependabot's), its body, labels and reviewers, the run that opened it (issue, gates, fix rounds) and one
// timeline of the run's and the PR's events by time. Acceptance tests, written before the code.
// Seams (as ../service-backlog/pulls-area-225.test.js): the service on a scratch workspace (../service/helpers makeService)
// with one project on github.com/acme/shop, the platform's CLI through the host's readPrJson (the fake gh below), a
// finished run that opened PR 11 written to the workspace's runs (events.jsonl, as pulls-area-812.test.js). Under
// the test runner every service call is also checked against the channel's schema.result.
// The contract is pulls:detail's schema (packages/engine/service/channels/pulls.js, DETAIL):
//   { body, labels: [name], reviewers: [{ login, state }],
//     run: { id, workflow, issue, gates: [{ name, status: approved | passed | failed | waiting, by, at }] } | null,
//     fixRounds: { used, max, tokens },
//     timeline: [{ kind: run_started | gate | opened | checks | review | fix_round | commit | comment, at, actor, ... }] }
// The interface these tests assume (where the contract is silent; the developer implements it as named):
//   - the PR is read with `gh pr view <url|number> --json <fields>` (the fake answers only the fields asked, as gh
//     does): body, labels, author, createdAt, latestReviews, reviews, commits, comments, statusCheckRollup;
//   - a run's gate is one of its approvals (approval.requested / approval.resolved): name = the step id, status
//     approved when approved, by = the event's `by`, at = the answer's time; fixRounds.used = the run's pr.fix rounds,
//     max = @craftorio/shared/pr-card FIX_ROUNDS;
//   - a PR the platform cannot read (deleted, no access) resolves { error: <why> } (no rejection, no 500): the
//     error says not found / no access, in words.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const projects = require('../../domains/project/projects');
const { makeService } = require('../service/helpers');
const { FIX_ROUNDS } = require('@craftorio/shared/pr-card');

const REPO = 'https://github.com/acme/shop';
const urlOf = (n) => `${REPO}/pull/${n}`;
const RUN = '20261120-100000-pull226';
const at = (hhmm) => `2026-11-20T${hhmm}:00Z`;
const NOT_FOUND = (n) => `GraphQL: Could not resolve to a PullRequest with the number of ${n}. (repository.pullRequest)`;
const NO_ACCESS = 'GraphQL: Resource not accessible by personal access token (repository.pullRequest)';

// ---- the fake gh: PR 11 (opened by the run below), PR 14 (Dependabot's, no run) --------------------------------
const commit = (oid, hhmm, login) => ({ oid, messageHeadline: `commit ${oid}`, authoredDate: at(hhmm), committedDate: at(hhmm), authors: [{ login, name: login, email: `${login}@example.com` }] });
const review = (id, login, state, hhmm) => ({ id, author: { login }, state, body: `${state} by ${login}`, submittedAt: at(hhmm) });
const PR11 = {
  number: 11, title: 'Fix the PRs count', url: urlOf(11), state: 'OPEN', isDraft: false, author: { login: 'eduardo', is_bot: false },
  body: 'Closes #902. The count is repainted after a language change.',
  labels: [{ id: 'L1', name: 'bug', color: 'd73a4a', description: '' }, { id: 'L2', name: 'ui', color: '0e8a16', description: '' }],
  createdAt: at('10:20'), updatedAt: at('12:00'), headRefName: 'feat-11', baseRefName: 'main',
  commits: [commit('aaa1111', '10:15', 'eduardo'), commit('bbb2222', '11:15', 'eduardo')],
  comments: [{ id: 'IC1', author: { login: 'carol' }, body: 'Looks good on Windows too.', createdAt: at('10:50') }],
  reviews: [review('R1', 'bob', 'CHANGES_REQUESTED', '11:00'), review('R2', 'ana', 'APPROVED', '12:00')],
  latestReviews: [review('R1', 'bob', 'CHANGES_REQUESTED', '11:00'), review('R2', 'ana', 'APPROVED', '12:00')],
  reviewRequests: [],
  statusCheckRollup: [{ __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'SUCCESS', startedAt: at('10:21'), completedAt: at('10:24') }],
};
const PR14 = {
  number: 14, title: 'Bump electron from 33.2.0 to 33.3.1', url: urlOf(14), state: 'OPEN', isDraft: false, author: { login: 'app/dependabot', is_bot: true },
  body: 'Bumps electron from 33.2.0 to 33.3.1.', labels: [{ id: 'L3', name: 'dependencies', color: '0366d6', description: '' }],
  createdAt: at('09:00'), updatedAt: at('09:30'), headRefName: 'dependabot/npm/electron', baseRefName: 'main',
  commits: [commit('ddd4444', '08:59', 'dependabot')], comments: [], reviews: [], latestReviews: [], reviewRequests: [],
  statusCheckRollup: [{ __typename: 'CheckRun', name: 'test', status: 'COMPLETED', conclusion: 'SUCCESS', startedAt: at('09:01'), completedAt: at('09:05') }],
};
const PULLS = [PR11, PR14];

// `gh pr view <n|url> --json a,b`: those fields only; an unknown number: gh's "Could not resolve" error; denied:
// every read of the repository answers gh's permission error; any other read (the API: rights, threads) {}
function fakeGh({ denied = false } = {}) {
  const calls = [];
  const numberOf = (ref) => Number((/(\d+)\/?$/.exec(String(ref || '')) || [])[1]);
  const reader = async (cli, args = []) => {
    calls.push([cli, ...args].join(' '));
    if (denied && args[0] === 'pr') throw new Error(NO_ACCESS);
    if (args[0] === 'pr' && args[1] === 'view') {
      const n = numberOf(args[2]);
      const pr = PULLS.find((p) => p.number === n);
      if (!pr) throw new Error(NOT_FOUND(n));
      const i = args.indexOf('--json');
      if (i < 0) return pr;
      const keys = String(args[i + 1]).split(',');
      return Object.fromEntries(keys.filter((k) => k in pr).map((k) => [k, pr[k]]));
    }
    if (args[0] === 'pr' && args[1] === 'list') return PULLS;
    return {};
  };
  return { reader, calls };
}

// a finished run (workflow Fix, issue #902) that had its plan approved by eduardo at 10:10, opened PR 11 and took
// one fix round from it (requested 11:05, fixed 11:20 with commit bbb2222)
function writeRun(ws, projectId) {
  const runDir = path.join(ws.runs, RUN);
  fs.mkdirSync(runDir, { recursive: true });
  const events = [
    { ts: at('10:00'), type: 'workflow.started', workflow: 'Fix', project_id: projectId, issues: [{ number: 902, title: 'The PRs count is lost' }], inputs: { mode: 'remote' }, mock: false, run_dir: runDir },
    { ts: at('10:05'), type: 'approval.requested', approval_id: 'plan', step_id: 'plan', message: 'Approve the plan?' },
    { ts: at('10:10'), type: 'approval.resolved', approval_id: 'plan', step_id: 'plan', approved: true, by: 'eduardo', wait_ms: 300000 },
    { ts: at('10:19'), type: 'step.started', step_id: 'pr_open', step_type: 'action' },
    { ts: at('10:20'), type: 'step.finished', step_id: 'pr_open', duration_ms: 60000, output: { pr_url: urlOf(11), pr_number: 11 } },
    { ts: at('11:05'), type: 'pr.fix', step_id: 'pr_monitor', url: urlOf(11), round: 1, status: 'requested', ids: ['R1'], note: '', requests: [], by: 'eduardo' },
    { ts: at('11:20'), type: 'pr.fix', step_id: 'pr_monitor', url: urlOf(11), round: 1, status: 'fixed', ids: ['R1'], note: '', requests: [], commit: 'bbb2222', tokens: 18000 },
  ];
  fs.writeFileSync(path.join(runDir, 'events.jsonl'), `${events.map((e, i) => JSON.stringify({ seq: i + 1, run_id: RUN, ...e })).join('\n')}\n`);
}

async function setup(t, ghOpts = {}) {
  const { reader } = fakeGh(ghOpts);
  const { service, api } = makeService(t, { readPrJson: (cli, args) => reader(cli, args) });
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'service-pulls-226-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'demo', folder });
  projects.updateProject(service.workspace().projects, p.id, { repo: REPO });
  writeRun(service.workspace(), p.id);
  return { api, projectId: p.id };
}
// pulls:detail's answer for PR `n` (the channel is reached inside each test: it does not exist before the change)
async function detailOf(t, n, ghOpts) {
  const { api, projectId } = await setup(t, ghOpts);
  assert.equal(typeof api['pulls:detail'], 'function', 'the service has a pulls:detail channel');
  return api['pulls:detail']({ projectId, url: urlOf(n) });
}
const sameTime = (a, b) => Date.parse(a) === Date.parse(b);

// ---- any PR, a run's (criteria 1 and 2) --------------------------------------------------------------------

test('#226 a run\'s PR: its body, its labels by name and its reviewers with their review state', async (t) => {
  const d = await detailOf(t, 11);
  const reviewers = (d?.reviewers || []).map((r) => [r.login, r.state]).sort();
  assert.deepEqual([d?.body, d?.labels, reviewers], [PR11.body, ['bug', 'ui'], [['ana', 'APPROVED'], ['bob', 'CHANGES_REQUESTED']]]);
});

test('#226 a run\'s PR names the run that opened it: id, workflow and issue', async (t) => {
  const d = await detailOf(t, 11);
  assert.deepEqual([d?.run?.id, d?.run?.workflow, d?.run?.issue], [RUN, 'Fix', 902]);
});

test('#226 a run\'s gates: each with its status, who decided and when', async (t) => {
  const d = await detailOf(t, 11);
  const plan = (d?.run?.gates || []).find((g) => g.name === 'plan') || {};
  assert.deepEqual([plan.status, plan.by, sameTime(plan.at, at('10:10'))], ['approved', 'eduardo', true]);
});

test('#226 a run\'s fix rounds: the rounds it took from the PR and the most it takes', async (t) => {
  const d = await detailOf(t, 11);
  assert.deepEqual([d?.fixRounds?.used, d?.fixRounds?.max], [1, FIX_ROUNDS]);
});

// ---- any PR, one no run opened (criterion 1) ---------------------------------------------------------------

test('#226 Dependabot\'s PR (no run opened it) opens too: body and labels, and no run', async (t) => {
  const d = await detailOf(t, 14);
  assert.deepEqual([d?.error ?? null, d?.body, d?.labels, d?.run ?? null], [null, PR14.body, ['dependencies'], null]);
});

test('#226 a PR no run opened has only the PR\'s events in its timeline (opened, no run started, no gate)', async (t) => {
  const d = await detailOf(t, 14);
  const kinds = (d?.timeline || []).map((e) => e.kind);
  assert.deepEqual([kinds.includes('opened'), kinds.includes('run_started'), kinds.includes('gate'), kinds.includes('fix_round')], [true, false, false, false]);
});

// ---- one timeline (criterion 3) ----------------------------------------------------------------------------

test('#226 the timeline interleaves the run\'s and the PR\'s events by time, each with its actor', async (t) => {
  const d = await detailOf(t, 11);
  // the events whose time is one instant (a check run or a fix round spans a while; commits are counted below)
  const KINDS = ['run_started', 'gate', 'opened', 'comment', 'review'];
  const seen = (d?.timeline || []).filter((e) => KINDS.includes(e.kind)).map((e) => (e.kind === 'run_started' ? [e.kind] : [e.kind, e.actor]));
  assert.deepEqual(seen, [
    ['run_started'], // 10:00 the run (its actor: the app, checked below)
    ['gate', 'eduardo'], // 10:10 the plan approved
    ['opened', 'eduardo'], // 10:20 the PR opened
    ['comment', 'carol'], // 10:50
    ['review', 'bob'], // 11:00 changes requested
    ['review', 'ana'], // 12:00 approved
  ]);
});

test('#226 the whole timeline is in time order, holds the commits, checks and fix round, and every event names its actor', async (t) => {
  const d = await detailOf(t, 11);
  const list = d?.timeline || [];
  const times = list.map((e) => Date.parse(e.at));
  const inOrder = times.every((x, i) => !Number.isNaN(x) && (i === 0 || x >= times[i - 1]));
  const kinds = new Set(list.map((e) => e.kind));
  const fix = list.find((e) => e.kind === 'fix_round') || {};
  assert.deepEqual(
    [inOrder, kinds.has('commit'), kinds.has('checks'), fix.round, list.every((e) => typeof e.actor === 'string' && e.actor.length > 0)],
    [true, true, true, 1, true],
  );
});

// ---- a PR that cannot be read (criterion 5) ----------------------------------------------------------------

test('#226 a deleted PR (gh: could not resolve) answers an error that says it was not found, not a crash', async (t) => {
  const r = await detailOf(t, 99).then((value) => ({ value }), (e) => ({ thrown: String(e?.message || e) }));
  assert.deepEqual(
    [r.thrown ?? null, /not found|deleted|does not exist|no longer exists/i.test(String(r.value?.error))],
    [null, true],
  );
});

test('#226 a PR the account cannot read (no access) answers an error that says so, not a crash', async (t) => {
  const r = await detailOf(t, 11, { denied: true }).then((value) => ({ value }), (e) => ({ thrown: String(e?.message || e) }));
  assert.deepEqual([r.thrown ?? null, /access|permission/i.test(String(r.value?.error))], [null, true]);
});
