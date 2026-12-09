// #147 (acceptance tests, written before the code): a run's context allowance follows its issues'
// complexity instead of one fixed number per workflow. On 2026-11-27/28 a one-line fix and a screen
// redesign had the same 40M, and two big runs paused at the context_limit gate near their end.
// The API these tests pin down (the developer implements it):
//   - orchestrator.limits.context_per_point (tokens per complexity point, e.g. 8M), context_floor and
//     context_ceiling (the allowance never goes below / above them). The allowance is
//     context_per_point × the run's complexity, clamped to [floor, ceiling].
//   - The run's complexity: the sum of its issues' `complexity:n` labels (WorkflowRun option
//     `issues`, each with its `labels`, strings or { name }), 3 for an issue without one, 3 for a run
//     without issues (as the roadmap's estimates count: cost-estimate.js complexityOfIssues).
//   - A fixed orchestrator.limits.max_total_context still wins over the per-point base.
//   - run.effectiveLimits().context (and so contextGate) uses that allowance; the context_limit gate
//     is unchanged (Continue grants another block of the allowance, Stop ends the run).
//   - The run's start says its allowance and why, before the first agent turn: an event (a `log`
//     line in the run's chat) whose text has "complexity <n> → <m>M" (e.g. "complexity 8 → 64M").
// Seams: a WorkflowRun built and not started (its checks called as a run calls them before a turn,
// like engine-night-limits-337.test.js), one tiny simulated run for the start line, and the bundled
// workflow files.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
const { WorkflowRun } = require('../../engine/workflow');

// no simulated waits in this file (read by the mock provider on every call)
process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0';

const ROOT = path.resolve(__dirname, '../../../..');

const FIXTURE = ({ fixed = null } = {}) => `apiVersion: craftorio/v1
kind: Workflow
metadata: { name: fixture-context-allowance-147 }
providers:
  claude: { type: claude-code, command: claude, args: ["-p", "--model", "{{ model }}"] }
orchestrator:
  limits:
    max_total_duration: 8h
    context_per_point: 8M
    context_floor: 12M
    context_ceiling: 120M
${fixed ? `    max_total_context: ${fixed}\n` : ''}agents:
  dev: { provider: claude, model: claude-opus-5-5, session: ephemeral }
steps:
  - id: develop
    agent: dev
    prompt: "Implement it."
`;

const issue = (number, complexity) => ({
  number, title: `Issue ${number}`, labels: complexity == null ? ['enhancement'] : ['enhancement', `complexity:${complexity}`],
});

function newRun(t, { text = FIXTURE(), issues, ...options } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-context-allowance-147-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'wf.yaml');
  fs.writeFileSync(file, text);
  const run = new WorkflowRun({ file, inputs: {}, mock: true, runsDir: path.join(dir, 'runs'), skillsDirs: [], ...(issues ? { issues } : {}), ...options });
  run.orchestrator = { id: 'orchestrator' };
  const events = [];
  run.on('event', (ev) => events.push(ev));
  return { run, events };
}

const allowance = (t, opts) => newRun(t, opts).run.effectiveLimits().context;

// what the run's agents have read so far
function used(run, context) {
  run.sessions.clear();
  run.sessions.set('s1', { id: 's1', agent: 'dev', costUsd: 0, tokens: { input: 0, output: 0, cache_read: context, cache_write: 0 } });
}

// contextGate with the gate stubbed: → the gates it asked for (id, choices, message)
async function contextAsks(run, answer = 'continue') {
  const asked = [];
  const real = run.requestApproval;
  run.requestApproval = async (g) => { asked.push({ id: g.id, choices: (g.choices || []).map((c) => c.id), labels: (g.choices || []).map((c) => c.label), message: String(g.message || '') }); return { answer }; };
  try { await run.contextGate('develop'); } finally { run.requestApproval = real; }
  return asked;
}

// ---- the scaled allowance ------------------------------------------------------------------------

test('#147 two runs of complexity 2 and 8 get different allowances: 16M and 64M (8M per point)', (t) => {
  assert.equal(allowance(t, { issues: [issue(1, 2)] }), 16000000);
  assert.equal(allowance(t, { issues: [issue(2, 8)] }), 64000000);
});

test('#147 the complexity is the sum of the run\'s issues\' complexity labels, 3 for an issue without one', (t) => {
  // 2 + 3 (no label) + 4 = 9 → 72M
  assert.equal(allowance(t, { issues: [issue(1, 2), issue(2, null), issue(3, 4)] }), 72000000);
});

