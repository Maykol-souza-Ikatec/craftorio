// #167 workflows/security.yaml, the major-upgrade path after major_gate's take_major, checked without a whole run
// (the transitions the engine would take, the rendered prompts and gate message). The whole mock run is in
// ../slow/security-major-taken-167.slow.test.js. Acceptance tests written before the code: the workflow is
// loaded inside each test.
// Contract assumed by these tests (from the issue):
// - try_major answers with `version`, the version it installed (a field of its output_schema);
// - take_major is remembered through the run's vars (a transition's `set`), whatever their name: after it, a
//   return to try_major goes major_tests → final_check without major_gate while try_major's version keeps the
//   major the owner took; a version on another major asks major_gate again, and its message says which;
// - major_gate's message names the version on the branch, and the requested one (inputs.fixed_version) when
//   they differ;
// - every fixer's return prompt (and still_reported's message) lists the final check's `new` entries as well as
//   `still`; try_major's return prompt does not pin inputs.fixed_version when the final check reported new
//   advisories: it asks for the lowest version of the same major that fixes the finding.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow, evalExpr, render } = require('../../engine/workflow');

const WORKFLOW = path.join(__dirname, '..', '..', '..', '..', 'workflows', 'security.yaml');
const load = () => loadWorkflow(WORKFLOW);
const stepOf = (wf, id) => {
  const step = wf.steps.find((s) => s.id === id);
  assert.ok(step, `step "${id}" in workflows/security.yaml`);
  return step;
};
const defaults = (wf) => Object.fromEntries(Object.entries(wf.inputs || {}).map(([k, v]) => [k, v?.default]));
// express 3.x → 5.0.1: a major upgrade (two majors)
const majorInputs = (wf) => ({
  ...defaults(wf), task: 'Fix the security finding', repo_path: '/repos/demo', base_branch: 'main', mode: 'local',
  tool: 'osv-scanner', kind: 'dependency', major: true, package: 'express', fixed_version: '5.0.1',
  rule: '', file: '', group: 'upgrade:express@5.0.1', findings: ['5555555555555555'],
});
const scopeOf = (inputs, { output = {}, vars = {}, choice = null, steps = {}, previous_step = null } = {}) => ({
  inputs, vars, output, choice, approved: choice === true, rejected: choice === false, steps,
  worktree_dir: '', run_dir: '/runs/run-167', run_id: 'run-167', previous_step, trail: [], no_test_command: false,
});
// the transition the engine takes for this scope (first `when` that holds), with its `set` applied
function take(step, scope) {
  for (const tr of step.transitions || []) {
    let ok = false;
    try { ok = !tr.when || !!evalExpr(String(tr.when), scope); } catch { ok = false; }
    if (!ok) continue;
    const vars = { ...scope.vars };
    for (const [k, v] of Object.entries(tr.set || {})) vars[k] = typeof v === 'string' ? render(v, scope) : v;
    return { goto: tr.goto, vars };
  }
  return { goto: null, vars: scope.vars };
}
// a run walked step by step: each hop records the step's output (and visits) and takes its transition
function walker(wf, inputs) {
  const state = { vars: {}, steps: {}, previous: null };
  return {
    state,
    hop(id, { output = {}, choice = null } = {}) {
      const prev = state.steps[id] || { visits: 0 };
      state.steps[id] = { ...prev, output, visits: prev.visits + 1 };
      const res = take(stepOf(wf, id), scopeOf(inputs, { output, vars: state.vars, choice, steps: state.steps, previous_step: state.previous }));
      state.vars = res.vars;
      state.previous = id;
      return res.goto;
    },
    scope(previous_step) {
      return scopeOf(inputs, { vars: state.vars, steps: state.steps, previous_step: previous_step ?? state.previous });
    },
  };
}
const fix = (version) => ({ branch: 'security/express-5', summary: `express upgraded to ${version}`, files_changed: ['package.json', 'package-lock.json'], changelog: 'Removed app.del (https://expressjs.com/en/guide/migrating-5.html)', version });
const PASS = { status: 'pass', still: [], new: [], message: 'The finding is gone.' };
const NEW_ADVISORIES = {
  status: 'fail', still: [],
  new: [
    { kind: 'dependency', tool: 'osv-scanner', package: 'path-to-regexp', version: '8.0.0', ids: ['GHSA-new1-aaaa-bbbb'], rule: '', file: '', line: null },
    { kind: 'dependency', tool: 'npm-audit', package: 'path-to-regexp', version: '8.0.0', ids: ['GHSA-new2-cccc-dddd'], rule: '', file: '', line: null },
  ],
  message: 'The finding is gone, but the change brought 2 new vulnerabilities.',
};
// the first round: try_major installed 5.0.1, its tests passed, the owner took the major, the final check failed
function afterTakeMajor(wf) {
  const run = walker(wf, majorInputs(wf));
  assert.equal(run.hop('try_major', { output: fix('5.0.1') }), 'major_tests');
  assert.equal(run.hop('major_tests', { output: { status: 'pass', failed: 0, message: '12 passed' } }), 'major_gate');
  assert.equal(run.hop('major_gate', { choice: 'take_major' }), 'final_check');
  return run;
}

