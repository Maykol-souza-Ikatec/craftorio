// #161: the Product Owner's plan of the prioritized queue kept runnable (packages/engine/domains/po/product-owner.js
// normalizePrioritizedPlan / prioritizedPlanPrompt, from po-prioritized.js), beyond the acceptance tests of
// po-prioritized-queue-161.test.js: a group one run cannot take is split (security kinds, local and platform
// issues), a release entry is never numbered as a stage, a stage number past the last one leaves no gap, a group
// never lands in a finished stage nor before a stage whose files it crosses, and Apply's `rest: false` plans only
// the issues the plan names.
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizePrioritizedPlan, prioritizedPlanPrompt } = require('../../domains/po/product-owner');

const DEPS = ['package.json', 'package-lock.json'];
const entry = (number, source, title, files, more = {}) => ({ number, source, title, files, prioritizedAt: '2026-12-02T09:59:00.000Z', ...more });
const sorted = (list) => list.map(String).sort();
const groupOf = (plan, key) => plan.groups.find((g) => g.issues.includes(key));
const item = (n, status, files = []) => ({ id: `i${n}`, number: n, issues: [{ number: n }], workflow: 'feature.yaml', status, files });

// ---------- groups one run can take ----------

test('#161 normalizePrioritizedPlan: one asked group of a dependency, two secrets and a malicious package becomes four items', () => {
  const queue = [
    entry(500, 'security', 'upgrade lodash', DEPS, { kind: 'dependency' }),
    entry(510, 'security', 'secret in config.js', ['config.js'], { kind: 'secret' }),
    entry(511, 'security', 'secret in deploy.sh', ['deploy.sh'], { kind: 'secret' }),
    entry(512, 'security', 'malicious package evil-pkg', DEPS, { kind: 'malicious' }),
  ];
  const answer = { summary: '', groups: [{ issues: [500, 510, 511, 512], stage: 1, reason: 'all security' }] };
  const plan = normalizePrioritizedPlan(answer, { queue, roadmap: { stages: [] } });
  assert.equal(plan.groups.length, 4);
  assert.deepEqual(plan.groups.map((g) => g.issues.length), [1, 1, 1, 1], 'each one alone');
  assert.ok(plan.groups.every((g) => g.workflowName === 'Security'));
});

test('#161 normalizePrioritizedPlan: dependency findings of the same kind stay one item', () => {
  const queue = [entry(500, 'security', 'lodash', DEPS, { kind: 'dependency' }), entry(501, 'security', 'axios', DEPS, { kind: 'dependency' })];
  const plan = normalizePrioritizedPlan({ groups: [{ issues: [500, 501], stage: 1, reason: 'upgrades' }] }, { queue, roadmap: { stages: [] } });
  assert.equal(plan.groups.length, 1);
  assert.deepEqual(sorted(plan.groups[0].issues), ['500', '501']);
});

test('#161 normalizePrioritizedPlan: a local issue (L-n) and a platform issue never share an item', () => {
  const queue = [entry(3, 'quality', 'god-file in src/a.js', ['src/a.js'], { local: true }), entry(432, 'quality', 'god-file in src/b.js', ['src/b.js'])];
  const plan = normalizePrioritizedPlan({ groups: [{ issues: ['L-3', 432], stage: 1, reason: 'both quality' }] }, { queue, roadmap: { stages: [] } });
  assert.equal(plan.groups.length, 2);
  assert.deepEqual(sorted(plan.groups.map((g) => g.issues.join(','))), ['432', 'L-3']);
});

test('#161 normalizePrioritizedPlan: a security and a quality finding asked together become two items, each on its workflow', () => {
  const queue = [entry(500, 'security', 'lodash', DEPS, { kind: 'dependency' }), entry(432, 'quality', 'god-file in src/a.js', ['src/a.js'])];
  const plan = normalizePrioritizedPlan({ groups: [{ issues: [500, 432], stage: 1, reason: 'mixed' }] }, { queue, roadmap: { stages: [] } });
  assert.equal(plan.groups.length, 2);
  assert.equal(groupOf(plan, 500).workflowName, 'Security');
  assert.equal(groupOf(plan, 432).workflowName, 'Refactor');
});

// ---------- stages ----------

test('#161 normalizePrioritizedPlan: stage numbers past the last stage add new stages at the end, without a gap', () => {
  const roadmap = { stages: [{ name: 'One', items: [item(5, 'planned', ['src/x.js'])] }, { name: 'Two', items: [item(6, 'planned', ['src/y.js'])] }] };
  const queue = [entry(432, 'quality', 'a', ['src/a.js']), entry(433, 'quality', 'b', ['src/b.js']), entry(434, 'quality', 'c', ['src/c.js'])];
  const answer = { groups: [{ issues: [432], stage: 5, reason: 'a' }, { issues: [433], stage: 5, reason: 'b' }, { issues: [434], stage: 9, reason: 'c' }] };
  const plan = normalizePrioritizedPlan(answer, { queue, roadmap });
  assert.equal(groupOf(plan, 432).stage, 3, 'the first stage past the roadmap\'s two');
  assert.equal(groupOf(plan, 433).stage, 3, 'the same number: the same new stage');
  assert.equal(groupOf(plan, 434).stage, 4, 'the next number: the next new stage, never stage 9');
});

