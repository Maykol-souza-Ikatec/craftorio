// #285: the ci Settings kind has a workflow of its own now (workflows/ci.yaml): packages/shared/default-workflow.js
// kindWorkflowName(project, manifest, 'ci') was null ("no workflow of its own", #267) and is 'ci'.
// Contract assumed: ci is a kind named by its workflow, as release is (kindWorkflowName returns the name, kindOfFile
// finds the kind of ci.yaml); SETTINGS_KINDS keeps its order.
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../default-workflow');

test('#285 the ci Settings kind runs workflows/ci.yaml', () => {
  const { kindWorkflowName } = load();
  assert.equal(kindWorkflowName({ id: 'p1' }, null, 'ci'), 'ci');
});

test('#285 ci.yaml is the workflow of the ci kind', () => {
  const { kindOfFile, SETTINGS_KINDS } = load();
  assert.equal(kindOfFile({ id: 'p1' }, null, 'ci.yaml'), 'ci');
  assert.deepEqual([...SETTINGS_KINDS], ['feature', 'fix', 'release', 'ci']);
});
