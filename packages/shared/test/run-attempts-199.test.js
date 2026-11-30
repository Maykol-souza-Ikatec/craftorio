// packages/shared/run-attempts.js (#199): the runs a Retry replaced are folded under the latest
// attempt. One rule for the sidebar's run list, the run picker and the Runs screen: it loads in
// node (require) and in the renderer (<script>, window.RunAttempts), like roadmap-model.js.
//
// Contract these acceptance tests fix (written before the code):
//   RunAttempts.group(runs) → [{ run, attempt, earlier }]
//   - runs: plain run objects, `id` (sidebar) or `runId` (the Runs screen's rows), status,
//     workflow, project/projectId, issues ([{ number }] or numbers), startedAt, and optionally
//     `retryOf` (the run a roadmap Retry replaced, #112) and `waiting` (true: at a gate).
//   - a later run replaces an earlier one when it names it in `retryOf` (a roadmap Retry), or
//     when it runs the same non-empty issues with the same workflow in the same project after
//     the earlier one failed/was interrupted (a Retry by hand).
//   - a run waiting at a gate is never folded; a run that is still running is never folded.
//   - one entry per latest attempt, in the order the runs came in; `earlier`: the replaced runs,
//     newest first; `attempt`: 1 + how many runs it replaced (the roadmap card's "attempt n", #384).
const test = require('node:test');
const assert = require('node:assert/strict');

// required inside each test: the module does not exist before the change
const load = () => require('../run-attempts.js');

const T0 = Date.parse('2026-11-30T16:42:49Z');
const min = (n) => T0 + n * 60000;
function run(id, over = {}) {
  return { id, status: 'failed', workflow: 'security.yaml', project: 'AI Memory', projectId: 'ai-memory', issues: [{ number: 2405 }], startedAt: min(0), ...over };
}
// plain values out of a group (never hand the objects to an assertion)
const shape = (groups) => Array.from(groups, (g) => ({ id: g.run.id || g.run.runId, attempt: g.attempt, earlier: Array.from(g.earlier, (r) => r.id || r.runId) }));

test('#199 a roadmap Retry (retryOf) folds the failed run under the new one: attempt 2', () => {
  const { group } = load();
  const runs = [
    run('20261130-164249-67b378bf', { status: 'failed', startedAt: min(0) }),
    run('20261130-164607-de19b331', { status: 'running', startedAt: min(4), retryOf: '20261130-164249-67b378bf' }),
  ];
  assert.deepEqual(shape(group(runs)), [{ id: '20261130-164607-de19b331', attempt: 2, earlier: ['20261130-164249-67b378bf'] }]);
});

test('#199 the order of the input does not change the grouping (the newer run wins)', () => {
  const { group } = load();
  const runs = [
    run('b', { status: 'running', startedAt: min(4), retryOf: 'a' }),
    run('a', { status: 'failed', startedAt: min(0) }),
  ];
  assert.deepEqual(shape(group(runs)), [{ id: 'b', attempt: 2, earlier: ['a'] }]);
});

test('#199 a Retry by hand (same issues, workflow and project after a failure, no retryOf) is the same item', () => {
  const { group } = load();
  const runs = [
    run('a', { status: 'interrupted', startedAt: min(0), issues: [2405] }),
    run('b', { status: 'running', startedAt: min(5), issues: [{ number: 2405 }] }),
  ];
  assert.deepEqual(shape(group(runs)), [{ id: 'b', attempt: 2, earlier: ['a'] }]);
});

test('#199 three attempts: attempt 3, the earlier ones newest first (as the roadmap card counts item.runs [a, b, c])', () => {
  const { group } = load();
  const runs = [
    run('a', { status: 'failed', startedAt: min(0) }),
    run('b', { status: 'failed', startedAt: min(4), retryOf: 'a' }),
    run('c', { status: 'running', startedAt: min(9), retryOf: 'b' }),
  ];
  assert.deepEqual(shape(group(runs)), [{ id: 'c', attempt: 3, earlier: ['b', 'a'] }]);
});

