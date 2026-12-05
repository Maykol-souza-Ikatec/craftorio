// #272 the service's count behind the suite workers' share (packages/engine/service/areas/runs.js
// startWorkflowRun → runOptionsFromSettings({ activeRuns })): the runs holding a slot when a suite step
// starts, by the same rule as the concurrent run limit (slotHolders): a run waiting in its PR monitor
// (#809), a simulation and a parent lending its slot to its child (#175) do not count; the asking run
// counts at least once.
// Seam: the `suiteWorkers` hook the service hands to each WorkflowRun (read as the CLI probe of #862
// reads the options: a subclass recording them, installed before the service loads). Two simulated runs
// wait at their gate; the second one is turned into each case by its live fields, as
// pr-monitor-service-809.test.js does with its fake entries.
// Machine-independent: manual concurrent runs (6) with no manual workers, so the share follows the
// active runs on any machine whose threads can be read; only the hook's reason is compared.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const workflow = require('../../engine/workflow');

const hooks = new Map();
const Original = workflow.WorkflowRun;
workflow.WorkflowRun = class RecordedRun extends Original {
  constructor(options = {}) {
    super(options);
    hooks.set(this.runId, { run: this, suiteWorkers: options.suiteWorkers });
  }
};

const { GATE_WORKFLOW, makeService, gitRepo, openGateFixture } = require('./helpers');
const { readMachine } = require('../../domains/machine/machine-profile');

const readable = () => { const m = readMachine(); return !!(m.threads && m.totalBytes); };

async function twoRunsAtTheirGates(t) {
  const { service, api } = makeService(t);
  api['settings:set']({
    concurrentRuns: { enabled: true, max: 6, perProject: null, countSimulations: true },
    machineProfile: { mode: 'manual', concurrentRuns: 6 },
  });
  fs.writeFileSync(path.join(service.workspace().workflows, 'gate-fixture.yaml'), GATE_WORKFLOW);
  const repo = gitRepo(t);
  const a = await openGateFixture(t, service, api, repo);
  const b = await openGateFixture(t, service, api, repo);
  const asking = hooks.get(a.run_id);
  const other = hooks.get(b.run_id);
  assert.equal(typeof asking?.suiteWorkers, 'function', 'the service gives the run a suiteWorkers hook');
  // both act as real runs at work (a simulation holds no slot for the share)
  asking.run.mock = false;
  other.run.mock = false;
  return { asking, other };
}

const reasonOf = (hook) => String(hook.suiteWorkers()?.reason);

test('#272 a real run alongside another real run at work shares the workers by 2', { skip: !readable() && 'machine unreadable' }, async (t) => {
  const { asking } = await twoRunsAtTheirGates(t);
  assert.match(reasonOf(asking), /\b2\b/);
  assert.doesNotMatch(reasonOf(asking), /alone/);
});

test('#272 a run waiting in its PR monitor does not count: the asking run is alone', { skip: !readable() && 'machine unreadable' }, async (t) => {
  const { asking, other } = await twoRunsAtTheirGates(t);
  other.run.prMonitor = 'pr_monitor';
  assert.match(reasonOf(asking), /alone in the engine/);
});

test('#272 a simulation does not count: the asking run is alone', { skip: !readable() && 'machine unreadable' }, async (t) => {
  const { asking, other } = await twoRunsAtTheirGates(t);
  other.run.mock = true;
  assert.match(reasonOf(asking), /alone in the engine/);
});

test('#272 a parent waiting for its child lends its slot: the child asking is alone', { skip: !readable() && 'machine unreadable' }, async (t) => {
  const { asking, other } = await twoRunsAtTheirGates(t);
  asking.run.parentRunId = other.run.runId;
  assert.match(reasonOf(asking), /alone in the engine/);
});

test('#272 the asking run counts at least once, even when it is the simulation', { skip: !readable() && 'machine unreadable' }, async (t) => {
  const { asking, other } = await twoRunsAtTheirGates(t);
  asking.run.mock = true;
  other.run.mock = true;
  const r = asking.suiteWorkers();
  assert.match(String(r.reason), /alone in the engine/);
  assert.equal(Number.isInteger(r.testWorkers) && r.testWorkers >= 1, true, `testWorkers ${r.testWorkers}`);
});
