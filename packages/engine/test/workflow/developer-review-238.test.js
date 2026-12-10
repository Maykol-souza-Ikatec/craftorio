// #238 (acceptance tests, written before the code): the developer reviews its own change against the
// issue before code_review (the owner's decision of 2026-12-02, reversing #303). Develop's answer
// carries a requirement → evidence table (`requirements: [{ criterion, evidence: "file:line" | null,
// left_out_reason }]`) and the Warm Up's reuse list answered (`reuse: [{ item, used, why_not }]`). A
// row with no evidence and no reason goes back to develop once per round, by a transition (no extra
// model call), like left_out; a complete table goes on to code_review. In a fix round develop answers
// "same pattern elsewhere?" for each review finding, and the code reviewer receives the table to
// verify it. Checked on the loaded bundled Feature workflow (no run): #306, it is what the local and the
// remote AI Development heroes became (input mode), and their copies in .craftorio/workflows/ are gone.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadWorkflow, evalExpr, render, validateSchema } = require('../../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FILES = [path.join(ROOT, 'workflows', 'feature.yaml')];

const stepOf = (wf, id) => wf.steps.find((s) => s.id === id);
const DEFAULTS = (wf) => Object.fromEntries(Object.entries(wf.inputs || {}).filter(([, v]) => v && typeof v === 'object' && 'default' in v).map(([k, v]) => [k, v.default]));

const COMPLETE_REQUIREMENTS = [
  { criterion: 'The run stops at the gate when a guard fails', evidence: 'packages/engine/engine/run/guards.js:42', left_out_reason: '' },
  { criterion: 'The gate shows the failing guard', evidence: null, left_out_reason: 'Needs a renderer change, out of scope (follow-up)' },
];
const COMPLETE_REUSE = [
  { item: 'shellArg', used: true, why_not: '' },
  { item: 'PROVIDERS', used: false, why_not: 'The change needs no provider lookup' },
];

const developOutput = (extra = {}) => ({
  committed: true, branch: 'feat', summary: 'Did it.', test_notes: 't', left_out: [], issues: [],
  files_changed: ['packages/engine/engine/run/guards.js'], screenshots: [], commit_sha: 'def5678',
  requirements: COMPLETE_REQUIREMENTS, reuse: COMPLETE_REUSE,
  ...extra,
});

// the run's state when develop finishes a committed turn (no UI, no check command, no expected docs)
function developScope(wf, output, { vars = {}, previous_step = 'red_check', steps = {} } = {}) {
  return {
    inputs: { ...DEFAULTS(wf), mode: 'auto', screenshots: 'changed', issues: [], check_command: '', base_branch: 'main', task: 'Guards fail the step', ui_folders: [] },
    vars, worktree_dir: '', previous_step,
    steps: { ...steps, develop: { output, outputs: [output] } },
    output,
  };
}

// the first transition of a step whose `when` holds (the engine's order); a route to the secret scan
// or the dependency check is followed to where a pass sends it (vars.after_scan)
// #306: feature.yaml also passes through its commit check (#279) on the way to the dependency check
const PASS_THROUGH = ['commit_check', 'dependency_check', 'secret_scan'];
function firstTransition(wf, step, scope) {
  return (step.transitions || []).find((x) => x.when === undefined || evalExpr(x.when, scope)) || null;
}
function firstGoto(wf, step, scope) {
  const tr = firstTransition(wf, step, scope);
  if (!tr || !PASS_THROUGH.includes(tr.goto)) return tr && tr.goto;
  return firstGoto(wf, stepOf(wf, tr.goto), { ...scope, vars: { ...scope.vars, ...(tr.set || {}) }, output: { status: 'pass' } });
}
// the vars after a transition's `set:` (its values are templates rendered in the step's scope)
function applySet(tr, scope) {
  const vars = { ...scope.vars };
  for (const [k, v] of Object.entries((tr && tr.set) || {})) vars[k] = typeof v === 'string' ? render(v, scope).trim() : v;
  return vars;
}

const INCOMPLETE_ROWS = [
  ['evidence null and no reason', { criterion: 'The gate shows the failing guard', evidence: null, left_out_reason: '' }],
  ['empty evidence and empty reason', { criterion: 'The gate shows the failing guard', evidence: '', left_out_reason: '' }],
  ['no evidence and no reason keys', { criterion: 'The gate shows the failing guard' }],
];

const REVIEW = {
  verdict: 'changes_requested',
  findings: [{ severity: 'major', file: 'packages/engine/engine/run/guards.js', line: 51, axis: 'correctness', message: 'L-n keys are compared with numbers in readGuard' }],
};

