// workflows/revert.yaml (#287): undo a merged change, prove the regression gone, reopen the issue. Checked without
// a whole run (the definition, its inputs, its transitions, its rendered prompts). Acceptance tests written before
// the code: the workflow is loaded inside each test.
// Contract assumed by these tests:
// - metadata.name `revert`, category `build`; inputs: task, repo_path, base_branch, issue (the issue whose change is
//   undone), run (or the run whose change is undone), regression (the failing test or scenario the issue gives),
//   test_command.
// - find: an agent step that finds the commit(s) of the issue or run; its output_schema requires `commits` (array).
// - revert: the step that runs `git revert` on them (no history rewrite: no reset --hard, rebase, push --force,
//   commit --amend, filter-branch anywhere but in a "never" line); its output_schema requires `conflicts` (array of
//   the conflicting files). Conflicts go to `resolve_conflicts`, an agent step of the `developer`; none go on.
// - The commit message: `revert: <original subject>` with `This reverts commit <sha>`.
// - Prove: `suite` (`type: suite`) and `regression_check` (an agent step whose prompt has inputs.regression and
//   whose output_schema requires `regression_gone`, boolean); nothing lands (push_main, ci, pr_open) without both.
// - Close the loop: `reopen_issue` reopens inputs.issue with a link to the revert, only after the proof.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..', '..', '..');
const WORKFLOW = path.join(root, 'workflows', 'revert.yaml');
const engine = () => require('../../engine/workflow');
const load = () => engine().loadWorkflow(WORKFLOW);
const stepOf = (wf, id) => {
  const step = wf.steps.find((s) => s.id === id);
  assert.ok(step, `step "${id}" in workflows/revert.yaml`);
  return step;
};
const defaults = (wf) => Object.fromEntries(Object.entries(wf.inputs || {}).map(([k, v]) => [k, v?.default]));
const REGRESSION = 'packages/engine/test/queue-287.test.js > drops the last item of an empty queue';
const inputsOf = (wf, extra = {}) => ({
  ...defaults(wf), task: 'Revert #250: it broke the queue', repo_path: '/repos/demo', base_branch: 'main',
  issue: '#250', run: '20261201-101010-abcd1234', regression: REGRESSION, ...extra,
});
const findOutput = { commits: [{ sha: '1a2b3c4d5e6f', subject: 'feat(queue): drop finished items (#250)' }], issue: '#250', summary: 'one commit' };
const revertOutput = (conflicts) => ({ branch: 'revert-250', conflicts, reverted: ['1a2b3c4d5e6f'], summary: 'reverted' });
const scopeOf = (inputs, { output = {}, vars = {}, choice = null, steps = {}, previous = null } = {}) => ({
  inputs, vars, output, choice, approved: choice === true, rejected: choice === false, steps,
  worktree_dir: '', run_dir: '/runs/run-287', run_id: 'run-287', run_branch: 'run/run-287', previous_step: previous,
  trail: [], no_test_command: false,
});
// the transition the engine takes for this scope (first `when` that holds)
function take(step, scope) {
  const { evalExpr } = engine();
  for (const tr of step.transitions || []) {
    let ok = false;
    try { ok = !tr.when || !!evalExpr(String(tr.when), scope); } catch { ok = false; }
    if (ok) return tr.goto;
  }
  return null;
}
const targets = (step) => [
  ...(step.transitions || []).flatMap((tr) => [tr.goto, tr.on_error, tr.on_exhausted]),
  step.on_error, step.on_exhausted,
].filter((id) => typeof id === 'string');
function reachable(wf, from, avoid = new Set()) {
  const byId = new Map(wf.steps.map((s) => [s.id, s]));
  const seen = new Set();
  const todo = [from];
  while (todo.length) {
    const id = todo.pop();
    if (seen.has(id) || avoid.has(id) || !byId.has(id)) continue;
    seen.add(id);
    todo.push(...targets(byId.get(id)));
  }
  return seen;
}
const LANDING = ['push_main', 'ci', 'pr_open'];
const landingOf = (wf) => LANDING.filter((id) => wf.steps.some((s) => s.id === id));
const renderPrompt = (wf, id, scope) => engine().render(String(stepOf(wf, id).prompt || stepOf(wf, id).message || ''), scope);
const baseSteps = (conflicts = []) => ({
  find: { output: findOutput, visits: 1 },
  revert: { output: revertOutput(conflicts), visits: 1 },
});

test('#287 workflows/revert.yaml loads and validates with the project\'s loader', () => {
  assert.equal(fs.existsSync(WORKFLOW), true, 'workflows/revert.yaml');
  const wf = load();
  assert.equal(wf.metadata.name, 'revert');
  assert.equal(wf.metadata.category, 'build');
  assert.ok(wf.steps.length > 0);
});

