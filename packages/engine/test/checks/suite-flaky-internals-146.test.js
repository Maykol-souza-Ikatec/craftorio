// #146 internals of packages/engine/engine/suite-flaky.js: made-up failures are never rerun, a rerun
// that exits 0 with no test run stays a failure, and an E2E round without --grep reruns a scenario
// of a .feature file by its tag.
const test = require('node:test');
const assert = require('node:assert/strict');
const { aloneCommand, rerunFailedAlone } = require('../../engine/suite-flaky');
const { isSyntheticFailure } = require('../../engine/suite-text');

const passing = (extra = {}) => async () => ({ status: 'pass', ms: 10, log: 'logs/x.log', ...extra });

test('#146 a dead runner group or the mock flow is never rerun alone: it stays a failure', async () => {
  const out = { failures: [
    { test: '(the test runner)', file: 'test/a.test.js', kind: 'file' },
    { test: '(full flow in mock mode)', file: 'scripts/run.js', kind: 'file' },
  ], flaky: [] };
  const ran = [];
  await rerunFailedAlone(out, { commandFor: () => 'cmd', runAlone: async (file) => { ran.push(file); return { status: 'pass', ms: 1 }; } });
  assert.deepEqual(ran, []);
  assert.equal(out.failures.length, 2);
  assert.deepEqual(out.flaky, []);
});

test('#146 a file the runner also reported with a made-up failure is not rerun', async () => {
  const out = { failures: [
    { test: 'real test', file: 'test/a.test.js' },
    { test: '(the test runner)', file: 'test/a.test.js', kind: 'file' },
  ], flaky: [] };
  const ran = [];
  await rerunFailedAlone(out, { commandFor: () => 'cmd', runAlone: async (file) => { ran.push(file); return { status: 'pass', ms: 1 }; } });
  assert.deepEqual(ran, []);
  assert.equal(out.failures.length, 2);
});

test('#146 a rerun that exits 0 with no test run stays a failure, not flaky', async () => {
  const out = { failures: [{ test: 'x', file: 'test/x.test.js' }], flaky: [] };
  await rerunFailedAlone(out, { commandFor: () => 'cmd', runAlone: passing({ tests_ran: false }) });
  assert.equal(out.failures.length, 1);
  assert.deepEqual(out.flaky, []);
});

test('#146 a rerun that passes with tests run is flaky', async () => {
  const out = { failures: [{ test: 'x', file: 'test/x.test.js' }], flaky: [] };
  await rerunFailedAlone(out, { commandFor: () => 'cmd', runAlone: passing({ tests_ran: true }) });
  assert.equal(out.failures.length, 0);
  assert.equal(out.flaky.length, 1);
});

test('#146 an E2E round without --grep adds the scenario\'s anchored tag to the filtered command', () => {
  const failures = [{ test: 'Backlog › Kanban @issue-405' }];
  assert.equal(aloneCommand('npm run test:e2e', failures, () => 'npm run test:e2e -- features/backlog.feature', 'features/backlog.feature'),
    'npm run test:e2e -- features/backlog.feature --grep "@issue-405(?![0-9])"');
  // without a tag: the whole .feature file; not a .feature: no --grep
  assert.equal(aloneCommand('npm run test:e2e', [{ test: 'Kanban' }], () => 'f', 'features/backlog.feature'), 'f');
  assert.equal(aloneCommand('npm test', failures, () => 'npm test -- test/a.test.js', 'test/a.test.js'), 'npm test -- test/a.test.js');
  assert.equal(aloneCommand('npm run test:e2e', failures, () => null, 'features/backlog.feature'), null);
});

test('#146 isSyntheticFailure names only the made-up failures', () => {
  for (const name of ['(unrecognized failure)', '(the whole suite)', '(the test runner)', '(full flow in mock mode)']) assert.ok(isSyntheticFailure({ test: name }), name);
  assert.ok(!isSyntheticFailure({ test: 'a real test (the test runner)' }));
  assert.ok(!isSyntheticFailure(null));
});
