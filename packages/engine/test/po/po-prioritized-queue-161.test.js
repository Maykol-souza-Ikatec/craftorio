// #161 acceptance, written before the code: the Product Owner plans the issues prioritized from the Quality and
// Security tabs ("prioritized, waiting for the Product Owner"), with the current roadmap, in one turn: it groups
// them into items (one run), places them in stages (parallel when files do not cross) and each item runs on the
// Security workflow (security findings) or the Refactor workflow (quality findings). Its cost is said first.
// Assumed exports of packages/engine/domains/po/product-owner.js (pure, no model call):
// - prioritizedPlanPrompt({ queue, roadmap }) → the turn's request text;
// - normalizePrioritizedPlan(answer, { queue, roadmap }) → { summary, groups: [{ issues, workflow, stage, files }] }
//   (stage 1-based like the PO's plan answer; workflow security.yaml / refactor.yaml, or their names);
// - prioritizedPlanEstimate({ usage, count }) → { count, usd, tokens } from the PO's past turns, synchronous;
// - prioritizedAutoPlanDue({ queue, now, quietMs }) → whether the PO plans by itself (a few minutes without a new one).
// A queue entry: { number, source: 'security' | 'quality', title, files, prioritizedAt }.
// The module is loaded inside each test so each fails on its own.
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../../domains/po/product-owner');

const NOW = Date.parse('2026-12-02T10:00:00.000Z');
const ago = (ms) => new Date(NOW - ms).toISOString();
const MINUTE = 60e3;

