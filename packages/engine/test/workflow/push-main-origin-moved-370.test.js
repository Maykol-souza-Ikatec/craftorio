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

// what runPushBaseStep answers (test/run/push-base-step-861.test.js): origin moved and the local main is back on it;
// a push that failed for another reason
const MOVED = { kind: 'push_base', pushed: false, rejected: true, cause: 'moved', moved: true, onto: 'b'.repeat(40), summary: 'origin/main moved during the run: the push was rejected.' };
const AUTH = { kind: 'push_base', pushed: false, rejected: false, cause: 'error', failed: true, summary: 'Could not push main: fatal: Authentication failed. The run is merged locally; push it from the Backlog.' };
const PUSHED = { kind: 'push_base', pushed: true, summary: 'Pushed 1 commit of main.' };
const NO_REMOTE = { kind: 'push_base', pushed: false, summary: 'Merged locally, this project has no remote.' };

// every bundled workflow with a push_main: origin moving retries (resolve_merge, or the engine's merge where no
// developer resolves merges: style), bounded; another failure never ends as a plain success
test('#370 every bundled workflow with push_main: a moved origin retries (bounded), a failed push is never a success', () => {
  const fs = require('fs');
  const names = fs.readdirSync(path.join(root, 'workflows')).filter((f) => f.endsWith('.yaml'));
  let seen = 0;
  for (const file of names) {
    const wf = loadWorkflow(path.join(root, 'workflows', file));
    if (!wf.steps.some((s) => s.id === 'push_main')) continue;
    seen++;
    const moved = routeOf(wf, MOVED);
    assert.ok(['resolve_merge', 'push_main'].includes(moved.goto), `${file}: origin moved → ${moved.goto}`);
    assert.equal(moved.max_visits, 2, `${file}: bounded`);
    assert.equal(moved.on_exhausted, 'merge_blocked', `${file}: then the owner`);
    if (moved.goto === 'push_main') assert.equal(moved.merge, 'local', `${file}: merged again before the push`);
    const failed = routeOf(wf, AUTH);
    assert.deepEqual([failed.goto, failed.status], ['end', 'failed'], `${file}: a failed push`);
  }
  assert.ok(seen >= 8, `found ${seen} workflows with push_main`);
});

for (const name of ['feature', 'fix']) {
  test(`#370 workflows/${name}.yaml: a push rejected because origin moved goes back to resolve_merge, not to end`, () => {
    const t = routeOf(loadWorkflow(path.join(root, 'workflows', `${name}.yaml`)), MOVED);
    assert.ok(t, 'a transition matches');
    assert.equal(t.goto, 'resolve_merge', `origin moved → ${t.goto}${t.status ? ` (${t.status})` : ''}`);
    // bounded: 2 rounds, then the owner; the commit the local main went back on reaches resolve_merge's prompt
    assert.equal(t.max_visits, 2);
    assert.equal(t.on_exhausted, 'merge_blocked');
    assert.match(String(t.set?.push_rejected), /output\.onto/);
  });

  test(`#370 workflows/${name}.yaml: a pushed run, or one with no remote, still ends as a success`, () => {
    const wf = loadWorkflow(path.join(root, 'workflows', `${name}.yaml`));
    for (const output of [PUSHED, NO_REMOTE]) {
      const t = routeOf(wf, output);
      assert.equal(t.goto, 'end');
      assert.equal(t.status === undefined || t.status === 'success', true, output.summary);
    }
  });

  test(`#370 workflows/${name}.yaml: resolve_merge's prompt tells a rejected push apart from a failed merge`, () => {
    const { render } = require('../../engine/run/templates');
    const step = loadWorkflow(path.join(root, 'workflows', `${name}.yaml`)).steps.find((s) => s.id === 'resolve_merge');
    const scope = { inputs: { base_branch: 'main' }, steps: { develop: { output: { branch: 'fix/x' } } }, run_branch: 'fix/x', action_error: null };
    const pushed = render(step.prompt, { ...scope, vars: { push_rejected: 'b'.repeat(40) } });
    assert.match(pushed, /origin\/main moved during the run/);
    assert.match(pushed, /git rebase main/);
    assert.ok(pushed.includes('b'.repeat(40)), 'names the commit the local main is back on');
    assert.doesNotMatch(pushed, /unknown error/);
    const merged = render(step.prompt, { ...scope, vars: {}, action_error: { message: 'local merge: fix/x conflicts with the local main in a.js.' } });
    assert.match(merged, /conflicts with the local main in a\.js/);
    assert.doesNotMatch(merged, /moved during the run/);
  });

  // a transition's `set:` only runs when its merge succeeds: push_rejected outlives a later failed merge
  test(`#370 workflows/${name}.yaml: a merge that failed after a rejected push shows that merge's error, not the old push`, () => {
    const wf = loadWorkflow(path.join(root, 'workflows', `${name}.yaml`));
    const moved = routeOf(wf, MOVED);
    const { render } = require('../../engine/run/templates');
    const earlier = { message: 'local merge: an older conflict.', at: '2026-12-08T10:00:00.000Z' };
    // push_main records the merge error known at the rejection
    const setAt = (action_error) => render(String(moved.set?.push_rejected_after), { output: MOVED, action_error, steps: {}, inputs: {} }).trim();
    assert.equal(setAt(earlier), earlier.at);
    assert.equal(setAt(null), '');
    const step = wf.steps.find((s) => s.id === 'resolve_merge');
    const scope = { inputs: { base_branch: 'main' }, steps: { develop: { output: { branch: 'fix/x' } } }, run_branch: 'fix/x' };
    const vars = { push_rejected: 'b'.repeat(40), push_rejected_after: earlier.at };
    // no merge failed since the rejection: the push story, without the older merge error
    const pushed = render(step.prompt, { ...scope, vars, action_error: earlier });
    assert.match(pushed, /origin\/main moved during the run/);
    assert.doesNotMatch(pushed, /an older conflict/);
    // another run's merge conflicted since: that error, never "the push was rejected"
    const later = { message: 'local merge: fix/x conflicts with the local main in b.js.', at: '2026-12-08T11:00:00.000Z' };
    const merged = render(step.prompt, { ...scope, vars, action_error: later });
    assert.match(merged, /conflicts with the local main in b\.js/);
    assert.doesNotMatch(merged, /moved during the run/);
  });

  test(`#370 workflows/${name}.yaml: a push that failed for another reason never ends the run as a plain success`, () => {
    const t = routeOf(loadWorkflow(path.join(root, 'workflows', `${name}.yaml`)), AUTH);
    assert.ok(t, 'a transition matches');
    const plainSuccess = t.goto === 'end' && (!t.status || t.status === 'success');
    assert.equal(plainSuccess, false, `auth failure → ${t.goto}${t.status ? ` (${t.status})` : ''}`);
  });
}