test('#161 normalizePrioritizedPlan: a release entry is not a stage: "Stage 2" is the stage after it', () => {
  const roadmap = { stages: [
    { name: 'One', items: [item(5, 'planned', ['src/x.js'])] },
    { kind: 'release', id: 'rel-1', name: '1.0.0', items: [] },
    { name: 'Two', items: [item(6, 'planned', ['src/y.js'])] },
  ] };
  const plan = normalizePrioritizedPlan({ groups: [{ issues: [432], stage: 2, reason: 'a' }] }, { queue: [entry(432, 'quality', 'a', ['src/a.js'])], roadmap });
  assert.equal(plan.groups[0].stage, 2);
});

test('#161 normalizePrioritizedPlan: a group asked in a finished stage goes to the next open one', () => {
  const roadmap = { stages: [{ name: 'Done', items: [item(5, 'done', ['src/x.js'])] }, { name: 'Open', items: [item(6, 'planned', ['src/y.js'])] }] };
  const plan = normalizePrioritizedPlan({ groups: [{ issues: [432], stage: 1, reason: 'a' }] }, { queue: [entry(432, 'quality', 'a', ['src/a.js'])], roadmap });
  assert.equal(plan.groups[0].stage, 2);
});

test('#161 normalizePrioritizedPlan: a group goes after the stage of a planned item whose files it crosses', () => {
  const roadmap = { stages: [{ name: 'Core', items: [item(5, 'planned', ['src/core.js'])] }, { name: 'Other', items: [item(6, 'planned', ['src/y.js'])] }] };
  const plan = normalizePrioritizedPlan({ groups: [{ issues: [432], stage: 1, reason: 'a' }] }, { queue: [entry(432, 'quality', 'core', ['src/core.js'])], roadmap });
  assert.equal(plan.groups[0].stage, 2);
});

test('#161 normalizePrioritizedPlan with rest: false (Apply): a queued issue the plan does not name is not planned', () => {
  const queue = [entry(432, 'quality', 'a', ['src/a.js']), entry(433, 'quality', 'b', ['src/b.js'])];
  const plan = normalizePrioritizedPlan({ groups: [{ issues: [432], stage: 1, reason: 'a' }] }, { queue, roadmap: { stages: [] }, rest: false });
  assert.deepEqual(plan.groups.map((g) => g.issues), [[432]]);
});

test('#161 normalizePrioritizedPlan: an empty or broken answer still plans every queued issue, one item each', () => {
  const queue = [entry(432, 'quality', 'a', ['src/a.js']), entry(433, 'quality', 'b', ['src/b.js'])];
  for (const raw of [null, {}, { groups: 'nope' }]) {
    const plan = normalizePrioritizedPlan(raw, { queue, roadmap: { stages: [] } });
    assert.deepEqual(sorted(plan.groups.flatMap((g) => g.issues)), ['432', '433']);
    assert.equal(plan.summary, '');
  }
});

// ---------- the request ----------

test('#161 prioritizedPlanPrompt: a release shows as "(not a stage)" and the stages after it keep their own numbers', () => {
  const roadmap = { state: 'paused', stages: [
    { name: 'Login', items: [item(5, 'done')] },
    { kind: 'release', id: 'rel-1', name: '1.0.0', items: [] },
    { name: 'Checkout', items: [item(6, 'planned')] },
  ] };
  const text = prioritizedPlanPrompt({ queue: [entry(500, 'security', 'upgrade lodash', DEPS, { kind: 'dependency' })], roadmap });
  assert.match(text, /Stage 1 "Login"/);
  assert.match(text, /Release "1\.0\.0" \(not a stage\)/);
  assert.match(text, /Stage 2 "Checkout"/);
  assert.equal(/Stage 3/.test(text), false, 'the release is never numbered');
  assert.match(text, /#500 upgrade lodash · security finding \(dependency\)/);
});

test('#161 prioritizedPlanPrompt: a local issue is listed as L-n; an empty roadmap and queue still give a request', () => {
  const text = prioritizedPlanPrompt({ queue: [entry(3, 'quality', 'god-file', [], { local: true })], roadmap: { stages: [] } });
  assert.match(text, /L-3 god-file · quality finding · files: \(none named\)/);
  assert.match(text, /\(empty\)/);
  assert.match(prioritizedPlanPrompt({ queue: [], roadmap: null }), /\(none\)/);
});
