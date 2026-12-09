// #439 whole simulated runs (feature and fix, remote) started with the inputs the roadmap gives (service/seed-runs.js
// overlayParams, the project's layer): Merge automático on, the PR monitor merges the green PR itself (a pr.monitor
// event and the step's output with auto_merge.state merged, only set once the merge command exited 0); off, the
// simulated team merges it and the run never says auto_merge. The simulated monitor reads pending, ready, merged.
require('../../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow } = require('../../../engine/workflow');
const { overlayParams } = require('../../../service/seed-runs');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.02';
const { root, runSoftwareDevelopment } = require('../../engine-helpers');

function roadmapInputs(file, autoMerge) {
  const project = { id: 'demo', name: 'demo', folder: root, autoMerge };
  const own = { task: 'Engine test', mode: 'remote' };
  return overlayParams({ project, wf: loadWorkflow(path.join(root, 'workflows', file)) }, { file, inputs: { ...own }, typed: own, detected: {}, notices: [] });
}
const monitorStates = (events) => events.filter((e) => e.type === 'pr.monitor' && e.auto_merge).map((e) => e.auto_merge.state);
const monitorOutput = (events) => events.findLast((e) => e.type === 'step.finished' && e.step_id === 'pr_monitor')?.output;

for (const file of ['feature.yaml', 'fix.yaml']) {
  test(`#439 ${file} (remote): Merge automático on, the run merges its green PR itself and ends`, { timeout: 180000 }, async () => {
    const { events, finished } = await runSoftwareDevelopment({ file, inputs: roadmapInputs(file, { enabled: true, method: 'squash' }) });
    assert.equal(finished.status, 'success', finished.error || '');
    assert.deepEqual(events.find((e) => e.type === 'workflow.started')?.run_settings, { auto_merge: { enabled: true, method: 'squash' } });
    assert.ok(monitorStates(events).includes('merged'), monitorStates(events).join(' '));
    assert.equal(monitorOutput(events)?.auto_merge?.state, 'merged');
  });

  test(`#439 ${file} (remote): Merge automático off, the run never merges its PR itself`, { timeout: 180000 }, async () => {
    const { events, finished } = await runSoftwareDevelopment({ file, inputs: roadmapInputs(file, { enabled: false }) });
    assert.equal(finished.status, 'success', finished.error || '');
    assert.deepEqual(monitorStates(events), []);
    assert.equal(monitorOutput(events)?.auto_merge, undefined);
  });
}