test('#287 inputs: the issue or run to undo, the regression that motivated it, the repository and the test command', () => {
  const { inputs } = load();
  for (const name of ['task', 'repo_path', 'base_branch', 'issue', 'run', 'regression', 'test_command']) {
    assert.ok(inputs[name], `input "${name}"`);
  }
});

test('#287 find: an agent step finds the commit(s) of the issue or run it names', () => {
  const wf = load();
  const find = stepOf(wf, 'find');
  assert.ok(find.agent && wf.agents[find.agent], 'find is an agent step');
  assert.ok((find.output_schema?.required || []).includes('commits'), 'find returns the commits');
  const prompt = renderPrompt(wf, 'find', scopeOf(inputsOf(wf)));
  assert.ok(prompt.includes('#250'), 'the prompt names the issue');
  assert.ok(prompt.includes('20261201-101010-abcd1234'), 'the prompt names the run');
});

test('#287 revert: git revert, never a history rewrite', () => {
  const wf = load();
  const revert = stepOf(wf, 'revert');
  assert.match(JSON.stringify(revert), /git revert/, 'the revert step uses git revert');
  assert.ok(reachable(wf, 'find').has('revert'), 'find leads to revert');
  const text = fs.readFileSync(WORKFLOW, 'utf8');
  const rewrites = text.split('\n')
    .filter((l) => /reset\s+--hard|git\s+rebase|push\s+(-f\b|--force)|commit\s+--amend|filter-branch|filter-repo/.test(l))
    .filter((l) => !/\b(never|not|no)\b/i.test(l));
  assert.deepEqual(rewrites, [], 'no history-rewriting command');
});

test('#287 the commit message: "revert: <original subject>" with "This reverts commit <sha>"', () => {
  const text = JSON.stringify(load());
  assert.match(text, /revert: /, 'the commit subject starts with "revert: "');
  assert.match(text, /This reverts commit/, 'the body says "This reverts commit <sha>"');
});

test('#287 conflict path: a revert with conflicts goes to the developer\'s resolve_conflicts step', () => {
  const wf = load();
  const inputs = inputsOf(wf);
  const conflicts = ['packages/engine/queue.js'];
  assert.ok((stepOf(wf, 'revert').output_schema?.required || []).includes('conflicts'), 'revert returns its conflicts');
  const goto = take(stepOf(wf, 'revert'), scopeOf(inputs, { output: revertOutput(conflicts), steps: baseSteps(conflicts) }));
  assert.equal(goto, 'resolve_conflicts');
  const resolve = stepOf(wf, 'resolve_conflicts');
  assert.equal(resolve.agent, 'developer');
  assert.ok(wf.agents.developer, 'an agent named developer');
  const prompt = renderPrompt(wf, 'resolve_conflicts', scopeOf(inputs, { steps: baseSteps(conflicts), previous: 'revert' }));
  assert.match(prompt, /conflict/i);
  assert.ok(prompt.includes('packages/engine/queue.js'), 'the prompt lists the conflicting files');
});

test('#287 conflict path: the resolved revert still goes through the suite and the regression check', () => {
  const wf = load();
  const after = reachable(wf, 'resolve_conflicts');
  assert.ok(after.has('suite'), 'resolve_conflicts leads to the suite');
  assert.ok(after.has('regression_check'), 'resolve_conflicts leads to the regression check');
  for (const check of ['suite', 'regression_check']) {
    const without = reachable(wf, 'resolve_conflicts', new Set([check]));
    assert.deepEqual(landingOf(wf).filter((id) => without.has(id)), [], `resolve_conflicts lands without ${check}`);
  }
});

test('#287 a revert without conflicts goes on, never to resolve_conflicts', () => {
  const wf = load();
  const goto = take(stepOf(wf, 'revert'), scopeOf(inputsOf(wf), { output: revertOutput([]), steps: baseSteps([]) }));
  assert.ok(goto, 'a transition holds');
  assert.notEqual(goto, 'resolve_conflicts');
});

test('#287 prove: the full suite and the regression check, with the regression the issue gives', () => {
  const wf = load();
  assert.equal(stepOf(wf, 'suite').type, 'suite');
  const check = stepOf(wf, 'regression_check');
  assert.ok(check.agent && wf.agents[check.agent], 'regression_check is an agent step');
  assert.ok((check.output_schema?.required || []).includes('regression_gone'), 'it says whether the regression is gone');
  assert.equal(check.output_schema.properties.regression_gone.type, 'boolean');
  const prompt = renderPrompt(wf, 'regression_check', scopeOf(inputsOf(wf), { steps: baseSteps(), previous: 'suite' }));
  assert.ok(prompt.includes(REGRESSION), 'the prompt has the regression to prove gone');
});

