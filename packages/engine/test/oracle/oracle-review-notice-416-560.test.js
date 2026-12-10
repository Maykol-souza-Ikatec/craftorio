// #416 × #560: a finished code run is reviewed (#560) and still told by its notice (#416), so runs of
// issues that finish together keep grouping as "2 runs finished" in the feed. Seams: createWake
// (oracle-wake.js), whose batch reaches onWake with both `notices` and `reviews`; createOracle's wake
// (oracle.js), which posts the notices first, whether the review turn runs, fails, is out of budget or
// must wait behind another turn. Fixtures: test/fixtures/oracle-run-review-560.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { createWake } = require('../../domains/oracle/oracle-wake');
const { createOracle } = require('../../domains/oracle/oracle');
const { CASES, COMPLETE } = require('../fixtures/oracle-run-review-560');

function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-review-notice-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const finished = (summary) => ({ type: 'workflow.finished', ts: '2026-12-10T10:00:00Z', run_id: summary.run_id, status: 'success', summary: { ...summary, status: 'success' } });
const TWO = [CASES[2].summary, COMPLETE.summary];

function wakeOf(t, { settings = {}, onWake }) {
  const events = new EventEmitter();
  const dir = tmpDir(t);
  const wake = createWake({ events, settings: () => settings, file: () => path.join(dir, 'wake.json'), onWake, batchMs: 60e3 });
  t.after(() => wake.stop());
  return { events, wake };
}

async function batchOf(t, summaries, settings = {}) {
  let got = null;
  const { events, wake } = wakeOf(t, { settings, onWake: (b) => { got = b; return {}; } });
  for (const s of summaries) events.emit('run:event', finished(s));
  await wake.flush();
  return got;
}

function oracleWith(t, { reviewFacts = async () => ({}), settings = {}, spentUsd = 0 } = {}) {
  const dir = tmpDir(t);
  if (spentUsd) fs.writeFileSync(path.join(dir, 'usage.jsonl'), `${JSON.stringify({ ts: new Date().toISOString(), provider: 'claude', costUsd: spentUsd })}\n`);
  const o = createOracle({
    dir: () => dir,
    tools: () => [],
    bridge: { start: async () => { throw new Error('not needed'); } },
    mcpCommand: () => { throw new Error('not needed'); },
    skillsDirs: () => [],
    resolveCommand: () => { throw new Error('not needed'); },
    refuseReal: () => { throw new Error('Simulation only: no real model in tests.'); },
    agent: () => ({ model: 'claude-opus-5-5', effort: 'high' }),
    settings: () => settings,
    reviewFacts,
  });
  t.after(() => o.release());
  return o;
}

const factsOf = (c) => async () => ({ issues: c.issues, commits: c.commits, changedFiles: c.changedFiles });
const noticesOf = (o) => o.history().filter((m) => m.kind === 'notice');

test('#416/#560 two code runs that finish together reach the Oracle as two issue notices and two reviews', async (t) => {
  const b = await batchOf(t, TWO);
  assert.deepEqual(b.notices.map((n) => n.runId), TWO.map((s) => s.run_id));
  assert.ok(b.notices.every((n) => n.issueKey), JSON.stringify(b.notices));
  assert.deepEqual(b.reviews.map((r) => r.runId), TWO.map((s) => s.run_id));
  assert.deepEqual(b.lines, []);
});

test('#416/#560 one code run alone: its notice and its review', async (t) => {
  const b = await batchOf(t, [COMPLETE.summary]);
  assert.equal(b.notices.length, 1);
  assert.equal(b.reviews.length, 1);
});

test('#560 the `finished` event off: no notice and no review', async (t) => {
  const b = await batchOf(t, TWO, { oracle: { wakeOn: ['gate'] } });
  assert.equal(b, null);
});

test('#416/#560 simulated: the notices are posted together, before the simulated reviews', async (t) => {
  const o = oracleWith(t, { reviewFacts: factsOf(CASES[2]) });
  const b = await batchOf(t, TWO);
  await o.wake({ ...b, mock: true });
  const kinds = o.history().map((m) => m.kind);
  assert.deepEqual(kinds.slice(0, 2), ['notice', 'notice']);
  assert.equal(kinds.filter((k) => k === 'review').length, 2);
});

test('#416/#560 a review turn that fails still leaves both notices and one line per review', async (t) => {
  // not simulated: the turn throws (refuseReal)
  const o = oracleWith(t, { reviewFacts: factsOf(CASES[2]) });
  const b = await batchOf(t, TWO);
  await o.wake({ ...b, mock: false });
  assert.equal(noticesOf(o).length, 2);
  assert.equal(o.history().filter((m) => m.kind === 'review').length, 2);
});

test('#416/#560 a review out of budget still leaves both notices', async (t) => {
  // a spent budget: today's turns cost more than the cap
  const o = oracleWith(t, { reviewFacts: factsOf(CASES[2]), settings: { oracle: { dailyBudgetUsd: 1 } }, spentUsd: 5 });
  const b = await batchOf(t, TWO);
  const res = await o.wake({ ...b, mock: true });
  assert.ok(res.refused, JSON.stringify(res));
  assert.equal(noticesOf(o).length, 2);
  assert.ok(o.history().some((m) => m.kind === 'wake-refused'));
});

test('#416/#560 a turn in progress delays the reviews, never the notices, and they are not posted twice', async (t) => {
  let release;
  const held = new Promise((r) => { release = r; });
  let calls = 0;
  const o = oracleWith(t, { reviewFacts: async () => { calls += 1; if (calls === 1) await held; return {}; } });
  // a first review keeps the Oracle busy
  const first = o.wake({ reviews: [{ runId: COMPLETE.summary.run_id, summary: COMPLETE.summary }], mock: true });
  let answer = null;
  const { events, wake } = wakeOf(t, { onWake: async (b) => { answer = await o.wake({ ...b, mock: true }); return answer; } });
  for (const s of TWO) events.emit('run:event', finished(s));
  await wake.flush();
  assert.equal(answer.deferred, true);
  assert.equal(noticesOf(o).length, 2, 'the notices are posted while the reviews wait');
  release();
  await first;
  await wake.flush();
  assert.equal(noticesOf(o).length, 2, 'not posted again');
  assert.ok(o.history().filter((m) => m.kind === 'review').length >= 3);
});
