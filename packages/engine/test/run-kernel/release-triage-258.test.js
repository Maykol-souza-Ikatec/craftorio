// #258: a red suite of the release goes to a triage before any fix. The developer classifies each failure
// (stale_test, regression, environment, flaky) with its evidence, changing no file; a stale test is updated
// in fix_tests, the only step where the developer may edit tests; a regression goes to fix, which may not;
// the machine or a flaky test reruns the red suite once. The 1.5.0 release found mostly stale scenarios of
// the lanes the development runs skip, which a fix round that could not touch tests never turned green.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow } = require('../../engine/workflow');

const WORKFLOW = path.join(__dirname, '..', '..', '..', '..', 'workflows', 'release.yaml');
const wf = loadWorkflow(WORKFLOW);
const step = (id) => wf.steps.find((s) => s.id === id);
const gotos = (s) => (s.transitions || []).map((t) => t.goto);

test('#258 a red unit, E2E or exploratory suite goes to the triage, not straight to the fix', () => {
  for (const id of ['unit', 'e2e', 'exploratory']) {
    const red = step(id).transitions.filter((t) => /'fail'/.test(String(t.when)));
    assert.equal(red.length, 1, `${id} has one red transition`);
    assert.equal(red[0].goto, 'triage', `a red ${id} goes to triage`);
    assert.equal(red[0].set.red_suite, id);
    assert.ok(red[0].max_visits, `${id} still counts its rounds (max_rounds)`);
    assert.equal(red[0].on_exhausted, 'regression_failed');
  }
});

test('#258 the triage changes no file and classifies each failure with its evidence', () => {
  const triage = step('triage');
  assert.equal(triage.agent, 'developer');
  assert.equal(triage.edits_tests, false);
  const schema = triage.output_schema;
  for (const key of ['failures', 'has_stale', 'has_regression', 'environment_only', 'summary']) assert.ok(schema.required.includes(key), key);
  const item = schema.properties.failures.items;
  assert.deepEqual(item.properties.class.enum, ['stale_test', 'regression', 'environment', 'flaky']);
  assert.ok(item.required.includes('evidence'));
  assert.match(triage.prompt, /changing no file/);
  assert.match(triage.prompt, /Run each failing test alone first/);
});

test('#258 the triage routes: the red suite once for the machine, fix_tests for stale tests, fix otherwise', () => {
  const t = step('triage').transitions;
  const env = t.filter((x) => /environment_only/.test(x.when) && !/^output\.has_stale$/.test(x.when));
  assert.deepEqual(env.map((x) => x.goto).sort(), ['e2e', 'exploratory', 'unit']);
  for (const x of env) {
    assert.equal(String(x.max_visits), '1', `the ${x.goto} rerun happens once`);
    assert.equal(x.on_exhausted, 'regression_failed');
    assert.match(x.when, /not output\.has_stale and not output\.has_regression/);
  }
  assert.ok(t.some((x) => x.when === 'output.has_stale' && x.goto === 'fix_tests'));
  assert.equal(t[t.length - 1].when, 'true');
  assert.equal(t[t.length - 1].goto, 'fix');
});

test('#258 only fix_tests may edit tests; then fix for a regression, else both suites again', () => {
  const fixTests = step('fix_tests');
  assert.equal(fixTests.agent, 'developer');
  assert.equal(fixTests.edits_tests, true);
  assert.match(fixTests.prompt, /Never change\s+production code here/);
  assert.match(fixTests.prompt, /never loosen a check/);
  assert.deepEqual(gotos(fixTests), ['fix', 'unit']);
  assert.match(fixTests.transitions[0].when, /has_regression/);
  // the agent itself may not, and fix (the production fix) does not override it
  assert.equal(wf.agents.developer.edits_tests, false);
  assert.notEqual(step('fix').edits_tests, true);
  const editing = wf.steps.filter((s) => s.edits_tests === true).map((s) => s.id);
  assert.deepEqual(editing, ['fix_tests']);
});

test('#258 the fix reads the triage; the secret scan still goes straight to the fix', () => {
  assert.match(step('fix').prompt, /steps\.triage\.output/);
  const scan = step('secret_scan').transitions.filter((t) => /'fail'/.test(String(t.when)));
  assert.ok(scan.some((t) => t.goto === 'fix'), 'a secret finding goes to fix');
});

test('#258 the owner sees the triage: the summary, the Ship gate and regression_failed', () => {
  const review = step('review').prompt;
  assert.match(review, /steps\.triage\.outputs/);
  assert.match(review, /steps\.fix_tests\.outputs/);
  assert.match(step('ship').message, /Tests updated as stale/);
  const failed = step('regression_failed');
  assert.match(failed.message, /The last triage/);
  assert.equal(failed.transitions.find((t) => t.when === 'approved').goto, 'triage');
  // the review comes after any triage, even one that only reran the suite
  assert.ok(step('secret_scan').transitions.some((t) => /steps\.triage\.visits/.test(t.when) && t.goto === 'review'));
});
