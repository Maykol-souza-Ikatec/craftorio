// #422 auto-merge a green PR/MR (packages/engine/domains/run/run-pr.js): the decision the PR monitor takes on each
// card, and the merge request itself. Acceptance tests, written before the code; the CLIs are replaced by
// `reader(cmd, args)` (JSON reads, as fetchPrMonitor's tests) and `run(cmd, args)` (the merge command), answering
// fake gh / glab output (as pr-merge-810.test.js).
//
// The interface these tests assume (new exports of run-pr.js, the developer implements them as named):
//   autoMergeDecision(card, { enabled, method, require_review_score, reviewScore, nativeAutoMerge, pending })
//     → { action, reason? }, action one of:
//       'off'     the option is disabled
//       'merge'   the card is green (no blockers) and the review score (when a bar is set) reaches the bar
//       'wait'    ci_running, approvals_missing, changes_requested, draft, or the score below the bar / no score yet
//                 with a bar (the reason mentions the score)
//       'cancel'  CI failed while a native auto-merge is pending (pending: true)
//       'resolve' a conflict with the base
//     `card` is fetchPrMonitor's shape (#809).
//   requestAutoMerge(pr, { method, native, reader, run }) → Promise, never rejects:
//     re-reads the card first (reader) and refuses with no command when blockers exist; runs the adapter's
//     autoMergeCommand through run(cli, args) → { exit_code, output }; never --admin.
//       direct, exit 0     → { merged: true, commit? }
//       native, exit 0     → { requested: true, merged: false }
//       exit non-zero      → { merged: false, refused: true, error: <the platform's message> }
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../../domains/run/run-pr');

// ---- autoMergeDecision -------------------------------------------------------------------------
const card = (extra = {}) => ({
  state: 'ready', detail: 'ready to merge (all 1 checks passed)',
  ci: { status: 'passed', failed: [] }, review: { status: 'approved', by: ['bob'] },
  conflicts: { status: 'none' }, comments: { unanswered: 0 }, result: { ready: true, blockers: [] }, ...extra,
});
const CI_RUNNING = { state: 'pending', ci: { status: 'running', failed: [] }, result: { ready: false, blockers: ['CI running'] } };
const CI_FAILED = { state: 'failing', ci: { status: 'failed', failed: ['lint'] }, result: { ready: false, blockers: ['CI failed (lint)'] } };
const CHANGES = { state: 'open', review: { status: 'changes_requested', by: ['alice'] }, result: { ready: false, blockers: ['changes requested by alice'] } };
const APPROVALS = { state: 'open', review: { status: 'required', by: [] }, result: { ready: false, blockers: ['approvals missing'] } };
const CONFLICT = { state: 'conflict', conflicts: { status: 'base' }, result: { ready: false, blockers: ['conflict with the base'] } };
const DRAFT = { state: 'draft', result: { ready: false, blockers: ['draft'] } };

const ON = { enabled: true, method: 'squash' };
const decide = (c, opts) => load().autoMergeDecision(c, opts);

test('#422 autoMergeDecision: the option disabled → off, even on a green card', () => {
  assert.equal(decide(card(), { enabled: false, method: 'squash' }).action, 'off');
});

test('#422 autoMergeDecision: a green card with the option on → merge', () => {
  assert.equal(decide(card(), ON).action, 'merge');
});

for (const [name, extra] of [
  ['CI running', CI_RUNNING],
  ['approvals missing', APPROVALS],
  ['changes requested', CHANGES],
  ['a draft', DRAFT],
]) {
  test(`#422 autoMergeDecision: ${name} → wait`, () => {
    assert.equal(decide(card(extra), ON).action, 'wait');
  });
}

test('#422 autoMergeDecision: a conflict with the base → resolve', () => {
  assert.equal(decide(card(CONFLICT), ON).action, 'resolve');
});

test('#422 autoMergeDecision: CI failed while a native auto-merge is pending → cancel', () => {
  assert.equal(decide(card(CI_FAILED), { ...ON, nativeAutoMerge: true, pending: true }).action, 'cancel');
});

