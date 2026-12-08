// #370: in Local mode push_main (`type: push_base`) is the last step after the local merge. When origin/<base>
// moved during the run, the push is rejected (pushed: false, rejected: true) and the run must not end as a plain
// success with its commits only on the workspace's local base: the owner's decision is that resolve_merge brings
// the change onto the new origin/<base> and the push is tried again. A push that fails for another reason
// (auth, network, protected branch) never ends the run as a plain success either.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const { loadWorkflow } = require('../../engine/run/load');
const { evalExpr } = require('../../engine/run/templates');
const root = path.resolve(__dirname, '..', '..', '..', '..');

// the first transition of push_main whose `when` holds for this output
function routeOf(wf, output) {
  const step = wf.steps.find((s) => s.id === 'push_main');
  assert.ok(step, 'has push_main');
  const scope = { output, steps: {}, inputs: {} };
  return (step.transitions || []).find((t) => evalExpr(t.when, scope));
}

const MOVED = { kind: 'push_base', pushed: false, rejected: true, summary: 'origin/main moved: the push was rejected.', reason: 'origin/main moved: the push was rejected.' };
const AUTH = { kind: 'push_base', pushed: false, rejected: false, summary: 'Could not push main: fatal: Authentication failed. The run is merged locally; push it from the Backlog.' };

for (const name of ['feature', 'fix']) {
  test(`#370 workflows/${name}.yaml: a push rejected because origin moved goes back to resolve_merge, not to end`, () => {
    const t = routeOf(loadWorkflow(path.join(root, 'workflows', `${name}.yaml`)), MOVED);
    assert.ok(t, 'a transition matches');
    assert.equal(t.goto, 'resolve_merge', `origin moved → ${t.goto}${t.status ? ` (${t.status})` : ''}`);
  });

  test(`#370 workflows/${name}.yaml: a push that failed for another reason never ends the run as a plain success`, () => {
    const t = routeOf(loadWorkflow(path.join(root, 'workflows', `${name}.yaml`)), AUTH);
    assert.ok(t, 'a transition matches');
    const plainSuccess = t.goto === 'end' && (!t.status || t.status === 'success');
    assert.equal(plainSuccess, false, `auth failure → ${t.goto}${t.status ? ` (${t.status})` : ''}`);
  });
}
