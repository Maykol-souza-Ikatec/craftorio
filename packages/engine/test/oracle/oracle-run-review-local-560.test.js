// #560 (review round 1): a local issue keeps its own identity in a finished run's review (its task list is
// never a platform issue's with the same number, and no comment card goes to the platform for it); a
// commit range that could not be read is said in the prompt, never shown as "(none found)".
const test = require('node:test');
const assert = require('node:assert/strict');
const review = require('../../domains/oracle/oracle-run-review');

const summary = {
  run_id: '20261210-000000-aaaaaaaa', workflow: 'feature', project_id: 'p1', status: 'success',
  worktree: { repo: '/r', commit: 'abc' }, issues: [{ number: 5, local: true, title: 'Private fix' }],
};
const issues = [
  { number: 5, title: 'Public five', state: 'OPEN', body: '- [ ] **Public task**: not this one' },
  { number: 5, local: true, title: 'Private fix', state: 'OPEN', body: '- [ ] **Patch**: the fix\n- [ ] **Tests**: its tests' },
];

test('#560 collectReviewInput: a local issue reads its own task list, not the platform issue with its number', () => {
  const input = review.collectReviewInput({ summary, issues });
  assert.deepEqual(input.tasks.map((t) => [t.issue, !!t.local, t.text.slice(0, 9)]), [[5, true, '**Patch**'], [5, true, '**Tests**']]);
  assert.equal(input.issues[0].local, true);
  assert.match(review.reviewPrompt(input), /- L-5 Private fix: state open/);
});

test('#560 reviewOutcome: a local issue with a missing task gets the feed line, no comment card', () => {
  const input = review.collectReviewInput({ summary, issues });
  const answer = '```json\n{"tasks":[{"task":"Patch","status":"done","evidence":"a"},{"task":"Tests","status":"missing","evidence":"b"}],"recommendation":{"action":"redo","workflow":"test-backfill","reason":"c"}}\n```';
  const out = review.reviewOutcome(input, answer);
  assert.equal(out.complete, false);
  assert.equal(out.card, null);
  assert.match(out.text, /L-5/);
});

test('#560 reviewPrompt: a commit range that could not be read is no evidence of missing work', () => {
  const input = review.collectReviewInput({ summary: { ...summary, issues: [{ number: 7 }] }, issues: [{ number: 7, body: '- [ ] a' }], rangeRead: false });
  assert.match(review.reviewPrompt(input), /could not be read/);
  assert.doesNotMatch(review.reviewPrompt(input), /none found/);
});

test('#560 issueName: "#n Title", "L-n Title" for a local issue, "?" with no number', () => {
  assert.equal(review.issueName({ number: 3, title: 'T' }), '#3 T');
  assert.equal(review.issueName({ number: 3, local: true }), 'L-3');
  assert.equal(review.issueName(null), '?');
});
