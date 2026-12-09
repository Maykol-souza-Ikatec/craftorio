// #138: a code review finding on an acceptance file (a feature file or an acceptance test the test
// writer wrote first) goes to the test writer with the finding (`for_test_writer`), never back to the
// developer, who may not edit those files (protect_files) and could only answer no_change until the
// review loop gave up at human_review. After resolve_merge, the test writer rechecks the acceptance
// files before the review. Checked on the loaded workflows (transitions evaluated, prompts rendered),
// with no run, on the bundled feature.yaml (#306: the repository's own hero copies are gone; feature.yaml
// with mode local/remote is what they became).
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadWorkflow, evalExpr, render } = require('../../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const WORKFLOWS = [
  path.join(ROOT, 'workflows', 'feature.yaml'),
];

const FEATURE_FILE = 'fronts/analyser/features/architecture.feature';
const UNIT_FILE = 'test/app.acceptance.test.js';
const FINDING = 'Change "Health" to "Quality" in fronts/analyser/features/architecture.feature lines 821, 837, 854, 861: main renamed the tab';
const INPUTS = {
  task: 'Add the architecture view', base_branch: 'main', language: 'js', test_order: 'tests_first',
  issues: [], validation: 'auto', screenshots: 'off', e2e_tests: 'write', unit_tests: 'write_and_run', ui_folders: [],
};
const ACC = { branch: 'feat', commit: 'abc1234', committed: true, tests_added: [UNIT_FILE], e2e_files: [FEATURE_FILE] };
const DEVELOP = { committed: true, branch: 'feat', files_changed: ['src/app.js'], issues: [] };
const REVIEW_ON_ACCEPTANCE = {
  verdict: 'changes_requested',
  for_test_writer: FINDING,
  findings: [{ axis: 'spec', severity: 'major', file: FEATURE_FILE, line: 821, description: FINDING }],
};

const name = (file) => path.relative(ROOT, file);
const load = (file) => loadWorkflow(file);
const stepOf = (wf, id) => wf.steps.find((s) => s.id === id);
const isTestWriter = (s) => !!s && (s.agent === 'test_writer' || (s.agents || []).includes('test_writer'));
// the first transition whose condition holds, as the engine takes them
const firstTransition = (wf, id, scope) =>
  (stepOf(wf, id).transitions || []).find((t) => t.when === undefined || evalExpr(t.when, scope)) || null;
// where a transition hands the work to the test writer: a test writer step it goes to, or a delegation
const testWriterHop = (wf, tr) => {
  if (!tr) return null;
  if (tr.delegate && tr.delegate.agent === 'test_writer') return { kind: 'delegate', prompt: tr.delegate.prompt, after: tr.goto };
  const target = stepOf(wf, tr.goto);
  if (isTestWriter(target)) return { kind: 'step', id: target.id, step: target };
  return null;
};
const applySet = (tr, scope) => {
  const vars = { ...(scope.vars || {}) };
  for (const [k, v] of Object.entries(tr.set || {})) vars[k] = typeof v === 'string' ? render(v, scope) : v;
  return vars;
};
const reviewOutput = (wf, reviewer) => {
  const agents = stepOf(wf, 'code_review').agents || [];
  const results = { reviewer };
  if (agents.includes('second_reviewer')) results.second_reviewer = { verdict: 'approved', findings: [] };
  if (agents.includes('ui_reviewer')) results.ui_reviewer = { ui_findings: [] };
  return { ...reviewer, results };
};
const reviewScope = (wf, reviewer) => {
  const output = reviewOutput(wf, reviewer);
  return {
    inputs: INPUTS, vars: {}, previous_step: 'secret_scan',
    steps: { acceptance_tests: { output: ACC }, develop: { output: DEVELOP }, code_review: { output } },
    output,
  };
};
const sentences = (text) => text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/);