const DEPS = ['package.json', 'package-lock.json'];
const entry = (number, source, title, files, prioritizedAt = ago(MINUTE)) => ({ number, source, title, files, prioritizedAt });
const threeDependencyFindings = () => [
  entry(500, 'security', 'Security: upgrade lodash 4.17.20 → 4.17.21', DEPS),
  entry(501, 'security', 'Security: upgrade axios 0.21.1 → 0.21.2', DEPS),
  entry(502, 'security', 'Security: upgrade minimist 1.2.5 → 1.2.6', DEPS),
];
const roadmap = {
  state: 'paused',
  stages: [
    { id: 's1', name: 'Login screen', items: [{ id: 'i5', number: 5, issues: [{ number: 5 }], workflow: 'feature.yaml', status: 'done', files: ['src/login.js'] }] },
    { id: 's2', name: 'Checkout', items: [{ id: 'i6', number: 6, issues: [{ number: 6 }], workflow: 'feature.yaml', status: 'planned', files: ['src/checkout.js'] }] },
  ],
};
const numbers = (g) => (g.issues || []).map((i) => Number(typeof i === 'object' ? i.number : String(i).replace(/^#/, '')));
const SECURITY = /^security(\.ya?ml)?$/i;
const REFACTOR = /^refactor(\.ya?ml)?$/i;

// ---------- the request ----------

test('#161 prioritizedPlanPrompt: the three queued issues and the current roadmap go into the request', () => {
  const { prioritizedPlanPrompt } = load();
  const text = prioritizedPlanPrompt({ queue: threeDependencyFindings(), roadmap });
  assert.equal(typeof text, 'string');
  for (const n of [500, 501, 502]) assert.match(text, new RegExp(`#?${n}\\b`), `issue ${n} in the request`);
  assert.match(text, /lodash/);
  assert.match(text, /package\.json/, 'each issue\'s files');
  assert.match(text, /Login screen/, 'the roadmap\'s stages');
  assert.match(text, /Checkout/);
  assert.match(text, /security/i, 'where each issue comes from');
});

// ---------- the answer ----------

test('#161 normalizePrioritizedPlan: three issues grouped by the PO into one item give one item with three issues on the Security workflow', () => {
  const { normalizePrioritizedPlan } = load();
  const answer = { summary: 'One upgrade run.', groups: [{ issues: [500, 501, 502], stage: 1, reason: 'Three dependency upgrades: one run.' }] };
  const plan = normalizePrioritizedPlan(answer, { queue: threeDependencyFindings(), roadmap });
  assert.equal(plan.groups.length, 1, 'one item');
  assert.deepEqual(numbers(plan.groups[0]).sort(), [500, 501, 502]);
  assert.match(plan.groups[0].workflow, SECURITY);
  assert.ok(Number.isInteger(plan.groups[0].stage) && plan.groups[0].stage >= 1, 'placed in a stage');
});

test('#161 normalizePrioritizedPlan: each item\'s workflow: Security for security findings, Refactor for quality ones', () => {
  const { normalizePrioritizedPlan } = load();
  const queue = [entry(500, 'security', 'Security: upgrade lodash', DEPS), entry(432, 'quality', 'god-file in src/core.js', ['src/core.js'])];
  // the answer names no workflow (or a wrong one): the engine picks it from where the issue comes from
  const answer = { summary: '', groups: [{ issues: [500], stage: 1, reason: 'upgrade', workflow: 'feature.yaml' }, { issues: [432], stage: 1, reason: 'split' }] };
  const plan = normalizePrioritizedPlan(answer, { queue, roadmap });
  const of = (n) => plan.groups.find((g) => numbers(g).includes(n));
  assert.match(of(500).workflow, SECURITY);
  assert.match(of(432).workflow, REFACTOR);
});

test('#161 normalizePrioritizedPlan: an issue not in the queue is dropped; a queued issue the answer forgot is still planned', () => {
  const { normalizePrioritizedPlan } = load();
  const answer = { summary: '', groups: [{ issues: [500, 501, 999], stage: 1, reason: 'upgrades' }] };
  const plan = normalizePrioritizedPlan(answer, { queue: threeDependencyFindings(), roadmap });
  const all = plan.groups.flatMap(numbers);
  assert.equal(all.includes(999), false, 'never an issue outside the queue');
  assert.deepEqual([...new Set(all)].sort(), [500, 501, 502], 'every queued issue planned once');
});

test('#161 normalizePrioritizedPlan: two items whose files do not cross stay in the same stage (parallel)', () => {
  const { normalizePrioritizedPlan } = load();
  const queue = [entry(432, 'quality', 'god-file in src/a.js', ['src/a.js']), entry(433, 'quality', 'god-file in src/b.js', ['src/b.js'])];
  const answer = { summary: '', groups: [{ issues: [432], stage: 1, reason: 'a' }, { issues: [433], stage: 1, reason: 'b' }] };
  const plan = normalizePrioritizedPlan(answer, { queue, roadmap });
  assert.equal(plan.groups.length, 2);
  assert.equal(plan.groups[0].stage, plan.groups[1].stage, 'parallel: one stage');
});

test('#161 normalizePrioritizedPlan: two items whose files cross never share a stage', () => {
  const { normalizePrioritizedPlan } = load();
  const queue = [entry(432, 'quality', 'god-file in src/core.js', ['src/core.js']), entry(433, 'quality', 'long function in src/core.js', ['src/core.js', 'src/b.js'])];
  const answer = { summary: '', groups: [{ issues: [432], stage: 1, reason: 'a' }, { issues: [433], stage: 1, reason: 'b' }] };
  const plan = normalizePrioritizedPlan(answer, { queue, roadmap });
  const of = (n) => plan.groups.find((g) => numbers(g).includes(n));
  assert.notEqual(of(432).stage, of(433).stage, 'src/core.js is in both: different stages');
});

// ---------- the cost, said first ----------

test('#161 prioritizedPlanEstimate: the PO turn\'s estimate for n queued issues, from its past turns, without running it', () => {
  const { prioritizedPlanEstimate } = load();
  const usage = [
    { ts: '2026-11-30T10:00:00.000Z', agent: 'product-owner', projectId: 'p', model: 'claude-sonnet', costUsd: 0.2, tokens: { input: 800, output: 200 } },
    { ts: '2026-12-01T10:00:00.000Z', agent: 'product-owner', projectId: 'p', model: 'claude-sonnet', costUsd: 0.4, tokens: { input: 2400, output: 600 } },
  ];
  const out = prioritizedPlanEstimate({ usage, count: 3 });
  assert.equal(typeof out?.then, 'undefined', 'synchronous: no turn runs');
  assert.equal(out.count, 3);
  assert.ok(Number.isFinite(out.usd) && out.usd > 0, `usd: ${out.usd}`);
  assert.ok(Number.isFinite(out.tokens) && out.tokens > 0, `tokens: ${out.tokens}`);
});

test('#161 prioritizedPlanEstimate: with no past turn the estimate is still answered (unknown cost), never a throw', () => {
  const { prioritizedPlanEstimate } = load();
  const out = prioritizedPlanEstimate({ usage: [], count: 2 });
  assert.equal(out.count, 2);
  assert.ok(out.usd == null || out.usd >= 0);
  assert.ok(out.tokens == null || out.tokens >= 0);
});

// ---------- planning by itself after a few minutes without a new one ----------

test('#161 prioritizedAutoPlanDue: the last issue prioritized seconds ago: not yet', () => {
  const { prioritizedAutoPlanDue } = load();
  const queue = [entry(500, 'security', 'a', DEPS, ago(10 * MINUTE)), entry(501, 'security', 'b', DEPS, ago(10e3))];
  assert.equal(prioritizedAutoPlanDue({ queue, now: NOW, quietMs: 5 * MINUTE }), false);
});

test('#161 prioritizedAutoPlanDue: no new issue for longer than the quiet time: due', () => {
  const { prioritizedAutoPlanDue } = load();
  const queue = [entry(500, 'security', 'a', DEPS, ago(10 * MINUTE)), entry(501, 'security', 'b', DEPS, ago(6 * MINUTE))];
  assert.equal(prioritizedAutoPlanDue({ queue, now: NOW, quietMs: 5 * MINUTE }), true);
});

test('#161 prioritizedAutoPlanDue: an empty queue is never due; the default quiet time is a few minutes', () => {
  const { prioritizedAutoPlanDue } = load();
  assert.equal(prioritizedAutoPlanDue({ queue: [], now: NOW }), false);
  assert.equal(prioritizedAutoPlanDue({ queue: [entry(500, 'security', 'a', DEPS, ago(10e3))], now: NOW }), false, 'seconds ago: not yet');
  assert.equal(prioritizedAutoPlanDue({ queue: [entry(500, 'security', 'a', DEPS, ago(60 * MINUTE))], now: NOW }), true, 'an hour ago: due');
});
