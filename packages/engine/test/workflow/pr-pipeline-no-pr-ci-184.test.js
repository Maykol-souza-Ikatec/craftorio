// #184 acceptance, written before the code: the bundled workflows that open a pull request (feature, fix,
// security, refactor, mockups-export) take the pr_open path in Remote mode when the project's CI does not run
// on pull requests, as the composed sets do (#630, workflow-compose.js): the PR/MR opens with no wait, its body
// saying "Not tested on CI: the repository's CI does not run on pull requests", then pr_monitor.
//
// Spec (the interface these tests assume): the workflows as the engine loads them (engine/workflow.js
// loadWorkflow, fragments expanded):
// - a `pr_open` step (fragments/pr-pipeline.yaml) with no `wait:`, reached from the route that leads to `ci`
//   (each step going to ci can go to pr_open instead, or ci itself goes on to pr_open), and going to pr_monitor;
// - its prompt (the PR/MR body it asks for) holds the "Not tested on CI" sentence;
// - the `ci` path stays for projects whose CI runs on pull requests.
// How the choice is written (which input or var the `when` reads) is the implementation's.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow } = require('../../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const load = (name) => loadWorkflow(path.join(ROOT, 'workflows', `${name}.yaml`));
const NOT_TESTED = "Not tested on CI: the repository's CI does not run on pull requests";
const WITH_CI = ['feature', 'fix', 'security', 'refactor'];
const PR_STEPS = new Set(['ci', 'ci_failed', 'pr_open', 'stack_follow', 'pr_monitor']);

const stepOf = (wf, id) => wf.steps.find((s) => s.id === id) || null;
const gotos = (step) => (step?.transitions || []).map((tr) => tr.goto);

for (const name of [...WITH_CI, 'mockups-export']) {
  test(`#184 ${name}: a pr_open step opens the PR/MR with no wait and goes to pr_monitor`, () => {
    const wf = load(name);
    const open = stepOf(wf, 'pr_open');
    assert.ok(open, `${name} has a pr_open step (steps: ${wf.steps.map((s) => s.id).join(', ')})`);
    assert.equal(open.wait, undefined, 'pr_open waits for no check');
    assert.ok(gotos(open).includes('pr_monitor'), `pr_open goes to pr_monitor (${gotos(open).join(', ')})`);
    assert.ok(stepOf(wf, 'pr_monitor'), 'the pr_monitor step it goes to exists');
    const from = wf.steps.filter((s) => s.id !== 'pr_open' && s.id !== 'stack_follow' && gotos(s).includes('pr_open'));
    assert.ok(from.length, 'some step leads to pr_open');
  });

  test(`#184 ${name}: pr_open's PR/MR body says it was not tested on CI`, () => {
    const open = stepOf(load(name), 'pr_open');
    assert.ok(open, 'pr_open exists');
    assert.ok(JSON.stringify(open).includes(NOT_TESTED.replace(/"/g, '\\"')), `pr_open asks for "${NOT_TESTED}" in the PR/MR body`);
  });
}

for (const name of WITH_CI) {
  test(`#184 ${name}: the route to ci can take pr_open instead (the project's CI does not run on pull requests)`, () => {
    const wf = load(name);
    const toCi = wf.steps.filter((s) => !PR_STEPS.has(s.id) && gotos(s).includes('ci'));
    assert.ok(toCi.length, `${name} still leads to ci (for a CI that runs on pull requests)`);
    if (gotos(stepOf(wf, 'ci')).includes('pr_open')) return; // ci itself goes on to pr_open
    const missing = toCi.filter((s) => !gotos(s).includes('pr_open')).map((s) => s.id);
    assert.deepEqual(missing, [], 'every step going to ci can go to pr_open instead');
  });

  test(`#184 guard ${name}: the ci path (wait on pr_checks) stays for projects whose CI runs on pull requests`, () => {
    const ci = stepOf(load(name), 'ci');
    assert.ok(ci, 'ci exists');
    assert.equal(ci.wait?.probe, 'pr_checks');
    assert.ok(gotos(ci).includes('pr_monitor'));
  });
}