for (const file of WORKFLOWS) {
  const wfName = name(file);

  test(`#138 ${wfName}: a review whose only finding is on an acceptance file goes to the test writer, not back to the developer`, () => {
    const wf = load(file);
    const tr = firstTransition(wf, 'code_review', reviewScope(wf, REVIEW_ON_ACCEPTANCE));
    assert.notEqual(tr, null, 'code_review has a route for the finding');
    assert.notEqual(tr.goto === 'develop' && !(tr.delegate && tr.delegate.agent === 'test_writer'), true,
      `the finding on ${FEATURE_FILE} must not go back to develop (a no_change loop): it goes to ${tr.goto}`);
    assert.notEqual(testWriterHop(wf, tr), null, `the route goes to a test writer step or delegates to test_writer (goes to ${tr.goto})`);
  });

  test(`#138 ${wfName}: the route to the test writer counts in the review's round limit and ends at human_review`, () => {
    const wf = load(file);
    const tr = firstTransition(wf, 'code_review', reviewScope(wf, REVIEW_ON_ACCEPTANCE));
    assert.notEqual(testWriterHop(wf, tr), null, 'the review routes the finding to the test writer');
    const loopEnd = tr.loop ? tr.loop.on_exhausted : tr.on_exhausted;
    assert.equal(loopEnd, 'human_review', 'past the round limit the run stops at human_review');
    if (tr.loop) {
      const devRoute = (stepOf(wf, 'code_review').transitions || []).find((t) => t.goto === 'develop' && t.loop);
      assert.equal(tr.loop.name, devRoute.loop.name, 'the same review loop as the developer\'s fixes (one round limit)');
    }
  });

  test(`#138 ${wfName}: the test writer gets the reviewer's finding on the acceptance file`, () => {
    const wf = load(file);
    const scope = reviewScope(wf, REVIEW_ON_ACCEPTANCE);
    const hop = testWriterHop(wf, firstTransition(wf, 'code_review', scope));
    assert.notEqual(hop, null, 'the review routes the finding to the test writer');
    const vars = applySet(firstTransition(wf, 'code_review', scope), scope);
    const promptScope = { ...scope, vars, previous_step: 'code_review', output: undefined };
    const prompt = render(hop.kind === 'delegate' ? hop.prompt : hop.step.prompt, promptScope);
    assert.equal(prompt.includes('lines 821, 837, 854, 861'), true, 'the prompt carries the for_test_writer finding');
  });

  test(`#138 ${wfName}: after the test writer updates the acceptance file, the developer and the review go on`, () => {
    const wf = load(file);
    const scope = reviewScope(wf, REVIEW_ON_ACCEPTANCE);
    const tr = firstTransition(wf, 'code_review', scope);
    const hop = testWriterHop(wf, tr);
    assert.notEqual(hop, null, 'the review routes the finding to the test writer');
    if (hop.kind === 'delegate') {
      assert.equal(['develop', 'code_review', 'secret_scan', 'red_check'].includes(hop.after), true, `after the delegation: ${hop.after}`);
      return;
    }
    const vars = applySet(tr, scope);
    const out = { ...ACC, commit: 'def5678', committed: true, tests_changed: [FEATURE_FILE], summary: 'Health -> Quality' };
    const after = firstTransition(wf, hop.id, { ...scope, vars, previous_step: 'code_review', steps: { ...scope.steps, [hop.id]: { output: out } }, output: out });
    assert.notEqual(after, null, `${hop.id} has a route after the update`);
    assert.equal(['develop', 'code_review', 'secret_scan', 'red_check'].includes(after.goto), true, `${hop.id} goes on to ${after.goto}`);
  });

  test(`#138 ${wfName}: a finding the test writer rejects (no test changed) goes back to the review, never to the developer`, () => {
    const wf = load(file);
    const scope = reviewScope(wf, REVIEW_ON_ACCEPTANCE);
    const tr = firstTransition(wf, 'code_review', scope);
    const hop = testWriterHop(wf, tr);
    assert.notEqual(hop, null, 'the review routes the finding to the test writer');
    if (hop.kind === 'delegate') return; // the delegation's answer goes where the transition says (checked above)
    const vars = applySet(tr, scope);
    const out = { ...ACC, committed: false, tests_changed: [], summary: 'The scenario is right: the tab is still Health on this branch' };
    const after = firstTransition(wf, hop.id, { ...scope, vars, previous_step: 'code_review', steps: { ...scope.steps, [hop.id]: { output: out } }, output: out });
    assert.notEqual(after, null, `${hop.id} has a route after a rejection`);
    assert.equal(['code_review', 'secret_scan', 'human_review'].includes(after.goto), true, `${hop.id} after a rejection goes to ${after.goto}`);
  });

  test(`#138 ${wfName}: a production finding still goes back to the developer (unchanged)`, () => {
    const wf = load(file);
    const review = {
      verdict: 'changes_requested', for_test_writer: '',
      findings: [{ axis: 'correctness', severity: 'major', file: 'src/app.js', line: 10, description: 'off by one' }],
    };
    const tr = firstTransition(wf, 'code_review', reviewScope(wf, review));
    assert.equal(tr.goto, 'develop');
  });

  test(`#138 ${wfName}: the reviewer's prompt puts a finding on an acceptance file in for_test_writer`, () => {
    const wf = load(file);
    const scope = { inputs: INPUTS, vars: {}, steps: { acceptance_tests: { output: ACC }, develop: { output: DEVELOP } } };
    const prompt = render(stepOf(wf, 'code_review').prompt, scope);
    const routed = sentences(prompt).some((s) => s.includes('for_test_writer') && /acceptance/i.test(s) && /finding/i.test(s));
    assert.equal(routed, true, 'one sentence of the review prompt sends a finding on an acceptance file to for_test_writer');
  });

  test(`#138 ${wfName}: after resolve_merge, the test writer rechecks the acceptance files before the review`, () => {
    const wf = load(file);
    const out = { resolved: true, behaviour_changed: false, branch: 'feat', files_changed: ['src/app.js'] };
    const scope = {
      inputs: INPUTS, vars: {}, previous_step: 'merge',
      steps: { acceptance_tests: { output: ACC }, develop: { output: DEVELOP }, resolve_merge: { output: out } },
      output: out,
    };
    const tr = firstTransition(wf, 'resolve_merge', scope);
    assert.notEqual(tr, null);
    const hop = testWriterHop(wf, tr);
    assert.notEqual(hop, null, `a resolved merge with acceptance files goes to the test writer first (goes to ${tr.goto})`);
    if (hop.kind === 'delegate') {
      assert.equal(hop.after, 'code_review', 'then the review');
      return;
    }
    const vars = applySet(tr, scope);
    const check = { ...ACC, committed: false, tests_changed: [], summary: 'acceptance files still match the base' };
    const after = firstTransition(wf, hop.id, { ...scope, vars, previous_step: 'resolve_merge', steps: { ...scope.steps, [hop.id]: { output: check } }, output: check });
    assert.notEqual(after, null);
    assert.equal(['code_review', 'secret_scan', 'red_check'].includes(after.goto), true, `after the recheck: ${after.goto}`);
  });

  test(`#138 ${wfName}: the developer still never edits the acceptance files (protect_files, unchanged)`, () => {
    const wf = load(file);
    const dev = (wf.agents || {}).developer;
    const listed = JSON.stringify((dev && dev.protect_files) || []);
    assert.equal(listed.includes('steps.acceptance_tests.output.tests_added'), true);
    assert.equal(listed.includes('steps.acceptance_tests.output.e2e_files'), true);
  });
}