test('#287 nothing lands without the suite and the regression check', () => {
  const wf = load();
  const landing = landingOf(wf);
  assert.ok(landing.length >= 1, `landing steps: ${landing.join(', ')}`);
  const all = reachable(wf, 'find');
  for (const id of landing) assert.ok(all.has(id), `find can reach ${id}`);
  for (const check of ['suite', 'regression_check']) {
    const without = reachable(wf, 'find', new Set([check]));
    assert.deepEqual(landing.filter((id) => without.has(id)), [], `a path from find lands without ${check}`);
  }
});

test('#287 a regression still there never lands nor reopens the issue', () => {
  const wf = load();
  const still = { regression_gone: false, evidence: 'still fails: expected 0, got -1', summary: 'still there' };
  const steps = { ...baseSteps(), regression_check: { output: still, visits: 1 } };
  const goto = take(stepOf(wf, 'regression_check'), scopeOf(inputsOf(wf), { output: still, steps }));
  assert.ok(goto, 'a transition holds');
  assert.equal([...LANDING, 'reopen_issue'].includes(goto), false, `goes to ${goto}`);
  const gone = { regression_gone: true, evidence: 'passes now', summary: 'gone' };
  const ok = take(stepOf(wf, 'regression_check'), scopeOf(inputsOf(wf), { output: gone, steps: { ...steps, regression_check: { output: gone, visits: 1 } } }));
  assert.ok(ok, 'a transition holds when the regression is gone');
  assert.notEqual(ok, goto, 'gone and still there take different ways');
});

// ---- review round: the PR body of a reopened issue, the regression from the issue, the owner's notes ----

const transitionOf = (step, scope) => {
  const { evalExpr } = engine();
  return (step.transitions || []).find((tr) => {
    try { return !tr.when || !!evalExpr(String(tr.when), scope); } catch { return false; }
  }) || null;
};
const remoteInputs = (wf, extra = {}) => inputsOf(wf, { mode: 'remote', git_platform: 'gh', ...extra });

