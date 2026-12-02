// #203: the security review in the bundled workflows' review step. Tests written before the code.
// Seams: the loaded workflows (loadWorkflow, fragments expanded) and the engine's evaluator (evalExpr,
// render) over the review step's transitions, its output_schema and its prompt; the pull request's
// prompt (the `ci` and `pr_open` steps of fragments/pr-pipeline.yaml: the CI pusher writes the PR body
// from it) and the workflow's declared output `security_notes` (the run summary carries the outputs).
//
// Contract chosen here:
// - the review step's output_schema has `security_findings`: an array of objects with cwe, severity
//   (enum critical, high, medium, low), confidence (enum high, medium, low), exploit, file, line, fix;
// - gate: an approved review with a blocking security finding (critical/high + high confidence + an
//   exploit) goes where a changes-requested review goes (back to develop / the refactor / the fix);
//   an approved review with only non-blocking findings goes where a clean approval goes;
// - no repeated rounds: the review prompt of a later round lists the previous round's non-blocking
//   notes (CWE and file) and says they are not raised again; an unresolved blocker is never listed so;
// - "Security notes": the PR prompt and the `security_notes` output name each non-blocking finding's
//   CWE, file and severity; nothing of the kind without security findings.
// The workflows: feature, fix, refactor (its review step is `review`), security and the two
// ai-development heroes under .craftorio/workflows.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow, evalExpr, render } = require('../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..');

// shape: how the step's output reads (multi: output.results.reviewer; flat: output.approved; refactor)
const FLOWS = [
  { name: 'feature', file: 'workflows/feature.yaml', step: 'code_review', shape: 'multi' },
  { name: 'fix', file: 'workflows/fix.yaml', step: 'code_review', shape: 'flat' },
  { name: 'refactor', file: 'workflows/refactor.yaml', step: 'review', shape: 'refactor' },
  { name: 'security', file: 'workflows/security.yaml', step: 'code_review', shape: 'flat' },
  { name: 'ai-development-local-hero', file: '.craftorio/workflows/ai-development-local-hero.yaml', step: 'code_review', shape: 'multi' },
  { name: 'ai-development-remote-hero', file: '.craftorio/workflows/ai-development-remote-hero.yaml', step: 'code_review', shape: 'multi' },
];

const BLOCKER = { cwe: 'CWE-89', severity: 'critical', confidence: 'high', exploit: "GET /orders?id=1' OR '1'='1 returns every customer's orders", file: 'src/db/orders.js', line: 30, fix: 'use a parameterized query' };
const NOTE = { cwe: 'CWE-79', severity: 'medium', confidence: 'high', exploit: 'A display name holding a script tag runs in another user\'s profile page', file: 'src/views/profile.js', line: 42, fix: 'escape the name' };
const LOW_CONFIDENCE = { cwe: 'CWE-639', severity: 'critical', confidence: 'low', exploit: 'Maybe another user\'s invoice id can be read', file: 'src/routes/invoices.js', line: 18, fix: 'check the owner' };

const load = (flow) => loadWorkflow(path.join(ROOT, flow.file));
const stepOf = (wf, id) => wf.steps.find((s) => s.id === id);
const defaults = (wf) => Object.fromEntries(Object.entries(wf.inputs || {}).map(([k, d]) => [k, d && typeof d === 'object' ? d.default : d]));

// the review's output in the step's shape
function reviewOutput(shape, { approved, security = [] }) {
  if (shape === 'multi') {
    return { results: { reviewer: { verdict: approved ? 'approved' : 'changes_requested', findings: approved ? [] : [{ severity: 'major', file: 'src/a.js', description: 'fix it' }], security_findings: security } } };
  }
  if (shape === 'refactor') {
    return { verdict: approved ? 'approved' : 'changes_requested', same_behaviour: true, simpler_structure: true, before: { lines: 20, files_touched: 0 }, after: { lines: 15, files_touched: 1 }, findings: approved ? [] : [{ severity: 'major', file: 'src/a.js', description: 'fix it' }], security_findings: security };
  }
  return { approved, findings: approved ? [] : ['src/a.js:1 fix it'], security_findings: security };
}

const DEV = { branch: 'feature-203', summary: 'Adds the orders route', files_changed: ['src/routes/orders.js'], committed: true, commit_sha: 'abc1234', issues: [], screenshots: [] };