test('#138 workflows/feature.yaml (multi-model review): a finding on an acceptance file from the second reviewer alone also goes to the test writer, with the finding', () => {
  const wf = load(WORKFLOWS[0]);
  const second = {
    verdict: 'changes_requested', for_test_writer: FINDING,
    findings: [{ axis: 'spec', severity: 'major', file: FEATURE_FILE, line: 837, description: FINDING }],
  };
  const output = { verdict: 'approved', findings: [], results: { reviewer: { verdict: 'approved', findings: [] }, second_reviewer: second, ui_reviewer: { ui_findings: [] } } };
  const scope = { inputs: { ...INPUTS, review: 'multi_model' }, vars: {}, previous_step: 'secret_scan', steps: { acceptance_tests: { output: ACC }, develop: { output: DEVELOP }, code_review: { output } }, output };
  const tr = firstTransition(wf, 'code_review', scope);
  const hop = testWriterHop(wf, tr);
  assert.notEqual(hop, null, `the second reviewer's finding on ${FEATURE_FILE} goes to the test writer (goes to ${tr && tr.goto})`);
  const prompt = render(hop.kind === 'delegate' ? hop.prompt : hop.step.prompt, { ...scope, vars: applySet(tr, scope), previous_step: 'code_review', output: undefined });
  assert.equal(prompt.includes('lines 821, 837, 854, 861'), true, 'the test writer gets the second reviewer\'s finding');
});

test('#138 the code-review skill tells the reviewer to route findings on acceptance files to for_test_writer', () => {
  const text = fs.readFileSync(path.join(ROOT, 'skills', 'code-review', 'SKILL.md'), 'utf8');
  const routed = sentences(text).some((s) => s.includes('for_test_writer') && /acceptance/i.test(s));
  assert.equal(routed, true);
});