function fixRoundPrompt(wf) {
  return render(stepOf(wf, 'develop').prompt, {
    agent: 'developer', run_dir: 'C:/runs/r1', previous_step: 'code_review', test_map: 'C:/runs/r1/test-map.md',
    inputs: { ...DEFAULTS(wf), task: 'Guards fail the step', base_branch: 'main', issues: [], screenshots: 'changed', mode: 'auto' },
    vars: {}, loop: { iteration: 1 },
    steps: {
      acceptance_tests: { output: { branch: 'feat', tests_added: ['packages/engine/test/x.test.js'], committed: true, commit: 'abc1234', criteria: [], affected_tests: [] } },
      develop: { output: developOutput() },
      code_review: { output: { results: { reviewer: REVIEW } } },
    },
  });
}

function firstTurnPrompt(wf) {
  return render(stepOf(wf, 'develop').prompt, {
    agent: 'developer', run_dir: 'C:/runs/r1', previous_step: 'red_check', test_map: 'C:/runs/r1/test-map.md',
    inputs: { ...DEFAULTS(wf), task: 'Guards fail the step', base_branch: 'main', issues: [], screenshots: 'changed', mode: 'auto' },
    vars: {},
    steps: {
      acceptance_tests: { output: { branch: 'feat', tests_added: ['packages/engine/test/x.test.js'], committed: true, commit: 'abc1234', criteria: [], affected_tests: [] } },
      red_check: { output: { status: 'fail', message: 'The acceptance tests fail.', affected_tests: [] } },
      warm_up: { output: { map: '## Issue\n- guards.js:42', files: ['packages/engine/engine/run/guards.js'], reuse: [{ name: 'shellArg', path: 'packages/engine/engine/run/shell.js', line: 10, what: 'quotes one argument' }] } },
    },
  });
}

function reviewerPrompt(wf, develop) {
  return render(stepOf(wf, 'code_review').prompt, {
    agent: 'reviewer', run_dir: 'C:/runs/r1', previous_step: 'develop', test_map: 'C:/runs/r1/test-map.md',
    inputs: { ...DEFAULTS(wf), task: 'Guards fail the step', base_branch: 'main', issues: [], screenshots: 'changed', mode: 'auto' },
    vars: {},
    steps: {
      acceptance_tests: { output: { branch: 'feat', tests_added: ['packages/engine/test/x.test.js'], committed: true, commit: 'abc1234', criteria: [], affected_tests: [] } },
      develop: { output: develop },
    },
  });
}

