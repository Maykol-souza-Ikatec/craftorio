// #422 auto-merge a green PR/MR (packages/engine/domains/run/run-pr.js): the decision the PR monitor takes on each
// card. Acceptance tests, written before the code. The merge itself is the PR monitor's (its tests:
// pr-monitor-auto-merge-422.test.js, through the run's machine.prCommand); the review dropped the requestAutoMerge
// tests that stood here, as nothing in the app called it.
//
// The interface these tests assume (a new export of run-pr.js, the developer implements it as named):
//   autoMergeDecision(card, { enabled, method, require_review_score, reviewScore, nativeAutoMerge, pending })
//     → { action, reason? }, action one of:
//       'off'     the option is disabled
//       'merge'   the card is green (no blockers) and the review score (when a bar is set) reaches the bar
//       'wait'    ci_running, approvals_missing, changes_requested, draft, or the score below the bar / no score yet
//                 with a bar (the reason mentions the score)
//       'cancel'  CI failed while a native auto-merge is pending (pending: true)
//       'resolve' a conflict with the base
//     `card` is fetchPrMonitor's shape (#809).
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