test('#422 autoMergeDecision: a review score below the bar → wait, the reason mentions the score', () => {
  const d = decide(card(), { ...ON, require_review_score: 80, reviewScore: 70 });
  assert.deepEqual([d.action, /score/i.test(String(d.reason || ''))], ['wait', true]);
});

test('#422 autoMergeDecision: no review score yet with a bar set → wait, the reason mentions the score', () => {
  const d = decide(card(), { ...ON, require_review_score: 80 });
  assert.deepEqual([d.action, /score/i.test(String(d.reason || ''))], ['wait', true]);
});

test('#422 autoMergeDecision: a review score equal to the bar → merge', () => {
  assert.equal(decide(card(), { ...ON, require_review_score: 80, reviewScore: 80 }).action, 'merge');
});

test('#422 autoMergeDecision: a review score above the bar → merge', () => {
  assert.equal(decide(card(), { ...ON, require_review_score: 80, reviewScore: 92 }).action, 'merge');
});

// ---- requestAutoMerge (GitHub) -----------------------------------------------------------------
const URL = 'https://github.com/acme/app/pull/42';
const check = (name, conclusion) => ({ __typename: 'CheckRun', name, status: 'COMPLETED', conclusion });
const ghPr = (extra = {}) => ({
  number: 42, state: 'OPEN', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: 'APPROVED',
  latestReviews: [{ author: { login: 'bob' }, state: 'APPROVED' }], comments: [], reviews: [], headRefOid: 'h1',
  statusCheckRollup: [check('test', 'SUCCESS')], ...extra,
});
const MERGED = { number: 42, state: 'MERGED', isDraft: false, mergeable: 'UNKNOWN', mergeStateStatus: 'UNKNOWN', statusCheckRollup: [], mergeCommit: { oid: 'abc1234' } };
const NEEDS_APPROVAL = { mergeStateStatus: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED', latestReviews: [] };

// gh answers: the PR as `before` until a direct merge command exits 0, then merged; the review threads: none open
function fakeGh(before, { exit = 0, output = '', throws = null } = {}) {
  const calls = [];
  let merged = false;
  const reader = async (cmd, args) => {
    if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'view') return merged ? MERGED : before;
    if (cmd === 'gh' && args[0] === 'api') return { data: { repository: { pullRequest: { reviewThreads: { nodes: [] } } } } };
    throw new Error(`unexpected read: ${cmd} ${args.join(' ')}`);
  };
  const run = async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (throws) throw new Error(throws);
    if (exit === 0 && !args.includes('--auto')) merged = true;
    return { exit_code: exit, output };
  };
  return { reader, run, calls };
}
const mergeCalls = (calls) => calls.filter((c) => c[1] === 'pr' && c[2] === 'merge');

test('#422 requestAutoMerge: a green PR is merged directly with squash and gives the merge commit', async () => {
  const gh = fakeGh(ghPr());
  const r = await load().requestAutoMerge({ url: URL }, { method: 'squash', reader: gh.reader, run: gh.run });
  const m = mergeCalls(gh.calls);
  assert.deepEqual([r.merged, r.commit, m.length, m[0]?.[3], m[0]?.includes('--squash'), m[0]?.includes('--auto')], [true, 'abc1234', 1, '42', true, false]);
});

test('#422 requestAutoMerge: method rebase runs gh pr merge --rebase', async () => {
  const gh = fakeGh(ghPr());
  await load().requestAutoMerge({ url: URL }, { method: 'rebase', reader: gh.reader, run: gh.run });
  const m = mergeCalls(gh.calls)[0] || [];
  assert.deepEqual([m.includes('--rebase'), m.includes('--squash')], [true, false]);
});

test('#422 requestAutoMerge: native requests the platform\'s auto-merge (--auto) → requested, not merged yet', async () => {
  const gh = fakeGh(ghPr());
  const r = await load().requestAutoMerge({ url: URL }, { method: 'squash', native: true, reader: gh.reader, run: gh.run });
  const m = mergeCalls(gh.calls)[0] || [];
  assert.deepEqual([r.requested, r.merged, m.includes('--auto'), m.includes('--squash')], [true, false, true, true]);
});