test('#147 a run without issues counts complexity 3, as the roadmap\'s estimates do', (t) => {
  assert.equal(allowance(t), 24000000);
});

test('#147 a complexity label given as { name } counts too', (t) => {
  assert.equal(allowance(t, { issues: [{ number: 5, title: 'x', labels: [{ name: 'complexity:5' }] }] }), 40000000);
});

test('#147 the allowance never goes below the floor: complexity 1 (8M) gets context_floor 12M', (t) => {
  assert.equal(allowance(t, { issues: [issue(1, 1)] }), 12000000);
});

test('#147 the allowance never goes above the ceiling: complexity 20 (160M) gets context_ceiling 120M', (t) => {
  assert.equal(allowance(t, { issues: [issue(1, 20)] }), 120000000);
});

test('#147 a workflow\'s fixed max_total_context still wins over the per-point base', (t) => {
  assert.equal(allowance(t, { text: FIXTURE({ fixed: '40M' }), issues: [issue(1, 8)] }), 40000000);
  assert.equal(allowance(t, { text: FIXTURE({ fixed: '40M' }), issues: [issue(1, 2)] }), 40000000);
});

// ---- the gate, unchanged ------------------------------------------------------------------------

test('#147 under its scaled allowance a run goes on without a gate', async (t) => {
  const { run } = newRun(t, { issues: [issue(1, 2)] });
  used(run, 15000000);
  assert.deepEqual((await contextAsks(run)).map((g) => g.id), []);
});

test('#147 past its scaled allowance a run pauses at the context_limit gate with Continue and Stop', async (t) => {
  const { run } = newRun(t, { issues: [issue(1, 2)] });
  used(run, 17000000);
  const asked = await contextAsks(run);
  assert.deepEqual(asked.map((g) => g.id), ['develop:context_limit']);
  assert.deepEqual(asked[0].choices, ['continue', 'stop']);
  assert.match(asked[0].message, /16\.0M/, 'the gate names the run\'s own allowance');
});

test('#147 the same context does not pause a run of complexity 8 (64M)', async (t) => {
  const { run } = newRun(t, { issues: [issue(1, 8)] });
  used(run, 17000000);
  assert.deepEqual((await contextAsks(run)).map((g) => g.id), []);
});

test('#147 Continue at the gate grants another block of the run\'s allowance', async (t) => {
  const { run } = newRun(t, { issues: [issue(1, 2)] });
  used(run, 17000000);
  const asked = await contextAsks(run);
  assert.match(asked[0].labels[0], /16\.0M/);
  // 17M + 16M = 33M: 30M goes on, 34M pauses again
  used(run, 30000000);
  assert.deepEqual((await contextAsks(run)).map((g) => g.id), []);
  used(run, 34000000);
  assert.deepEqual((await contextAsks(run)).map((g) => g.id), ['develop:context_limit']);
});

test('#147 Stop at the gate ends the run as cancelled', async (t) => {
  const { run } = newRun(t, { issues: [issue(1, 2)] });
  used(run, 17000000);
  await assert.rejects(() => contextAsks(run, 'stop'), /Cancelled/);
});

// ---- said up front --------------------------------------------------------------------------------

test('#147 the run\'s start shows its allowance and why ("complexity 8 → 64M"), before the first agent turn', async (t) => {
  const { run, events } = newRun(t, { issues: [issue(147, 8)] });
  await run.start();
  const texts = events.map((e) => JSON.stringify(e));
  const at = texts.findIndex((s) => s.includes('complexity 8 → 64M'));
  assert.notEqual(at, -1, 'an event of the run says "complexity 8 → 64M"');
  const firstTurn = events.findIndex((e) => String(e.type).startsWith('session.'));
  assert.equal(firstTurn === -1 || at < firstTurn, true, `said before the first agent turn (line at ${at}, first session event at ${firstTurn})`);
});

// ---- the bundled workflows ----------------------------------------------------------------------

// #306: the repository's hero copies are gone; it runs the bundled feature.yaml.
// #309: its allowance is the guard rail now (context-guard-rail-309.test.js), so the per-point shape is
// no longer required: only that a feature.yaml run has an allowance.
for (const rel of ['workflows/feature.yaml']) {
  test(`#147 a ${rel} run has a context allowance`, (t) => {
    assert.equal(yaml.load(fs.readFileSync(path.join(ROOT, rel), 'utf8')).kind, 'Workflow');
    const lim = allowance(t, { file: path.join(ROOT, rel), inputs: { task: 'a task', repo_path: os.tmpdir() } });
    assert.equal(lim != null && lim > 0, true, `an allowance (found ${lim})`);
  });
}