for (const file of FILES) {
  const name = path.basename(file, '.yaml');

  test(`#238 ${name}: develop's answer requires the requirement → evidence table and the reuse answers`, () => {
    const schema = stepOf(loadWorkflow(file), 'develop').output_schema;
    for (const k of ['requirements', 'reuse']) assert.ok((schema.required || []).includes(k), `${k} is required`);
    const req = schema.properties.requirements;
    assert.equal(req.type, 'array');
    for (const k of ['criterion', 'evidence', 'left_out_reason']) assert.ok(req.items?.properties?.[k], `a requirement row has ${k}`);
    const reuse = schema.properties.reuse;
    assert.equal(reuse.type, 'array');
    for (const k of ['item', 'used', 'why_not']) assert.ok(reuse.items?.properties?.[k], `a reuse row has ${k}`);
  });

  test(`#238 ${name}: a table with file:line evidence, a null evidence with a reason and an empty reuse list is valid`, () => {
    const schema = stepOf(loadWorkflow(file), 'develop').output_schema;
    assert.deepEqual(validateSchema(developOutput(), schema), []);
    assert.deepEqual(validateSchema(developOutput({ reuse: [] }), schema), [], 'no reuse list from the Warm Up: an empty reuse table');
  });

  test(`#238 ${name}: an answer without the requirements table is refused by the schema`, () => {
    const schema = stepOf(loadWorkflow(file), 'develop').output_schema;
    const { requirements: _r, ...noTable } = developOutput();
    assert.ok(validateSchema(noTable, schema).length > 0);
  });

  test(`#238 ${name}: a complete table goes on to code_review`, () => {
    const wf = loadWorkflow(file);
    assert.equal(firstGoto(wf, stepOf(wf, 'develop'), developScope(wf, developOutput())), 'code_review');
  });

  for (const [label, row] of INCOMPLETE_ROWS) {
    test(`#238 ${name}: a requirement row with ${label} goes back to develop, with no model call`, () => {
      const wf = loadWorkflow(file);
      const output = developOutput({ requirements: [COMPLETE_REQUIREMENTS[0], row] });
      const tr = firstTransition(wf, stepOf(wf, 'develop'), developScope(wf, output));
      assert.ok(tr, 'a transition is taken');
      assert.equal(tr.goto, 'develop');
      assert.equal(tr.delegate, undefined, 'no extra agent turn (delegate) on the way back');
    });
  }

  test(`#238 ${name}: a reuse item not used and with no why_not goes back to develop`, () => {
    const wf = loadWorkflow(file);
    const output = developOutput({ reuse: [COMPLETE_REUSE[0], { item: 'PROVIDERS', used: false, why_not: '' }] });
    assert.equal(firstGoto(wf, stepOf(wf, 'develop'), developScope(wf, output)), 'develop');
  });

  test(`#238 ${name}: an incomplete table goes back to develop only once per round, then again on the next review round`, () => {
    const wf = loadWorkflow(file);
    const develop = stepOf(wf, 'develop');
    const incomplete = developOutput({ requirements: [COMPLETE_REQUIREMENTS[0], INCOMPLETE_ROWS[0][1]] });

    // round 1, first answer: back to develop
    const s1 = developScope(wf, incomplete);
    const tr1 = firstTransition(wf, develop, s1);
    assert.equal(tr1 && tr1.goto, 'develop');

    // round 1, second answer still incomplete: not back to develop again
    const s2 = developScope(wf, incomplete, { vars: applySet(tr1, s1), previous_step: 'develop' });
    assert.notEqual(firstGoto(wf, develop, s2), 'develop', 'the same round does not send it back twice');

    // the review asks for changes: a new round
    const reviewOutput = { results: { reviewer: REVIEW } };
    const rs = { ...s2, previous_step: 'dependency_check', output: reviewOutput, steps: { ...s2.steps, code_review: { output: reviewOutput } } };
    const back = firstTransition(wf, stepOf(wf, 'code_review'), rs);
    assert.equal(back && back.goto, 'develop', 'changes_requested goes back to develop');

    // round 2, an incomplete answer: back to develop once more
    const s3 = developScope(wf, incomplete, { vars: applySet(back, rs), previous_step: 'code_review', steps: { code_review: { output: reviewOutput } } });
    assert.equal(firstGoto(wf, develop, s3), 'develop', 'a new round sends an incomplete table back again');
  });

  test(`#238 ${name}: develop's first turn asks it to review its diff against the issue before handing off`, () => {
    const prompt = firstTurnPrompt(loadWorkflow(file));
    assert.match(prompt, /acceptance criteri/i, 'every acceptance criterion');
    assert.match(prompt, /\brequirements\b/, 'the requirements table');
    assert.match(prompt, /file:line/, 'evidence as file:line');
    assert.match(prompt, /left_out_reason/);
    assert.match(prompt, /why_not/, 'the reuse table');
    // #306: the hero copies also asked here for the other places reading the same data; feature.yaml asks
    // it in the fix round only (next test), keeping the first develop prompt within its bound (#418)
  });

  test(`#238 ${name}: a fix round asks "same pattern elsewhere?" for each review finding`, () => {
    const wf = loadWorkflow(file);
    const prompt = fixRoundPrompt(wf);
    assert.match(prompt, /same pattern elsewhere/i);
    assert.match(prompt, /same data/i, 'the other places reading the same data');
    assert.ok(prompt.includes('L-n keys are compared with numbers'), 'the finding is shown');
    assert.doesNotMatch(firstTurnPrompt(wf), /same pattern elsewhere/i, 'not asked on the first turn (no finding yet)');
  });

  test(`#238 ${name}: develop's answer has a place for the sibling check of each finding (the places checked)`, () => {
    const schema = stepOf(loadWorkflow(file), 'develop').output_schema;
    const key = Object.keys(schema.properties).find((k) => /sibling/i.test(k));
    assert.ok(key, `develop's output declares a sibling check (${Object.keys(schema.properties).join(', ')})`);
    const prop = schema.properties[key];
    assert.equal(prop.type, 'array');
    // #306: feature.yaml's rows are lines (the hero copies had { finding, places_checked } objects): its
    // fix-round prompt asks for one line per finding, the places checked
    assert.equal(prop.items?.type, 'string');
    assert.match(fixRoundPrompt(loadWorkflow(file)), new RegExp(`${key}\`? \\(one line\\s+per finding: the places you checked\\)`, 'i'));
    assert.ok(!(schema.required || []).includes(key), 'only a fix round answers it');
  });

  test(`#238 ${name}: the code reviewer receives the table and is asked to verify it`, () => {
    const prompt = reviewerPrompt(loadWorkflow(file), developOutput());
    assert.ok(prompt.includes('The run stops at the gate when a guard fails'), 'the criterion');
    assert.ok(prompt.includes('packages/engine/engine/run/guards.js:42'), 'its evidence');
    assert.ok(prompt.includes('Needs a renderer change, out of scope (follow-up)'), 'the left_out_reason');
    assert.ok(prompt.includes('The change needs no provider lookup'), 'a reuse why_not');
    assert.match(prompt, /verif/i);
  });

  test(`#238 ${name}: the reviewer's prompt still renders for an answer without the table`, () => {
    const { requirements: _r, reuse: _u, ...old } = developOutput();
    const prompt = reviewerPrompt(loadWorkflow(file), old);
    assert.ok(!prompt.includes('guards.js:42'));
  });
}