for (const id of ['pr_open', 'ci']) {
  test(`#287 ${id}: the pull request of a revert whose issue stays open says Refs #<n>, never Closes`, () => {
    const wf = load();
    for (const ci of ['pr+release', 'release']) {
      const scope = scopeOf(remoteInputs(wf, { ci }), { vars: { issue_stays_open: 'yes' }, steps: baseSteps() });
      const prompt = renderPrompt(wf, id, scope);
      assert.match(prompt, /Refs #<number>/, `ci ${ci}`);
      assert.doesNotMatch(prompt, /Closes #<number>/, `ci ${ci}`);
    }
  });

  test(`#287 ${id}: without issue_stays_open the shared PR fragment still closes the issue (fix.yaml)`, () => {
    const fix = engine().loadWorkflow(path.join(root, 'workflows', 'fix.yaml'));
    const inputs = { ...defaults(fix), task: 'Fix the queue', repo_path: '/repos/demo', base_branch: 'main', issue: '#250', mode: 'remote' };
    const prompt = renderPrompt(fix, id, scopeOf(inputs, { steps: { develop: { output: { branch: 'fix-250', summary: 'fixed' }, visits: 1 } } }));
    assert.match(prompt, /Closes #<number>/);
    assert.doesNotMatch(prompt, /Refs #<number>/);
  });
}

test('#287 reopen_issue: the remote landings mark the issue as staying open, the local one does not', () => {
  const wf = load();
  const reopen = stepOf(wf, 'reopen_issue');
  const out = { reopened: true, link: 'https://github.com/o/r/issues/250#issuecomment-1', summary: 'reopened' };
  for (const [mode, ci] of [['remote', 'pr+release'], ['remote', 'release'], ['fork', 'pr+release']]) {
    const tr = transitionOf(reopen, scopeOf(inputsOf(wf, { mode, ci }), { output: out, steps: baseSteps() }));
    assert.ok(tr, `${mode}/${ci}: a transition holds`);
    assert.equal(tr.set?.issue_stays_open, 'yes', `${mode}/${ci} -> ${tr.goto}`);
  }
  const local = transitionOf(reopen, scopeOf(inputsOf(wf, { mode: 'local' }), { output: out, steps: baseSteps() }));
  assert.ok(local, 'local: a transition holds');
  assert.equal(local.set?.issue_stays_open, undefined, `local -> ${local.goto}`);
});

test('#287 regression_check: with no regression input it checks the one find quoted from the issue', () => {
  const wf = load();
  const fromIssue = 'test/queue.test.js > keeps the last item';
  const steps = { ...baseSteps(), find: { output: { ...findOutput, regression: fromIssue }, visits: 1 } };
  const prompt = renderPrompt(wf, 'regression_check', scopeOf(inputsOf(wf, { regression: '' }), { steps, previous: 'suite' }));
  const quoted = prompt.match(/<regression>([\s\S]*?)<\/regression>/);
  assert.ok(quoted, 'the regression is quoted between <regression> tags');
  assert.equal(quoted[1].trim(), fromIssue);
});

test('#287 regression_check: the run\'s regression input wins over the one find quoted', () => {
  const wf = load();
  const steps = { ...baseSteps(), find: { output: { ...findOutput, regression: 'something else' }, visits: 1 } };
  const prompt = renderPrompt(wf, 'regression_check', scopeOf(inputsOf(wf), { steps, previous: 'suite' }));
  const quoted = prompt.match(/<regression>([\s\S]*?)<\/regression>/);
  assert.ok(quoted, 'quoted');
  assert.equal(quoted[1].trim(), REGRESSION);
});

test('#287 regression_check: with no regression anywhere it says none was named, never an empty quote', () => {
  const wf = load();
  const prompt = renderPrompt(wf, 'regression_check', scopeOf(inputsOf(wf, { regression: '' }), { steps: baseSteps(), previous: 'suite' }));
  assert.doesNotMatch(prompt, /<regression>/);
  assert.match(prompt, /names the regression/i);
  assert.match(prompt, /regression_gone/);
});

test('#287 find: the owner\'s note at nothing_found reaches the next search', () => {
  const wf = load();
  const note = 'It landed as 9f9f9f9 on main.';
  const steps = { find: { output: { commits: [], summary: 'none found' }, visits: 1 }, nothing_found: { output: { feedback: note }, visits: 1 } };
  const prompt = renderPrompt(wf, 'find', scopeOf(inputsOf(wf), { steps, previous: 'nothing_found', choice: true }));
  assert.ok(prompt.includes(note), 'the note is in the prompt');
  const first = renderPrompt(wf, 'find', scopeOf(inputsOf(wf), { steps: {} }));
  assert.equal(first.includes(note), false, 'not on the first search');
});

test('#287 find: after regression_failed it gets the evidence, the owner\'s note and the commits already reverted', () => {
  const wf = load();
  const note = 'There is a follow-up fix in #251.';
  const steps = {
    ...baseSteps(),
    regression_check: { output: { regression_gone: false, evidence: 'still fails: expected 0, got -1', summary: 'still' }, visits: 1 },
    regression_failed: { output: { feedback: note }, visits: 1 },
  };
  const prompt = renderPrompt(wf, 'find', scopeOf(inputsOf(wf), { steps, previous: 'regression_failed', choice: true }));
  assert.ok(prompt.includes(note), 'the note');
  assert.ok(prompt.includes('still fails: expected 0, got -1'), 'the evidence');
  assert.ok(prompt.includes('1a2b3c4d5e6f'), 'the commits of the first round');
});

test('#287 nothing_found and regression_failed: approving looks again (find), rejecting stops the run', () => {
  const wf = load();
  for (const id of ['nothing_found', 'regression_failed']) {
    const gate = stepOf(wf, id);
    assert.equal(gate.type, 'human_approval');
    assert.ok(gate.feedback, `${id} takes a note`);
    assert.equal(take(gate, scopeOf(inputsOf(wf), { choice: true, steps: baseSteps() })), 'find', `${id} approved`);
    assert.equal(take(gate, scopeOf(inputsOf(wf), { choice: false, steps: baseSteps() })), 'end', `${id} rejected`);
  }
});

test('#287 find: no commit found stops at nothing_found, never at revert', () => {
  const wf = load();
  const goto = take(stepOf(wf, 'find'), scopeOf(inputsOf(wf), { output: { commits: [], summary: 'none' } }));
  assert.equal(goto, 'nothing_found');
});

test('#287 revert: a commit the branch already reverted is skipped (a second round)', () => {
  const wf = load();
  const prompt = renderPrompt(wf, 'revert', scopeOf(inputsOf(wf), { steps: baseSteps() }));
  assert.match(prompt, /skip/i);
  assert.match(prompt, /already reverted/i);
  assert.ok(prompt.includes('1a2b3c4d5e6f'), 'the commit to revert');
  assert.doesNotMatch(prompt, /^\s*Closes #/m, 'no Closes line in the revert commit');
});

test('#287 close the loop: the reverted issue is reopened with a link, only after the proof', () => {
  const wf = load();
  const reopen = stepOf(wf, 'reopen_issue');
  const text = renderPrompt(wf, 'reopen_issue', scopeOf(inputsOf(wf), { steps: baseSteps() }));
  assert.match(JSON.stringify(reopen) + text, /reopen/i);
  assert.ok(text.includes('#250'), 'it names the reverted issue');
  assert.match(text, /link/i, 'it links the revert');
  assert.ok(reachable(wf, 'find').has('reopen_issue'), 'the run reaches reopen_issue');
  for (const check of ['suite', 'regression_check']) {
    assert.equal(reachable(wf, 'find', new Set([check])).has('reopen_issue'), false, `reopens before ${check}`);
  }
});
