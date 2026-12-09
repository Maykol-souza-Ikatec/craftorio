// #147 (acceptance tests, written before the code): the roadmap's estimate shows the expected context
// next to the cost. estimateItem(item, runs) gains `context`: the median context (tokens the agents
// read: input + cache read + cache write, summed over the run's sessions) per complexity point of the
// past successful runs of the workflow, × the item's complexity; null when no past run has tokens.
// Runs are listRuns rows (packages/engine/domains/run/runs.js): `sessions` with `step_id`, `cost_usd`
// and `tokens`.
const test = require('node:test');
const assert = require('node:assert/strict');
const costEstimate = require('../../domains/usage/cost-estimate');

const WF = 'feature.yaml';

// A past run of complexity 3 (no issues) whose agents read `context` tokens (split over two sessions).
function run(runId, startedAt, context, { tokens = true, issues = [] } = {}) {
  const half = context / 2;
  const t = (n) => (tokens ? { tokens: { input: n * 0.1, output: 5000, cache_read: n * 0.8, cache_write: n * 0.1 } } : {});
  return {
    runId, file: WF, status: 'success', mock: false, startedAt, finishedAt: startedAt.replace('T10', 'T23'),
    inputs: {}, issues, durationMs: 60 * 60000, gateWaitMs: 0, progress: [],
    sessions: [{ step_id: 'develop', cost_usd: 3, ...t(half) }, { step_id: 'review', cost_usd: 1, ...t(half) }],
    costUsd: 4, childrenCostUsd: 0,
  };
}

// 30M, 45M and 60M at complexity 3 → median 15M per point
const history = () => [
  run('r1', '2026-09-01T10:00:00Z', 30e6),
  run('r2', '2026-09-02T10:00:00Z', 45e6),
  run('r3', '2026-09-03T10:00:00Z', 60e6),
];

test('#147 estimateItem: context is the median context of the past runs for the item\'s complexity', () => {
  const e = costEstimate.estimateItem({ workflow: WF, inputs: {}, issues: [] }, history());
  assert.equal(e.context, 45e6);
});

test('#147 estimateItem: the expected context scales with the complexity, next to the cost', () => {
  const e = costEstimate.estimateItem({ workflow: WF, inputs: {}, issues: [] }, history(), { complexity: 8 });
  assert.equal(e.context, 120e6);
  assert.equal(e.complexity, 8);
  assert.equal(typeof e.usd, 'number');
});

test('#147 estimateItem: an item\'s complexity label scales its expected context', () => {
  const backlog = [{ number: 12, title: 'x', labels: ['complexity:2'] }];
  const e = costEstimate.estimateItem({ workflow: WF, inputs: {}, issues: [{ number: 12, title: 'x' }] }, history(), { issues: backlog });
  assert.equal(e.context, 30e6);
});

test('#147 estimateItem: context is null when no past run recorded tokens', () => {
  const runs = history().map((r) => ({ ...r, sessions: r.sessions.map(({ tokens, ...s }) => s) }));
  const e = costEstimate.estimateItem({ workflow: WF, inputs: {}, issues: [] }, runs);
  assert.equal(e.context, null);
});