function scope(wf, flow, extra = {}) {
  const { steps = {}, inputs = {}, ...rest } = extra;
  return {
    inputs: { ...defaults(wf), task: 'Add the orders route', base_branch: 'main', mode: 'local', unit_tests: 'write_and_run', no_tests: 'ask', kind: 'code', issues: [], ...inputs },
    vars: {}, worktree_dir: '', run_dir: '/runs/run-203', run_id: 'run-203', previous_step: 'dependency_check', agent: 'reviewer', no_test_command: false,
    steps: {
      develop: { output: DEV, outputs: [DEV], visits: 1 },
      refactor: { output: DEV, outputs: [DEV], visits: 1 },
      pin_behaviour: { output: { commit: 'pin1234', tests_added: ['test/orders.test.js'], target_files: ['src/routes/orders.js'] }, visits: 1 },
      acceptance_tests: { output: { tests_added: [], e2e_files: [] }, visits: 1 },
      final_check: { output: { message: 'The finding is gone.' }, visits: 1 },
      ...steps,
    },
    ...rest,
  };
}

// the review step's first transition that holds for this output → its goto
function route(wf, flow, output) {
  const ctx = scope(wf, flow, { output, steps: { [flow.step]: { output, outputs: [output], visits: 1 } } });
  for (const tr of stepOf(wf, flow.step).transitions || []) {
    let ok = false;
    try { ok = tr.when === undefined || !!evalExpr(String(tr.when), ctx); } catch { ok = false; }
    if (ok) return String(tr.goto ?? null);
  }
  return 'none';
}

// ---- output schema ----

for (const flow of FLOWS) {
  test(`#203 ${flow.name}: the ${flow.step} output_schema has security_findings with cwe, severity, confidence, exploit, file, line and fix`, () => {
    const props = stepOf(load(flow), flow.step).output_schema?.properties || {};
    const sf = props.security_findings;
    assert.ok(sf, 'output_schema.properties.security_findings exists');
    assert.equal(sf.type, 'array');
    assert.equal(sf.items?.type, 'object');
    const item = sf.items?.properties || {};
    for (const key of ['cwe', 'severity', 'confidence', 'exploit', 'file', 'line', 'fix']) assert.ok(item[key], `security_findings item has ${key}`);
    assert.equal([...(item.severity.enum || [])].sort().join(','), 'critical,high,low,medium');
    assert.equal([...(item.confidence.enum || [])].sort().join(','), 'high,low,medium');
  });
}

// ---- the gate ----

for (const flow of FLOWS) {
  test(`#203 ${flow.name}: an approved review with a blocking security finding goes back like a changes-requested review`, () => {
    const wf = load(flow);
    const back = route(wf, flow, reviewOutput(flow.shape, { approved: false }));
    const on = route(wf, flow, reviewOutput(flow.shape, { approved: true }));
    assert.notEqual(back, on, 'sanity: changes requested and approved go to different steps');
    assert.equal(route(wf, flow, reviewOutput(flow.shape, { approved: true, security: [NOTE, BLOCKER] })), back);
  });

  test(`#203 ${flow.name}: an approved review with only medium or low-confidence security findings goes on like a clean approval`, () => {
    const wf = load(flow);
    const on = route(wf, flow, reviewOutput(flow.shape, { approved: true }));
    assert.equal(route(wf, flow, reviewOutput(flow.shape, { approved: true, security: [NOTE, LOW_CONFIDENCE] })), on);
  });
}

// review multi_model (#630): the second reviewer's blocking security finding sends the run back too
test('#203 feature: an approved review whose second reviewer has a blocking security finding goes back; only notes go on', () => {
  const flow = FLOWS.find((f) => f.name === 'feature');
  const wf = load(flow);
  const both = (security) => ({ results: {
    reviewer: { verdict: 'approved', findings: [], security_findings: [] },
    second_reviewer: { verdict: 'approved', findings: [], security_findings: security },
  } });
  const back = route(wf, flow, reviewOutput(flow.shape, { approved: false }));
  const on = route(wf, flow, both([]));
  assert.notEqual(back, on, 'sanity: changes requested and approved go to different steps');
  assert.equal(route(wf, flow, both([NOTE, BLOCKER])), back);
  assert.equal(route(wf, flow, both([NOTE, LOW_CONFIDENCE])), on);
});

// ---- no repeated rounds ----

const NOT_AGAIN = /not (be )?raised? again|do not raise|don't raise/i;
const reviewPrompt = (wf, flow, previous) => {
  const steps = previous ? { [flow.step]: { output: previous, outputs: [previous], visits: 2 } } : {};
  return render(String(stepOf(wf, flow.step).prompt || ''), scope(wf, flow, { steps }));
};

