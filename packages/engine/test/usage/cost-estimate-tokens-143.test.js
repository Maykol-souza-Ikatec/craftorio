// #143 acceptance tests (written before the code): the roadmap's estimates in tokens
// (packages/engine/domains/usage/cost-estimate.js), from the runs of every CLI.
//
// Contract assumed (the developer implements it):
// - estimateItem(item, runs, opts) keeps today's fields (usd, minutes, context, perPoint, complexity, runs,
//   basis, estimated) and adds `tokens`: the median per step and complexity point of the past runs'
//   tokens (input + output; cache reads and writes left out, as in session-cost.js sessionTokens)
//   × the item's complexity, rounded to a whole token.
// - A past run counts in the token estimate whatever its CLI: a Codex run with no US$ and no price (its
//   sessions' cost unknown, #117) is no longer left out; `runs` counts it. Its `usd` may then be null or
//   only from the priced runs: these tests do not read it.
// - withEstimates: a stage's `estimate.tokens` sums its items' tokens, like `estimate.usd`.
// Runs are listRuns rows (packages/engine/domains/run/runs.js), as cost-estimate.test.js builds them.
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../../domains/usage/cost-estimate');

const WF = 'feature.yaml';
const tok = (input, output, cache_read = 0, cache_write = 0) => ({ input, output, cache_read, cache_write, reasoning: 0 });

// a finished real run of WF with no issues (complexity 3) and one `develop` session
function run(runId, day, session) {
  const startedAt = `2026-09-${String(day).padStart(2, '0')}T10:00:00Z`;
  return {
    runId, file: WF, status: 'success', mock: false, startedAt, finishedAt: startedAt.replace('T10', 'T11'),
    inputs: {}, issues: [], durationMs: 3600000, gateWaitMs: 0, progress: [{ step: 'develop', type: 'agent', durationMs: 3600000 }],
    sessions: [{ step_id: 'develop', ...session }], costUsd: session.cost_usd || 0, childrenCostUsd: 0,
  };
}
const claude = (input, output, cost) => ({ provider: 'claude', model: 'claude-opus-5-5', cost_usd: cost, tokens: tok(input, output, 5000000, 400000) });
const codex = (input, output) => ({ provider: 'codex', model: 'gpt-5-codex', cost_usd: null, tokens: tok(input, output, 2000000, 0) });
const ITEM = { workflow: WF, inputs: {}, issues: [] };

test('#143 estimateItem: tokens = median per complexity point of input + output × the item\'s complexity, cache left out', () => {
  // each run: 300k input + 60k output = 360k (3 points: 120k per point); its 5.4M of cache not counted
  const runs = [1, 2, 3].map((d) => run(`r${d}`, d, claude(300000, 60000, 1.2)));
  const e = load().estimateItem(ITEM, runs, { complexity: 6 });
  assert.equal(e.tokens, 720000);
});

test('#143 estimateItem: a Codex run with no cost and no price gives an estimate in tokens (no longer left out)', () => {
  const e = load().estimateItem(ITEM, [run('c1', 1, codex(500000, 100000))]);
  assert.notEqual(e, null, 'one successful Codex run is enough for an estimate');
  assert.equal(e.runs, 1);
  assert.equal(e.tokens, 600000);
});

test('#143 estimateItem: Codex runs count in the median with the Claude runs', () => {
  // per point: 100k, 200k (Claude) and 300k (Codex) → median 200k × 3 = 600k (450k if Codex were left out)
  const runs = [run('a', 1, claude(250000, 50000, 0.5)), run('b', 2, claude(500000, 100000, 1)), run('c', 3, codex(750000, 150000))];
  const e = load().estimateItem(ITEM, runs);
  assert.equal(e.runs, 3);
  assert.equal(e.tokens, 600000);
});

test('#143 withEstimates: a stage\'s estimate sums its items\' tokens', () => {
  const runs = [1, 2, 3].map((d) => run(`r${d}`, d, claude(300000, 60000, 1.2)));
  const issue = (number, c) => ({ number, title: `Issue ${number}`, labels: [{ name: `complexity:${c}` }] });
  const roadmap = { state: 'planned', stages: [{ id: 's1', items: [
    { id: 'a', status: 'planned', workflow: WF, inputs: {}, issues: [{ number: 1, title: 'Issue 1' }] },
    { id: 'b', status: 'planned', workflow: WF, inputs: {}, issues: [{ number: 2, title: 'Issue 2' }] },
  ] }] };
  const [stage] = load().withEstimates(roadmap, runs, { issues: [issue(1, 2), issue(2, 5)] }).stages;
  // 120k per point: item a 2 points = 240k, item b 5 points = 600k
  assert.deepEqual(stage.items.map((x) => x.estimate?.tokens), [240000, 600000]);
  assert.equal(stage.estimate.tokens, 840000);
});
