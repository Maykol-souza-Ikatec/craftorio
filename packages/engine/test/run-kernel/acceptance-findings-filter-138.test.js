// #138: the `acceptance_findings` template filter (packages/engine/engine/run/templates.js): the review
// findings whose file is one of the acceptance step's tests_added or e2e_files.
const test = require('node:test');
const assert = require('node:assert/strict');
const { evalExpr, render } = require('../../engine/workflow');

const ACC = { tests_added: ['test/app.acceptance.test.js'], e2e_files: ['features/arch.feature'] };

test('#138 acceptance_findings keeps only the findings on an acceptance file', () => {
  const findings = [
    { file: 'src/app.js', description: 'prod' },
    { file: './features/arch.feature:12', description: 'e2e' },
    { file: 'test\\app.acceptance.test.js', description: 'unit' },
    { description: 'no file' },
  ];
  const out = JSON.parse(render('{{ findings | acceptance_findings(acc) | to_json }}', { findings, acc: ACC }));
  assert.deepEqual(out.map((f) => f.description), ['e2e', 'unit']);
});

const kept = (findings, acc) => JSON.parse(render('{{ findings | acceptance_findings(acc) | to_json }}', { findings, acc })).map((f) => f.description);

test('#138 acceptance_findings drops a :line:column suffix from the finding\'s file', () => {
  assert.deepEqual(kept([{ file: 'features/arch.feature:12:3', description: 'e2e' }, { file: 'features/arch.feature:12:3:9', description: 'odd' }], ACC), ['e2e']);
});

test('#138 acceptance_findings works with an acceptance step that wrote only E2E files', () => {
  const acc = { e2e_files: ['features/arch.feature'] };
  assert.deepEqual(kept([{ file: 'features/arch.feature', description: 'e2e' }, { file: 'src/app.js', description: 'prod' }], acc), ['e2e']);
});

test('#138 acceptance_findings is empty when tests_added and e2e_files are null', () => {
  assert.deepEqual(kept([{ file: 'features/arch.feature', description: 'e2e' }, { file: '', description: 'blank' }], { tests_added: null, e2e_files: null }), []);
});

test('#138 acceptance_findings is empty without the acceptance step or findings', () => {
  assert.equal(!!evalExpr('findings | acceptance_findings(acc) | length', { findings: [{ file: 'features/arch.feature' }] }), false);
  assert.equal(!!evalExpr('none | acceptance_findings(acc) | length', { acc: ACC }), false);
  assert.equal(!!evalExpr('findings | acceptance_findings(acc) | length', { findings: [{ file: 'features/arch.feature' }], acc: ACC }), true);
});