// after the review (round 1): the routes of the answer that completes the table, the null reasons
// of a complete row, and the Warm Up's reuse list on later turns
const WARM = { map: '## Issue\n- guards.js:42', files: ['packages/engine/engine/run/guards.js'], reuse: [{ name: 'shellArg', path: 'packages/engine/engine/run/shell.js', line: 10, what: 'quotes one argument for a POSIX shell' }] };
const SCREEN = { name: '238-gate-default', caption: 'The gate', args: ['--view', 'gate'] };
const countOf = (text, s) => text.split(s).length - 1;

for (const file of FILES) {
  const name = path.basename(file, '.yaml');

  test(`#238 ${name}: after the table's way back, a committed answer with UI screens goes on to the screenshots`, () => {
    const wf = loadWorkflow(file);
    const output = developOutput({ files_changed: ['packages/ui-kit/gate.js'], screenshots: [SCREEN] });
    const scope = developScope(wf, output, { vars: { table_returned: 'yes' }, previous_step: 'develop' });
    scope.inputs.ui_folders = ['packages/ui-kit/'];
    assert.equal(firstGoto(wf, stepOf(wf, 'develop'), scope), 'developer_screenshots');
  });

  test(`#238 ${name}: after the table's way back, a committed answer with E2E scenarios written first goes to testid_check`, () => {
    const wf = loadWorkflow(file);
    const output = developOutput({ files_changed: ['packages/ui-kit/gate.js'], screenshots: [SCREEN] });
    const acceptance = { branch: 'feat', tests_added: ['features/gate.feature'], committed: true, e2e_scope: 'scenarios' };
    const scope = developScope(wf, output, { vars: { table_returned: 'yes' }, previous_step: 'develop', steps: { acceptance_tests: { output: acceptance } } });
    scope.inputs.e2e_tests = 'write_and_run';
    assert.equal(firstGoto(wf, stepOf(wf, 'develop'), scope), 'testid_check');
  });

  test(`#238 ${name}: a row with evidence and a null left_out_reason, and a used reuse item with a null why_not, are valid`, () => {
    const wf = loadWorkflow(file);
    const schema = stepOf(wf, 'develop').output_schema;
    const output = developOutput({
      requirements: [{ criterion: 'The run stops at the gate', evidence: 'packages/engine/engine/run/guards.js:42', left_out_reason: null }],
      reuse: [{ item: 'shellArg', used: true, why_not: null }],
    });
    assert.deepEqual(validateSchema(output, schema), []);
    assert.equal(firstGoto(wf, stepOf(wf, 'develop'), developScope(wf, output)), 'code_review', 'a complete table, not sent back');
  });

  test(`#238 ${name}: a fix round's prompt lists the Warm Up's reuse items, the first turn lists them once`, () => {
    const wf = loadWorkflow(file);
    const base = {
      agent: 'developer', run_dir: 'C:/runs/r1', test_map: 'C:/runs/r1/test-map.md',
      inputs: { ...DEFAULTS(wf), task: 'Guards fail the step', base_branch: 'main', issues: [], screenshots: 'changed', mode: 'auto' },
      vars: {},
    };
    const acceptance = { output: { branch: 'feat', tests_added: ['packages/engine/test/x.test.js'], committed: true, commit: 'abc1234', criteria: [], affected_tests: [] } };
    const fix = render(stepOf(wf, 'develop').prompt, {
      ...base, previous_step: 'code_review', loop: { iteration: 1 },
      steps: { acceptance_tests: acceptance, warm_up: { output: WARM }, develop: { output: developOutput() }, code_review: { output: { results: { reviewer: REVIEW } } } },
    });
    assert.ok(fix.includes('shellArg'), 'the fix round names the reuse item');
    assert.match(fix, /same pattern elsewhere/i);
    const first = render(stepOf(wf, 'develop').prompt, {
      ...base, previous_step: 'red_check',
      steps: { acceptance_tests: acceptance, warm_up: { output: WARM }, red_check: { output: { status: 'fail', message: 'The acceptance tests fail.', affected_tests: [] } } },
    });
    assert.equal(countOf(first, 'quotes one argument for a POSIX shell'), 1, 'the first turn lists the reuse item once');
  });
}

test('#238: docs/agents/decisions.md records the developer review before code_review, replacing #303', () => {
  const text = fs.readFileSync(path.join(ROOT, 'docs', 'agents', 'decisions.md'), 'utf8');
  const entry = text.split('\n').find((l) => /#238\b/.test(l));
  assert.ok(entry, 'an entry names #238');
  assert.match(entry, /#303\b/, 'it names the decision it replaces');
});
