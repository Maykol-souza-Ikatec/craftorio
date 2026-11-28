// #133: a live roadmap's refill copies only the group inputs the item's workflow would accept.
// Acceptance tests written before the code, on the real bundled workflows/feature.yaml (`no_tests`:
// enum [continue, ask]).
// Contract the developer provides (chosen here):
// - refillStages(answer, { allowed, ..., workflows }) takes `workflows`: the workflows as the Product
//   Owner gets them ([{ file, name, inputs }]); an item's input outside its enum, or undeclared by its
//   workflow, is not copied to the refilled item's `inputs` (same rule as the PO's normalizeAnswer, #133).
//   Without `workflows` (or for a workflow not in the list) the inputs are copied as before.
// - the service's refill (packages/engine/service/areas/live-roadmap.js, and chain.js) passes them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const live = require('../../domains/roadmap/live-roadmap');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FEATURE = (() => {
  const doc = yaml.load(fs.readFileSync(path.join(ROOT, 'workflows', 'feature.yaml'), 'utf8'));
  return { file: 'feature.yaml', name: doc.metadata.name, inputs: doc.inputs };
})();
const allowed = new Set([1, 2]);
const refilled = (inputs) => live.refillStages({ groups: [{ issues: [1], workflow: 'feature.yaml', stage: 1, inputs }] }, { allowed, workflows: [FEATURE] })[0].items[0];

test('#133 refillStages: an input outside its enum (no_tests: true) is not copied to the refilled item', () => {
  assert.equal('no_tests' in (refilled({ no_tests: true }).inputs || {}), false);
});

test('#133 refillStages: an input the workflow does not declare is not copied to the refilled item', () => {
  assert.equal('not_an_input' in (refilled({ not_an_input: 'x' }).inputs || {}), false);
});

test('#133 refillStages: a valid enum value (no_tests: ask) is kept', () => {
  assert.equal(refilled({ no_tests: 'ask' }).inputs?.no_tests, 'ask');
});

test('#133 refillStages: an old mode: validated on feature.yaml reaches the item as validation: validated', () => {
  const { inputs } = refilled({ mode: 'validated' });
  assert.deepEqual([inputs?.validation, inputs?.mode], ['validated', undefined]);
});
