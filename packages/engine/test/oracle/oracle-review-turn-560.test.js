// #560 (review round 2): one finished run's review turn and a wake-up's reviews in order
// (packages/engine/domains/oracle/oracle-review-turn.js reviewRun / reviewEach, with a test turn: the
// model is a system boundary), and the card of a group run with a platform and a local issue
// (oracle-run-review.js reviewOutcome). Fixtures: packages/engine/test/fixtures/oracle-run-review-560.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewRun, reviewEach } = require('../../domains/oracle/oracle-review-turn');
const review = require('../../domains/oracle/oracle-run-review');
const { CASES, COMPLETE, verdict } = require('../fixtures/oracle-run-review-560');

// the deps of a review: facts of a fixture case, a test turn answering `answer`, the posts and cards kept
function depsOf(c, { answer = c.answer, fail = null, refusals = [] } = {}) {
  const posted = [];
  const proposed = [];
  const prompts = [];
  let refusalCalls = 0;
  return {
    posted, proposed, prompts,
    deps: {
      reviewFacts: async () => ({ issues: c.issues, commits: c.commits, changedFiles: c.changedFiles, rangeRead: true }),
      post: (m) => { posted.push(m); return m; },
      turn: async (prompt) => { prompts.push(prompt); if (fail) throw new Error(fail); return { text: answer, costUsd: 0.12 }; },
      propose: async (card) => { proposed.push(card); return { id: 'a1', status: 'proposed', auto: false }; },
      refusal: () => refusals[refusalCalls++] || null,
    },
  };
}

test('#560 reviewRun: a complete run posts one review line with its cost and proposes no card', async () => {
  const { deps, posted, proposed, prompts } = depsOf(COMPLETE);
  await reviewRun({ runId: COMPLETE.summary.run_id, summary: COMPLETE.summary }, deps);
  assert.equal(prompts.length, 1, 'one turn');
  const reviews = posted.filter((m) => m.kind === 'review');
  assert.equal(reviews.length, 1, JSON.stringify(posted.map((m) => m.text)));
  assert.equal(reviews[0].runId, '20261209-213845-4abac980');
  assert.equal(reviews[0].complete, true);
  assert.equal(reviews[0].costUsd, 0.12);
  assert.equal(String(reviews[0].text).trim().includes('\n'), false, 'one line');
  assert.equal(proposed.length, 0);
});

test('#560 reviewRun: an incomplete run posts the line naming the missing task and proposes its card', async () => {
  const c = CASES[2];
  const { deps, posted, proposed } = depsOf(c);
  await reviewRun({ runId: c.summary.run_id, summary: c.summary }, deps);
  const reviews = posted.filter((m) => m.kind === 'review');
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].complete, false);
  assert.match(reviews[0].text, /Tests/);
  assert.equal(proposed.length, 1);
  assert.equal(proposed[0].kind, 'issue.update');
  assert.equal(proposed[0].params.number, 246);
  assert.equal(proposed[0].params.mode, 'comment');
});

test('#560 reviewRun: a turn that fails posts the error, with the run, and proposes nothing', async () => {
  const c = CASES[0];
  const { deps, posted, proposed } = depsOf(c, { fail: 'claude exited with code 1' });
  await reviewRun({ runId: c.summary.run_id, summary: c.summary }, deps);
  const errors = posted.filter((m) => m.error);
  assert.equal(errors.length, 1, JSON.stringify(posted.map((m) => m.text)));
  assert.match(errors[0].text, /20261209-215510-64767489/);
  assert.match(errors[0].text, /claude exited with code 1/);
  assert.equal(posted.some((m) => m.kind === 'review' && m.complete != null), false, 'no verdict is posted');
  assert.equal(proposed.length, 0);
});

test('#560 reviewRun: a simulated review calls no model', async () => {
  const { deps, prompts, posted } = depsOf(CASES[1]);
  await reviewRun({ runId: CASES[1].summary.run_id, summary: CASES[1].summary }, { ...deps, mock: true });
  assert.equal(prompts.length, 0);
  assert.equal(posted.filter((m) => m.kind === 'review').length, 1);
});

test('#560 reviewEach: a budget spent after the first review refuses the next ones into the wake-refused digest', async () => {
  const [a, b, c] = [CASES[0], CASES[2], CASES[3]];
  const spent = { text: 'The Oracle\'s daily budget is reached.' };
  const { deps, posted, prompts } = depsOf(a, { refusals: [spent, spent] });
  await reviewEach([a, b, c].map((x) => ({ runId: x.summary.run_id, summary: x.summary })), deps);
  assert.equal(prompts.length, 1, 'only the first review ran a turn');
  const refused = posted.filter((m) => m.kind === 'wake-refused');
  assert.deepEqual(refused.flatMap((m) => m.runIds), [b.summary.run_id, c.summary.run_id]);
  assert.equal(posted.filter((m) => m.kind === 'review' && m.runId === a.summary.run_id).length, 1);
});

test('#560 reviewOutcome: a group run\'s card on its platform issue never lists the local issue\'s tasks', () => {
  const summary = {
    ...COMPLETE.summary, run_id: 'r-group', workflow: 'feature',
    issues: [{ number: 560, title: 'Public review' }, { number: 7, local: true, title: 'Private fix' }],
  };
  const issues = [
    { number: 560, title: 'Public review', state: 'OPEN', body: '- [ ] **Review**: the public task.' },
    { number: 7, local: true, title: 'Private fix', state: 'OPEN', body: '- [ ] **Secret patch**: the private task.' },
  ];
  const input = review.collectReviewInput({ summary, issues, commits: [], changedFiles: [], rangeRead: true });
  const out = review.reviewOutcome(input, verdict({
    tasks: [
      { task: 'Review', status: 'missing', evidence: 'nothing changed' },
      { task: 'Secret patch', status: 'missing', evidence: 'the private fix is not there' },
    ],
    recommendation: { action: 'redo', workflow: 'feature', reason: 'Do the missing part.' },
  }));
  assert.equal(out.complete, false);
  assert.ok(out.card, 'a card for the platform issue');
  assert.equal(out.card.params.number, 560);
  assert.doesNotMatch(out.card.params.body, /Secret patch|private/i);
});
