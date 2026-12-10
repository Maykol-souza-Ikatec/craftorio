// #560 internals: oracle.wake({ reviews }) with the facts from reviewFacts. A simulated batch posts a
// simulated review (no model, cost 0, no card); an issue with no task list posts its line with no model
// call; a review with lines still answers the lines. Fixtures: test/fixtures/oracle-run-review-560.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createOracle } = require('../../domains/oracle/oracle');
const { CASES, COMPLETE } = require('../fixtures/oracle-run-review-560');

function oracleWith(t, reviewFacts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-review-wake-560-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const o = createOracle({
    dir: () => dir,
    tools: () => [],
    bridge: { start: async () => { throw new Error('not needed'); } },
    mcpCommand: () => { throw new Error('not needed'); },
    skillsDirs: () => [],
    resolveCommand: () => { throw new Error('not needed'); },
    refuseReal: () => { throw new Error('Simulation only: no real model in tests.'); },
    agent: () => ({ model: 'claude-opus-5-5', effort: 'high' }),
    settings: () => ({}),
    reviewFacts,
  });
  t.after(() => o.release());
  return o;
}

test('#560 wake: a simulated review is posted with no model call, no cost and no card', async (t) => {
  const c = CASES[2];
  let asked = null;
  const o = oracleWith(t, async (runId, summary) => { asked = { runId, summary }; return { issues: c.issues, commits: c.commits, changedFiles: c.changedFiles }; });
  const res = await o.wake({ reviews: [{ runId: c.summary.run_id, summary: c.summary }], mock: true });
  assert.equal(asked.runId, c.summary.run_id);
  assert.equal(res.reviews.length, 1);
  const review = o.history().find((m) => m.kind === 'review');
  assert.equal(review.runId, c.summary.run_id);
  assert.equal(review.simulated, true);
  assert.equal(review.costUsd, 0);
  assert.equal(o.history().some((m) => m.kind === 'action'), false);
});

test('#560 wake: an issue with no task list is one line, with no model call', async (t) => {
  const o = oracleWith(t, async () => ({ issues: [{ ...COMPLETE.issues[0], body: 'No tasks here.' }], commits: [], changedFiles: [] }));
  // not simulated: a model call would throw (refuseReal), so the line proves none was made
  await o.wake({ reviews: [{ runId: COMPLETE.summary.run_id, summary: COMPLETE.summary }], mock: false });
  const review = o.history().find((m) => m.kind === 'review');
  assert.ok(review && !review.error, JSON.stringify(o.history()));
  assert.match(review.text, /no task list/);
});

test('#560 wake: facts that cannot be read leave the review with no task list, never an error', async (t) => {
  const o = oracleWith(t, async () => { throw new Error('gh is not installed'); });
  await o.wake({ reviews: [{ runId: COMPLETE.summary.run_id, summary: COMPLETE.summary }], mock: false });
  const review = o.history().find((m) => m.kind === 'review');
  assert.ok(review && !review.error);
});

test('#560 wake: reviews and lines in one batch: both are answered', async (t) => {
  const c = CASES[0];
  const o = oracleWith(t, async () => ({ issues: c.issues, commits: c.commits, changedFiles: c.changedFiles }));
  const res = await o.wake({ lines: ['10:00:00 r-1: gate review waits for the owner'], runIds: ['r-1'], reviews: [{ runId: c.summary.run_id, summary: c.summary }], mock: true });
  assert.ok(res.message);
  assert.equal(res.reviews.length, 1);
  assert.ok(o.history().some((m) => m.kind === 'wake'));
});
