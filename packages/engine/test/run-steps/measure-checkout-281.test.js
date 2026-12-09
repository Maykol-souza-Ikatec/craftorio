// #281 review (iteration 2): the measure step's `checkout` is a template (the perf baseline runs on the run's
// checkout when the test writer gave the command), and a bad target blocks before any checkout is prepared.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { methods } = require('../../engine/run/measure-step');

const fakeRun = (inputs) => {
  const calls = [];
  return {
    calls,
    ctx: { inputs, worktree_dir: null },
    machine: null,
    emitEvent() {},
    async suiteBase() { calls.push('suiteBase'); return null; },
  };
};

test('#281 measure: an invalid target blocks before the base checkout is prepared', async () => {
  const run = fakeRun({ target: 'fast' });
  const out = await methods.runMeasureStep.call(run, { id: 'baseline', command: 'node bench.js', checkout: 'base', target: '{{ inputs.target }}' }, { visits: 1 });
  assert.equal(out.status, 'blocked');
  assert.match(out.reason, /not a gain in percent/);
  assert.deepEqual(run.calls, []);
});

test('#281 measure: checkout is rendered; "run" never prepares the base, "base" does', async () => {
  const step = { id: 'baseline', command: 'node bench.js', checkout: "{{ 'base' if inputs.measure_command else 'run' }}" };
  const onRun = fakeRun({ measure_command: '' });
  const ran = await methods.runMeasureStep.call(onRun, step, { visits: 1 });
  assert.deepEqual(onRun.calls, []);
  assert.match(ran.reason, /no checkout/);
  const onBase = fakeRun({ measure_command: 'node bench.js' });
  const based = await methods.runMeasureStep.call(onBase, step, { visits: 1 });
  assert.deepEqual(onBase.calls, ['suiteBase']);
  assert.match(based.reason, /base checkout/);
});

test('#281 measure: a checkout that renders to anything else is blocked', async () => {
  const out = await methods.runMeasureStep.call(fakeRun({}), { id: 'm', command: 'x', checkout: 'elsewhere' }, { visits: 1 });
  assert.match(out.reason, /neither base nor run/);
});