test('#167 try_major answers with the version it installed', () => {
  const step = stepOf(load(), 'try_major');
  assert.ok(step.output_schema?.properties?.version, 'try_major output_schema has a `version` field');
  assert.equal(step.output_schema.properties.version.type, 'string');
});

test('#167 after take_major, a final check with new advisories goes back to the major path and, after its tests, to the final check without major_gate', () => {
  const wf = load();
  const run = afterTakeMajor(wf);
  assert.equal(run.hop('final_check', { output: NEW_ADVISORIES }), 'try_major');
  assert.equal(run.hop('try_major', { output: fix('5.0.2') }), 'major_tests');
  assert.equal(run.hop('major_tests', { output: { status: 'pass', failed: 0, message: '12 passed' } }), 'final_check');
});

test('#167 after take_major, failing tests on the same major still go on to the final check (they go back to the developer, not to the gate)', () => {
  const wf = load();
  const run = afterTakeMajor(wf);
  assert.equal(run.hop('final_check', { output: NEW_ADVISORIES }), 'try_major');
  assert.equal(run.hop('try_major', { output: fix('5.0.2') }), 'major_tests');
  assert.equal(run.hop('major_tests', { output: { status: 'fail', failed: 2, message: '2 failing' } }), 'final_check');
});

test('#167 after take_major, the review\'s and the suite\'s returns to the major path skip major_gate', () => {
  const wf = load();
  const run = afterTakeMajor(wf);
  // #166: a passing final check goes through the dependency check before the review
  const NO_DEPENDENCY = { kind: 'dependency_check', status: 'pass', packages: [], message: 'No new or changed dependency.' };
  assert.equal(run.hop('final_check', { output: PASS }), 'dependency_check');
  assert.equal(run.hop('dependency_check', { output: NO_DEPENDENCY }), 'code_review');
  assert.equal(run.hop('code_review', { output: { approved: false, findings: ['src/app.js:12 app.del is gone in express 5'] } }), 'try_major');
  assert.equal(run.hop('try_major', { output: fix('5.0.1') }), 'major_tests');
  assert.equal(run.hop('major_tests', { output: { status: 'pass', failed: 0, message: '12 passed' } }), 'final_check');
  assert.equal(run.hop('final_check', { output: PASS }), 'dependency_check');
  assert.equal(run.hop('dependency_check', { output: NO_DEPENDENCY }), 'code_review');
  assert.equal(run.hop('code_review', { output: { approved: true, findings: [] } }), 'suite');
  assert.equal(run.hop('suite', { output: { status: 'fail', failed: 1, message: '1 failing' } }), 'try_major');
  assert.equal(run.hop('try_major', { output: fix('5.0.1') }), 'major_tests');
  assert.equal(run.hop('major_tests', { output: { status: 'pass', failed: 0, message: '12 passed' } }), 'final_check');
});

test('#167 after take_major, still_reported\'s retry goes back to the major path without major_gate', () => {
  const wf = load();
  const run = afterTakeMajor(wf);
  assert.equal(run.hop('final_check', { output: NEW_ADVISORIES }), 'try_major');
  assert.equal(run.hop('try_major', { output: fix('5.0.1') }), 'major_tests');
  assert.equal(run.hop('major_tests', { output: { status: 'pass', failed: 0, message: '12 passed' } }), 'final_check');
  assert.equal(run.hop('final_check', { output: NEW_ADVISORIES }), 'try_major');
  assert.equal(run.hop('try_major', { output: fix('5.0.1') }), 'major_tests');
  assert.equal(run.hop('major_tests', { output: { status: 'pass', failed: 0, message: '12 passed' } }), 'final_check');
  assert.equal(run.hop('final_check', { output: NEW_ADVISORIES }), 'still_reported');
  assert.equal(run.hop('still_reported', { choice: 'retry' }), 'try_major');
  assert.equal(run.hop('try_major', { output: fix('5.0.3') }), 'major_tests');
  assert.equal(run.hop('major_tests', { output: { status: 'pass', failed: 0, message: '12 passed' } }), 'final_check');
});

test('#167 a fix that needs another major asks major_gate again, and its message names the new version', () => {
  const wf = load();
  const run = afterTakeMajor(wf);
  assert.equal(run.hop('final_check', { output: NEW_ADVISORIES }), 'try_major');
  assert.equal(run.hop('try_major', { output: fix('6.0.0') }), 'major_tests');
  assert.equal(run.hop('major_tests', { output: { status: 'pass', failed: 0, message: '12 passed' } }), 'major_gate');
  const message = render(String(stepOf(wf, 'major_gate').message), run.scope('major_tests'));
  assert.match(message, /6\.0\.0/, message);
});

