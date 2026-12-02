// #232 (the developer's own test): the AI Development heroes' check_environment gate after a suite red from
// the environment (a native module whose install script was blocked): its brief and message show the
// suite's cause, and Try again reruns the suite (bounded as the rule_check retry), not rule_check.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow } = require('../engine/workflow');
const { render, evalExpr } = require('../engine/run/templates');

const ROOT = path.join(__dirname, '..', '..', '..');
const CAUSE = 'node-pty: the install script was blocked, so the native module was never built.';
const scope = (extra = {}) => ({
  inputs: {}, vars: {}, previous_step: 'suite',
  steps: { suite: { output: { kind: 'suite', status: 'fail', failure_kind: 'environment', cause: CAUSE } } },
  ...extra,
});
const take = (step, s) => (step.transitions || []).find((tr) => { try { return !tr.when || !!evalExpr(String(tr.when), s); } catch { return false; } });

for (const file of ['ai-development-local-hero.yaml', 'ai-development-remote-hero.yaml']) {
  const gateOf = () => loadWorkflow(path.join(ROOT, '.craftorio', 'workflows', file)).steps.find((s) => s.id === 'check_environment');

  test(`#232 ${file}: after the suite, check_environment shows the suite's cause`, () => {
    const gate = gateOf();
    const summary = render(String(gate.summary), scope());
    const message = render(String(gate.message), scope());
    assert.equal(summary.includes(CAUSE), true, summary);
    assert.match(summary, /test suite/);
    assert.equal(message.includes(CAUSE), true, message);
    assert.match(message, /the suite runs again/);
  });

  test(`#232 ${file}: after the suite, Try again reruns the suite (3 times at most), Stop still ends the run`, () => {
    const gate = gateOf();
    const retry = take(gate, scope({ choice: 'retry' }));
    assert.equal(retry.goto, 'suite');
    assert.equal(retry.max_visits, 3);
    assert.equal(retry.on_exhausted, 'end');
    assert.equal(take(gate, scope({ choice: 'stop' })).goto, 'end');
  });
}

// #232 (test writer): every workflow whose suite step routes an environment red to check_environment
// takes that route first (even under the owner's "continue" policy for a red outside the change), and
// the bundled ones (their gate from fragments/check-pipeline.yaml) show the suite's cause and rerun the suite.
const WORKFLOWS = [
  ['.craftorio/workflows', 'ai-development-local-hero.yaml'],
  ['.craftorio/workflows', 'ai-development-remote-hero.yaml'],
  ['workflows', 'feature.yaml'],
  ['workflows', 'fix.yaml'],
  ['workflows', 'refactor.yaml'],
];
const suiteRed = (output) => ({
  inputs: { suite_red_outside_change: 'continue', unit_tests: 'write_and_run', e2e_tests: 'write_and_run', no_tests: 'ask' },
  vars: {}, steps: { acceptance_tests: { output: { e2e_scope: 'scenarios' } } },
  output: { kind: 'suite', status: 'fail', failures: [{ test: 't', file: 'test/a.test.js' }], ...output },
});

for (const [folder, file] of WORKFLOWS) {
  const wf = () => loadWorkflow(path.join(ROOT, folder, file));

  test(`#232 ${file}: the suite's environment red goes to check_environment, before any other red route`, () => {
    const suite = wf().steps.find((s) => s.id === 'suite');
    for (const in_change of [1, 0]) {
      const tr = take(suite, suiteRed({ failure_kind: 'environment', cause: CAUSE, in_change, outside_change: 1 - in_change }));
      assert.equal(tr?.goto, 'check_environment', `in_change ${in_change}: ${JSON.stringify(tr)}`);
    }
  });

  test(`#232 ${file}: a suite red that is not the environment's never goes to check_environment`, () => {
    const suite = wf().steps.find((s) => s.id === 'suite');
    const tr = take(suite, suiteRed({ in_change: 1, outside_change: 0 }));
    assert.notEqual(tr?.goto, 'check_environment', JSON.stringify(tr));
  });
}

for (const file of ['feature.yaml', 'fix.yaml', 'refactor.yaml']) {
  const gateOf = () => loadWorkflow(path.join(ROOT, 'workflows', file)).steps.find((s) => s.id === 'check_environment');

  test(`#232 ${file}: after the suite, check_environment shows the suite's cause and Try again reruns the suite`, () => {
    const gate = gateOf();
    assert.equal(render(String(gate.summary), scope()).includes(CAUSE), true);
    assert.equal(render(String(gate.message), scope()).includes(CAUSE), true);
    const retry = take(gate, scope({ choice: 'retry' }));
    assert.equal(retry.goto, 'suite');
    assert.equal(retry.max_visits, 3);
  });

  test(`#232 ${file}: after rule_check, check_environment still reruns rule_check`, () => {
    const gate = gateOf();
    const retry = take(gate, { inputs: {}, vars: {}, previous_step: 'rule_check', choice: 'retry', steps: { rule_check: { output: { status: 'fail', failure_kind: 'environment', cause: 'x' } } } });
    assert.equal(retry.goto, 'rule_check');
  });
}