test('#199 the latest attempt failed too: still one entry, its own state, attempt 2', () => {
  const { group } = load();
  const runs = [
    run('a', { status: 'failed', startedAt: min(0) }),
    run('b', { status: 'failed', startedAt: min(4), retryOf: 'a', error: 'push preflight failed' }),
  ];
  const groups = group(runs);
  assert.deepEqual(shape(groups), [{ id: 'b', attempt: 2, earlier: ['a'] }]);
  assert.equal(groups[0].run.status, 'failed');
});

test('#199 unrelated runs of the same issue stay apart: another workflow, another project, or both running', () => {
  const { group } = load();
  assert.deepEqual(shape(group([
    run('a', { status: 'failed', startedAt: min(0), workflow: 'security.yaml' }),
    run('b', { status: 'running', startedAt: min(4), workflow: 'feature.yaml' }),
  ])), [{ id: 'a', attempt: 1, earlier: [] }, { id: 'b', attempt: 1, earlier: [] }], 'another workflow');
  assert.deepEqual(shape(group([
    run('a', { status: 'failed', startedAt: min(0), project: 'AI Memory', projectId: 'ai-memory' }),
    run('b', { status: 'running', startedAt: min(4), project: 'Other', projectId: 'other' }),
  ])), [{ id: 'a', attempt: 1, earlier: [] }, { id: 'b', attempt: 1, earlier: [] }], 'another project');
  assert.deepEqual(shape(group([
    run('a', { status: 'running', startedAt: min(0) }),
    run('b', { status: 'running', startedAt: min(4) }),
  ])), [{ id: 'a', attempt: 1, earlier: [] }, { id: 'b', attempt: 1, earlier: [] }], 'two runs at once are not a retry');
});

test('#199 runs with no issues are never grouped by hand (they are told apart by their title only)', () => {
  const { group } = load();
  assert.deepEqual(shape(group([
    run('a', { status: 'failed', startedAt: min(0), issues: [] }),
    run('b', { status: 'running', startedAt: min(4), issues: [] }),
  ])), [{ id: 'a', attempt: 1, earlier: [] }, { id: 'b', attempt: 1, earlier: [] }]);
});

test('#199 a failed run with no newer attempt stays its own entry, attempt 1', () => {
  const { group } = load();
  assert.deepEqual(shape(group([run('a', { status: 'failed' })])), [{ id: 'a', attempt: 1, earlier: [] }]);
  assert.deepEqual(shape(group([])), []);
});

test('#199 a run waiting at a gate is never folded, even when a later run names it in retryOf', () => {
  const { group } = load();
  const runs = [
    run('a', { status: 'running', startedAt: min(0), waiting: true }),
    run('b', { status: 'running', startedAt: min(4), retryOf: 'a' }),
  ];
  const got = shape(group(runs));
  assert.deepEqual(got.map((x) => x.id), ['a', 'b'], 'both stay listed');
  assert.deepEqual(got.map((x) => x.earlier), [[], []], 'nothing folded under b');
});

test('#199 the Runs screen rows (runId instead of id) group by the same rule', () => {
  const { group } = load();
  const rows = [
    { runId: 'b', status: 'running', workflow: 'security.yaml', project: { id: 'ai-memory', name: 'AI Memory' }, issues: [{ number: 2405 }], startedAt: new Date(min(4)).toISOString(), retryOf: 'a' },
    { runId: 'a', status: 'failed', workflow: 'security.yaml', project: { id: 'ai-memory', name: 'AI Memory' }, issues: [{ number: 2405 }], startedAt: new Date(min(0)).toISOString() },
  ];
  assert.deepEqual(shape(group(rows)), [{ id: 'b', attempt: 2, earlier: ['a'] }]);
});

test('#199 the module loads in the renderer as window.RunAttempts', () => {
  const fs = require('fs');
  const path = require('path');
  const vm = require('vm');
  const file = path.join(__dirname, '..', 'run-attempts.js');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox);
  assert.equal(typeof (sandbox.window.RunAttempts && sandbox.window.RunAttempts.group), 'function');
});