test('#167 after take_major, a version answer that is not a version (\'express@5.0.2\', \'latest\') asks major_gate again', () => {
  const wf = load();
  for (const version of ['express@5.0.2', 'latest']) {
    const run = afterTakeMajor(wf);
    assert.equal(run.hop('final_check', { output: NEW_ADVISORIES }), 'try_major');
    assert.equal(run.hop('try_major', { output: fix(version) }), 'major_tests');
    assert.equal(run.hop('major_tests', { output: { status: 'pass', failed: 0, message: '12 passed' } }), 'major_gate', version);
  }
});

test('#167 after take_major, an empty version answer goes by the requested version\'s major: no second gate', () => {
  const wf = load();
  const run = afterTakeMajor(wf);
  assert.equal(run.hop('final_check', { output: NEW_ADVISORIES }), 'try_major');
  assert.equal(run.hop('try_major', { output: fix('') }), 'major_tests');
  assert.equal(run.hop('major_tests', { output: { status: 'pass', failed: 0, message: '12 passed' } }), 'final_check');
});

test('#167 the first major_gate still asks (nothing taken yet)', () => {
  const wf = load();
  const run = walker(wf, majorInputs(wf));
  run.hop('try_major', { output: fix('5.0.1') });
  assert.equal(run.hop('major_tests', { output: { status: 'pass', failed: 0, message: '12 passed' } }), 'major_gate');
});

test('#167 major_gate\'s message names the version on the branch, and the requested one when they differ', () => {
  const wf = load();
  const gate = stepOf(wf, 'major_gate');
  const run = walker(wf, majorInputs(wf));
  run.hop('try_major', { output: fix('5.0.2') });
  run.hop('major_tests', { output: { status: 'pass', failed: 0, message: '12 passed' } });
  const differ = render(String(gate.message), run.scope('major_tests'));
  assert.match(differ, /5\.0\.2/, differ);
  assert.match(differ, /5\.0\.1/, differ);

  const same = walker(wf, majorInputs(wf));
  same.hop('try_major', { output: fix('5.0.1') });
  same.hop('major_tests', { output: { status: 'pass', failed: 0, message: '12 passed' } });
  assert.match(render(String(gate.message), same.scope('major_tests')), /5\.0\.1/);
});

// a return from a failed final check whose `still` is empty and whose `new` has entries
function returnScope(wf, inputs, fixerId) {
  const steps = {
    confirm_finding: { visits: 1, output: { status: 'fail', message: 'The finding is reported.', still: [], new: [] } },
    [fixerId]: { visits: 1, output: fix('5.0.1') },
    final_check: { visits: 1, output: NEW_ADVISORIES },
  };
  return scopeOf(inputs, { vars: { security_returns: '1' }, steps: { ...steps, [fixerId]: { ...steps[fixerId], visits: 2 } }, previous_step: 'final_check' });
}

test('#167 every fixer\'s return prompt lists the final check\'s new entries when `still` is empty', () => {
  const wf = load();
  const kinds = {
    fix_dependency: { kind: 'dependency', major: false, package: 'express', fixed_version: '4.21.2' },
    try_major: { kind: 'dependency', major: true },
    fix_code: { kind: 'code', major: false, tool: 'semgrep', rule: 'js/path-injection', file: 'src/files.js', package: '' },
    fix_secret: { kind: 'secret', major: false, tool: 'gitleaks', rule: 'generic-api-key', file: 'config/payments.js', package: '' },
    remove_malicious: { kind: 'malicious', major: false, package: 'evil-pkg', fixed_version: '' },
  };
  for (const [id, over] of Object.entries(kinds)) {
    const prompt = render(String(stepOf(wf, id).prompt), returnScope(wf, { ...majorInputs(wf), ...over }, id));
    assert.match(prompt, /path-to-regexp/, `${id}'s return prompt lists the new entries:\n${prompt}`);
  }
});

test('#167 still_reported\'s message lists the final check\'s new entries when `still` is empty', () => {
  const wf = load();
  const scope = returnScope(wf, majorInputs(wf), 'try_major');
  const message = render(String(stepOf(wf, 'still_reported').message), scope);
  assert.match(message, /path-to-regexp/, message);
});

test('#167 try_major\'s return prompt does not pin the requested version the final check reported new advisories in: the lowest version of the same major that fixes it', () => {
  const wf = load();
  const inputs = majorInputs(wf);
  const brought = {
    ...NEW_ADVISORIES,
    new: [{ kind: 'dependency', tool: 'osv-scanner', package: 'express', version: '5.0.1', ids: ['GHSA-new3-eeee-ffff'], rule: '', file: '', line: null }],
  };
  const scope = scopeOf(inputs, {
    vars: { security_returns: '1' },
    steps: { try_major: { visits: 2, output: fix('5.0.1') }, final_check: { visits: 1, output: brought } },
    previous_step: 'final_check',
  });
  const prompt = render(String(stepOf(wf, 'try_major').prompt), scope);
  assert.doesNotMatch(prompt, /upgrade[^.\n]*\bto `?5\.0\.1/i, prompt);
  assert.match(prompt, /lowest/i, prompt);
});