for (const flow of FLOWS) {
  test(`#203 ${flow.name}: a later round's review prompt lists the previous round's security notes and says they are not raised again`, () => {
    const wf = load(flow);
    const text = reviewPrompt(wf, flow, reviewOutput(flow.shape, { approved: false, security: [NOTE] }));
    assert.match(text, /CWE-79/);
    assert.ok(text.includes('src/views/profile.js'), 'the note\'s file is named');
    assert.match(text, NOT_AGAIN);
  });

  test(`#203 ${flow.name}: a first round's review prompt has no "not raised again" text`, () => {
    const wf = load(flow);
    const text = reviewPrompt(wf, flow, null);
    assert.doesNotMatch(text, NOT_AGAIN);
    assert.doesNotMatch(text, /CWE-79/);
  });

  test(`#203 ${flow.name}: an unresolved blocker from the previous round is not listed as a note not to raise again`, () => {
    const wf = load(flow);
    const text = reviewPrompt(wf, flow, reviewOutput(flow.shape, { approved: false, security: [BLOCKER] }));
    assert.doesNotMatch(text, NOT_AGAIN);
  });
}

// ---- Security notes in the PR body and the run summary ----

const PR_FLOWS = FLOWS.filter((f) => f.name === 'feature' || f.name === 'fix');
const prScope = (wf, flow, security) => scope(wf, flow, {
  inputs: { mode: 'remote', git_platform: 'gh' },
  previous_step: 'verify_change',
  steps: { [flow.step]: { output: reviewOutput(flow.shape, { approved: true, security }), visits: 1 } },
});

for (const flow of PR_FLOWS) {
  for (const id of ['pr_open', 'ci']) {
    test(`#203 ${flow.name}: the ${id} prompt puts a "Security notes" section with each note's CWE, file and severity in the PR body`, () => {
      const wf = load(flow);
      const text = render(String(stepOf(wf, id).prompt || ''), prScope(wf, flow, [NOTE]));
      assert.match(text, /Security notes/);
      assert.match(text, /CWE-79/);
      assert.ok(text.includes('src/views/profile.js'), 'the note\'s file is named');
      assert.match(text, /medium/i);
    });

    test(`#203 ${flow.name}: the ${id} prompt has no "Security notes" without security findings`, () => {
      const wf = load(flow);
      const text = render(String(stepOf(wf, id).prompt || ''), prScope(wf, flow, []));
      assert.doesNotMatch(text, /Security notes/);
    });
  }

  test(`#203 ${flow.name}: the run's security_notes output names each note's CWE, file and severity`, () => {
    const wf = load(flow);
    const def = wf.outputs?.security_notes;
    assert.ok(def, 'outputs.security_notes is declared');
    const text = render(String(def.value), { ...prScope(wf, flow, [NOTE]), run: { issues: [], local_merge: null } });
    assert.match(text, /Security notes/);
    assert.match(text, /CWE-79/);
    assert.ok(text.includes('src/views/profile.js'), 'the note\'s file is named');
    assert.match(text, /medium/i);
  });

  test(`#203 ${flow.name}: the run's security_notes output is empty without security findings`, () => {
    const wf = load(flow);
    const def = wf.outputs?.security_notes;
    assert.ok(def, 'outputs.security_notes is declared');
    const text = render(String(def.value), { ...prScope(wf, flow, []), run: { issues: [], local_merge: null } });
    assert.equal(text.trim(), '');
  });

  // a note raised in round 1 is not raised again in round 2 (no repeated rounds), yet it still
  // reaches the PR body and the run summary
  const roundsScope = (wf) => {
    const first = reviewOutput(flow.shape, { approved: false, security: [NOTE] });
    const second = reviewOutput(flow.shape, { approved: true, security: [] });
    return scope(wf, flow, {
      inputs: { mode: 'remote', git_platform: 'gh' },
      previous_step: 'verify_change',
      steps: { [flow.step]: { output: second, outputs: [first, second], visits: 2 } },
    });
  };

  for (const id of ['pr_open', 'ci']) {
    test(`#203 ${flow.name}: the ${id} prompt keeps a note raised only in an earlier review round`, () => {
      const wf = load(flow);
      const text = render(String(stepOf(wf, id).prompt || ''), roundsScope(wf));
      assert.match(text, /Security notes/);
      assert.match(text, /CWE-79/);
      assert.ok(text.includes('src/views/profile.js'), 'the note\'s file is named');
    });
  }

  test(`#203 ${flow.name}: the run's security_notes output keeps a note raised only in an earlier review round`, () => {
    const wf = load(flow);
    const def = wf.outputs?.security_notes;
    assert.ok(def, 'outputs.security_notes is declared');
    const text = render(String(def.value), { ...roundsScope(wf), run: { issues: [], local_merge: null } });
    assert.match(text, /CWE-79/);
    assert.ok(text.includes('src/views/profile.js'), 'the note\'s file is named');
  });
}
