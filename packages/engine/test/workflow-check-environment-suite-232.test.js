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