test('#422 requestAutoMerge: the platform refusing native auto-merge → refused, with the platform\'s message', async () => {
  const msg = 'Auto merge is not allowed for this repository';
  const gh = fakeGh(ghPr(), { exit: 1, output: msg });
  const r = await load().requestAutoMerge({ url: URL }, { method: 'squash', native: true, reader: gh.reader, run: gh.run });
  assert.deepEqual([r.merged, r.refused, String(r.error || '').includes(msg)], [false, true, true]);
});

test('#422 requestAutoMerge: the platform refusing a direct merge (review required) → refused, with the platform\'s message', async () => {
  const msg = 'Pull request is not mergeable: review required';
  const gh = fakeGh(ghPr(), { exit: 1, output: msg });
  const r = await load().requestAutoMerge({ url: URL }, { method: 'squash', reader: gh.reader, run: gh.run });
  assert.deepEqual([r.merged, r.refused, String(r.error || '').includes(msg), r.commit ?? null], [false, true, true, null]);
});

test('#422 requestAutoMerge: the PR is read again first: CI failed since the card → no command run, not merged', async () => {
  const gh = fakeGh(ghPr({ statusCheckRollup: [check('lint', 'FAILURE')] }));
  const r = await load().requestAutoMerge({ url: URL }, { method: 'squash', reader: gh.reader, run: gh.run });
  assert.deepEqual([r.merged, gh.calls.length], [false, 0]);
});

test('#422 requestAutoMerge: approvals missing → no command run (never merges over the protection, no --admin)', async () => {
  const gh = fakeGh(ghPr(NEEDS_APPROVAL));
  const r = await load().requestAutoMerge({ url: URL }, { method: 'squash', reader: gh.reader, run: gh.run });
  const admin = gh.calls.some((c) => c.includes('--admin'));
  assert.deepEqual([r.merged, gh.calls.length, admin], [false, 0, false]);
});

test('#422 requestAutoMerge: no command it runs ever carries --admin', async () => {
  const gh = fakeGh(ghPr());
  await load().requestAutoMerge({ url: URL }, { method: 'merge', native: true, reader: gh.reader, run: gh.run });
  assert.deepEqual([gh.calls.length, gh.calls.some((c) => c.includes('--admin'))], [1, false]);
});

test('#422 requestAutoMerge: a runner that throws resolves (never rejects) as not merged', async () => {
  const gh = fakeGh(ghPr(), { throws: 'spawn gh ENOENT' });
  const r = await load().requestAutoMerge({ url: URL }, { method: 'squash', reader: gh.reader, run: gh.run }).then((x) => x, () => ({ rejected: true }));
  assert.deepEqual([r.rejected ?? false, r.merged], [false, false]);
});

// ---- requestAutoMerge (GitLab) -----------------------------------------------------------------
const GL_URL = 'https://gitlab.com/acme/app/-/merge_requests/7';
function fakeGlab() {
  const calls = [];
  let merged = false;
  const mr = () => ({
    iid: 7, project_id: 3, state: merged ? 'merged' : 'opened', draft: false, has_conflicts: false, detailed_merge_status: merged ? 'not_open' : 'mergeable',
    sha: 'h1', merge_commit_sha: merged ? 'def5678' : null, head_pipeline: { id: 5, status: 'success' }, web_url: GL_URL,
  });
  const reader = async (cmd, args) => {
    if (args[0] !== 'api') return mr();
    const route = args.find((a) => String(a).startsWith('projects/')) || '';
    if (/approvals$/.test(route)) return { approved: true, approvals_left: 0, approved_by: [{ user: { username: 'bob' } }] };
    return [];
  };
  const run = async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (!args.includes('--auto-merge')) merged = true;
    return { exit_code: 0, output: '' };
  };
  return { reader, run, calls };
}

test('#422 requestAutoMerge: a green GitLab MR is merged with glab mr merge <iid> --yes --squash', async () => {
  const gl = fakeGlab();
  const r = await load().requestAutoMerge({ url: GL_URL }, { method: 'squash', reader: gl.reader, run: gl.run });
  const m = gl.calls.find((c) => c[0] === 'glab' && c[1] === 'mr' && c[2] === 'merge') || [];
  assert.deepEqual([r.merged, m[3], m.includes('--yes'), m.includes('--squash'), m.includes('--auto-merge')], [true, '7', true, true, false]);
});
