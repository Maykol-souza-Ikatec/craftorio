// #162: the Product Owner's own estimates (group.estimated) carried through the Economy steps of
// domains/po/product-owner.js: testBatchStages sizes its test-backfill item by the estimates of the stage's
// groups, packGroups sums the estimates of the two groups it packs. Unlabeled issues: an estimate counts,
// none counts 3 (guessed).
const test = require('node:test');
const assert = require('node:assert/strict');
const productOwner = require('../../domains/po/product-owner');

const unlabeled = (n) => ({ number: n, state: 'open', title: `Issue ${n}`, labels: [], body: 'Small change.' });
const WORKFLOWS = [{ file: 'feature.yaml' }, { file: 'test-backfill.yaml' }];

test('#162 testBatchStages: three unlabeled issues estimated 1 each give a test-backfill item of complexity 3, not guessed', () => {
  const issues = [1, 2, 3].map(unlabeled);
  const groups = [{ name: 'Small', issues: [1, 2, 3], workflow: 'feature.yaml', stage: 1, files: [], inputs: { unit_tests: 'run_existing' }, complexity: 3, estimated: [{ issue: 1, complexity: 1 }, { issue: 2, complexity: 1 }, { issue: 3, complexity: 1 }] }];
  const backfill = productOwner.testBatchStages(groups, { issues, history: [], workflows: WORKFLOWS }).find((g) => g.workflow === 'test-backfill.yaml');
  assert.deepEqual(
    [backfill?.complexity, backfill?.guessed, (backfill?.estimated || []).map((e) => `${e.issue}:${e.complexity}`)],
    [3, false, ['1:1', '2:1', '3:1']],
  );
});

test('#162 testBatchStages: an untested issue with no estimate still counts 3 and is guessed', () => {
  const issues = [1, 2].map(unlabeled);
  const groups = [{ name: 'Small', issues: [1, 2], workflow: 'feature.yaml', stage: 1, files: [], inputs: { unit_tests: 'off' }, complexity: 4, estimated: [{ issue: 1, complexity: 1 }] }];
  const backfill = productOwner.testBatchStages(groups, { issues, history: [], workflows: WORKFLOWS }).find((g) => g.workflow === 'test-backfill.yaml');
  assert.deepEqual([backfill?.complexity, backfill?.guessed], [4, true]);
});

test('#162 packGroups (Economy): the packed group sums both groups\' estimates and lists them', () => {
  const issues = [1, 2].map(unlabeled);
  const groups = [
    { name: 'Footer', issues: [1], workflow: 'feature.yaml', stage: 1, files: ['src/footer.js'], inputs: {}, reason: 'r1', complexity: 1, estimated: [{ issue: 1, complexity: 1 }], warnings: [] },
    { name: 'Footer link', issues: [2], workflow: 'feature.yaml', stage: 1, files: ['src/footer.js'], inputs: {}, reason: 'r2', complexity: 2, estimated: [{ issue: 2, complexity: 2 }], warnings: [] },
  ];
  const out = productOwner.packGroups(groups, 8, { issues, history: [], workflows: WORKFLOWS });
  assert.deepEqual(
    [out.length, out[0]?.complexity, out[0]?.guessed, (out[0]?.estimated || []).map((e) => `${e.issue}:${e.complexity}`), out[0]?.packed],
    [1, 3, false, ['1:1', '2:2'], true],
  );
});
