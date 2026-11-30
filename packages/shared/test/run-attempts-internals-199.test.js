// packages/shared/run-attempts.js (#199), the edges the acceptance tests (run-attempts-199.test.js)
// leave open: a cancelled run is the owner's choice (not replaced by hand), issues compare as a set,
// a retryOf naming a run the list does not hold, a retryOf naming a newer run, nothing dropped and
// the input left untouched.
const test = require('node:test');
const assert = require('node:assert/strict');
const { group } = require('../run-attempts.js');

const T0 = Date.parse('2026-11-30T16:42:49Z');
const min = (n) => T0 + n * 60000;
const run = (id, over = {}) => ({ id, status: 'failed', workflow: 'security.yaml', projectId: 'ai-memory', issues: [{ number: 2405 }], startedAt: min(0), ...over });
const shape = (groups) => Array.from(groups, (g) => ({ id: g.run.id, attempt: g.attempt, earlier: Array.from(g.earlier, (r) => r.id) }));

test('#199 a cancelled run is not replaced by a later run of the same item (the owner stopped it)', () => {
  assert.deepEqual(shape(group([
    run('a', { status: 'cancelled' }),
    run('b', { status: 'running', startedAt: min(3) }),
  ])), [{ id: 'a', attempt: 1, earlier: [] }, { id: 'b', attempt: 1, earlier: [] }]);
});

test('#199 the same issues in another order (or as numbers) are the same item', () => {
  assert.deepEqual(shape(group([
    run('a', { issues: [{ number: 12 }, { number: 3 }] }),
    run('b', { status: 'running', startedAt: min(3), issues: [3, 12] }),
  ])), [{ id: 'b', attempt: 2, earlier: ['a'] }]);
});

test('#199 a subset of the issues is another item', () => {
  assert.deepEqual(shape(group([
    run('a', { issues: [{ number: 12 }, { number: 3 }] }),
    run('b', { status: 'running', startedAt: min(3), issues: [3] }),
  ])), [{ id: 'a', attempt: 1, earlier: [] }, { id: 'b', attempt: 1, earlier: [] }]);
});

test('#199 a successful earlier run is not replaced by hand (only a failure or an interruption is retried)', () => {
  assert.deepEqual(shape(group([
    run('a', { status: 'success' }),
    run('b', { status: 'running', startedAt: min(3) }),
  ])).map((g) => g.id), ['a', 'b']);
});

test('#199 a retryOf naming a run the list does not hold leaves the run on its own, attempt 1', () => {
  assert.deepEqual(shape(group([run('b', { status: 'running', retryOf: 'gone' })])), [{ id: 'b', attempt: 1, earlier: [] }]);
});

test('#199 a retryOf naming a newer run is not followed', () => {
  const got = shape(group([
    run('a', { status: 'running', startedAt: min(0), retryOf: 'b', issues: [1] }),
    run('b', { status: 'failed', startedAt: min(5), issues: [2] }),
  ]));
  assert.deepEqual(got.map((g) => g.id), ['a', 'b']);
  assert.deepEqual(got.map((g) => g.earlier), [[], []]);
});

test('#199 a failed run is replaced once: two later runs of the same item do not both fold it', () => {
  const got = shape(group([
    run('a', { status: 'failed', startedAt: min(0) }),
    run('b', { status: 'running', startedAt: min(3), retryOf: 'a' }),
    run('c', { status: 'running', startedAt: min(6) }),
  ]));
  const folded = got.flatMap((g) => g.earlier);
  assert.deepEqual(folded, ['a'], 'a is folded under exactly one entry');
  assert.deepEqual(got.find((g) => g.earlier.length).id, 'b');
});

test('#199 nothing is dropped and the input is left untouched', () => {
  const runs = [
    run('a', { startedAt: min(0) }),
    run('b', { startedAt: min(2), retryOf: 'a' }),
    run('c', { status: 'running', startedAt: min(4), retryOf: 'b' }),
    run('x', { status: 'failed', startedAt: min(1), workflow: 'feature.yaml' }),
    run('y', { status: 'running', startedAt: min(5), waiting: true, issues: [7] }),
  ];
  const before = JSON.stringify(runs);
  const got = shape(group(runs));
  const all = got.flatMap((g) => [g.id, ...g.earlier]).sort();
  assert.deepEqual(all, ['a', 'b', 'c', 'x', 'y']);
  assert.deepEqual(got.map((g) => g.id), ['c', 'x', 'y'], 'the latest attempts, in the order they came in');
  assert.equal(JSON.stringify(runs), before);
});

test('#199 an empty or missing list gives no entries', () => {
  assert.deepEqual(shape(group([])), []);
  assert.deepEqual(shape(group(undefined)), []);
});
