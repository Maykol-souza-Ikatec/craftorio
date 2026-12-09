// #272 internals: run-settings.js gives every run a suiteWorkers hook that counts the active runs each
// time it is asked (not once at the run's start), and WorkflowRun keeps it for its suite steps.
const test = require('node:test');
const assert = require('node:assert/strict');

const { runOptionsFromSettings } = require('../../engine/run-settings');
const { machineWorkers, readMachine, suiteWorkers } = require('../../domains/machine/machine-profile');

test('runOptionsFromSettings: suiteWorkers asks for the active runs at each call (#272)', () => {
  let active = 1;
  let asked = 0;
  const opts = runOptionsFromSettings({ settings: {}, ws: {}, mock: true, activeRuns: () => { asked += 1; return active; } });
  assert.equal(typeof opts.suiteWorkers, 'function');
  const alone = opts.suiteWorkers();
  active = 2;
  const two = opts.suiteWorkers();
  assert.equal(asked, 2);
  assert.deepEqual(alone, suiteWorkers({}, readMachine(), { activeRuns: 1 }));
  assert.deepEqual(two, suiteWorkers({}, readMachine(), { activeRuns: 2 }));
});

test('runOptionsFromSettings: without activeRuns (the CLI) the run counts as alone (#272)', () => {
  const opts = runOptionsFromSettings({ settings: {}, ws: {}, mock: true });
  const m = readMachine();
  const r = opts.suiteWorkers();
  if (m.threads && m.totalBytes) {
    assert.equal(r.testWorkers, machineWorkers(m.threads));
    assert.match(r.reason, /alone in the engine/);
  } else {
    assert.equal(r.testWorkers >= 1, true);
  }
});

test('a manual test workers setting reaches the hook too (#272)', () => {
  const settings = { machineProfile: { mode: 'manual', concurrentRuns: 2, testWorkers: 3 } };
  const opts = runOptionsFromSettings({ settings, ws: {}, mock: true, activeRuns: () => 1 });
  assert.equal(opts.suiteWorkers().testWorkers, 3);
});
