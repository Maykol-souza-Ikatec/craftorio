// workflows/security.yaml (#159): the Security workflow, checked without a whole run (the definition, its
// inputs, its branches per kind, its gates, its final check, its mode). Whole mock runs are in
// slow/security-{dependency,major,secret}-159.slow.test.js. Acceptance tests written before the code: the
// workflow is loaded inside each test.
// Contract assumed by these tests:
// - inputs: task, repo_path, mode (as fix.yaml: local | remote | fork), the finding's data (tool, kind:
//   dependency | code | secret | malicious, package, fixed_version, rule, file, group, major: boolean,
//   findings: array of finding ids), the models (dependency_model: Sonnet, code_model: Opus, review_model: Opus).
// - the first steps route by kind (transitions over `inputs.kind` / `inputs.major`) to one step per branch:
//   fix_dependency (dependency, no major), try_major (dependency, major upgrade, on its own branch),
//   fix_code, fix_secret, remove_malicious.
// - gates (human_approval): major_gate (choices take_major and accept_risk; changelog and failing tests),
//   rotation_gate (revoke / rotate), history_gate (git filter-repo, distinct from rotation_gate; choice
//   `rewrite`); rewrite_history runs only after history_gate's `rewrite`.
// - final_check: `type: security_rerun` (the finding's tool plus npm-audit and osv-scanner); a fail goes back
//   to the kind's fixer, then to a human gate once the returns are used up.
// - code_review on the review_model; outputs.patch_release (the suggested patch release).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow, evalExpr, render } = require('../../engine/workflow');

const root = path.join(__dirname, '..', '..', '..', '..');
const WORKFLOW = path.join(root, 'workflows', 'security.yaml');
const load = () => loadWorkflow(WORKFLOW);
const stepOf = (wf, id) => {
  const step = wf.steps.find((s) => s.id === id);
  assert.ok(step, `step "${id}" in workflows/security.yaml`);
  return step;
};
const BRANCHES = { dependency: 'fix_dependency', major: 'try_major', code: 'fix_code', secret: 'fix_secret', malicious: 'remove_malicious' };
const FIXERS = new Set(Object.values(BRANCHES));
const defaults = (wf) => Object.fromEntries(Object.entries(wf.inputs || {}).map(([k, v]) => [k, v?.default]));
const inputsFor = (wf, kind) => ({
  ...defaults(wf), task: 'Fix the finding', repo_path: '/repos/demo', base_branch: 'main',
  kind: kind === 'major' ? 'dependency' : kind, major: kind === 'major',
  tool: kind === 'secret' ? 'gitleaks' : kind === 'code' ? 'platform-alerts' : 'npm-audit',
  package: kind === 'major' ? 'cookie' : 'lodash', fixed_version: kind === 'major' ? '0.7.0' : '4.17.21',
  rule: kind === 'code' ? 'js/path-injection' : '', file: kind === 'secret' ? 'config/payments.js' : kind === 'code' ? 'src/files.js' : '',
  group: 'upgrade:lodash@4.17.21', findings: ['0123456789abcdef'],
});
const scopeOf = (wf, inputs, { output = {}, vars = {}, choice = null, steps = {} } = {}) => ({
  inputs, vars, output, choice, approved: choice === true, rejected: choice === false, steps,
  worktree_dir: '', run_dir: '/runs/run-159', run_id: 'run-159', previous_step: null, trail: [], no_test_command: false,
});
// the transition the engine takes for this scope (first `when` that holds), with its `set` applied
function take(step, scope) {
  for (const tr of step.transitions || []) {
    let ok = false;
    try { ok = !tr.when || !!evalExpr(String(tr.when), scope); } catch { ok = false; }
    if (!ok) continue;
    const vars = { ...scope.vars };
    for (const [k, v] of Object.entries(tr.set || {})) vars[k] = typeof v === 'string' ? render(v, scope) : v;
    return { goto: tr.goto, vars, transition: tr };
  }
  return { goto: null, vars: scope.vars, transition: null };
}
// every step id a step can lead to, whatever its conditions
const targets = (step) => [
  ...(step.transitions || []).flatMap((tr) => [tr.goto, tr.on_error, tr.on_exhausted]),
  step.on_error, step.on_exhausted,
].filter((id) => typeof id === 'string');
function reachable(wf, from) {
  const byId = new Map(wf.steps.map((s) => [s.id, s]));
  const seen = new Set();
  const todo = [from];
  while (todo.length) {
    const id = todo.pop();
    if (seen.has(id) || !byId.has(id)) continue;
    seen.add(id);
    todo.push(...targets(byId.get(id)));
  }
  return seen;
}
// from the first step, following the routing transitions (no step output yet) until a branch's fixer
function branchOf(wf, kind) {
  const inputs = inputsFor(wf, kind);
  let step = wf.steps[0];
  for (let hop = 0; hop < 6 && step; hop++) {
    if (FIXERS.has(step.id)) return step.id;
    const { goto } = take(step, scopeOf(wf, inputs));
    step = wf.steps.find((s) => s.id === goto);
  }
  return step?.id || null;
}
const agentOf = (wf, stepId) => wf.agents[stepOf(wf, stepId).agent];
const textOf = (step) => [step.message, step.summary, step.prompt].filter(Boolean).join('\n');

test('#159 workflows/security.yaml loads and validates with the project\'s loader', () => {
  const wf = load();
  assert.equal(wf.metadata.name, 'security');
  assert.ok(wf.steps.length > 0);
});

test('#159 the finding\'s data are run inputs: tool, kind, package, fixed_version, rule, file, group, major, findings', () => {
  const { inputs } = load();
  for (const name of ['task', 'repo_path', 'tool', 'kind', 'package', 'fixed_version', 'rule', 'file', 'group', 'major', 'findings']) {
    assert.ok(inputs[name], `input "${name}"`);
  }
  assert.deepEqual([...inputs.kind.enum].sort(), ['code', 'dependency', 'malicious', 'secret']);
  assert.equal(inputs.findings.type, 'array');
});

test('#159 each kind routes to its own branch (a major upgrade to try_major)', () => {
  const wf = load();
  for (const [kind, id] of Object.entries(BRANCHES)) assert.equal(branchOf(wf, kind), id, `kind ${kind}`);
});

test('#159 models: Sonnet for the dependency and malicious-package branches, Opus for code and the review, settable as inputs', () => {
  const wf = load();
  assert.match(String(wf.inputs.dependency_model?.default), /sonnet/i);
  assert.match(String(wf.inputs.code_model?.default), /opus/i);
  assert.match(String(wf.inputs.review_model?.default), /opus/i);
  for (const id of ['fix_dependency', 'try_major', 'remove_malicious']) assert.match(String(agentOf(wf, id).model), /inputs\.dependency_model/, id);
  assert.match(String(agentOf(wf, 'fix_code').model), /inputs\.code_model/);
  assert.match(String(agentOf(wf, 'code_review').model), /inputs\.review_model/);
});

test('#159 the major upgrade stops at a human gate with its changelog and failing tests: take it, or accept the risk', () => {
  const wf = load();
  const gate = stepOf(wf, 'major_gate');
  assert.equal(gate.type, 'human_approval');
  assert.ok(reachable(wf, 'try_major').has('major_gate'), 'try_major leads to major_gate');
  assert.deepEqual(['accept_risk', 'take_major'].filter((id) => !(gate.choices || []).some((c) => c.id === id)), []);
  assert.match(textOf(gate), /changelog/i);
  assert.match(textOf(gate), /fail/i);
});

test('#159 a leaked secret: the rotation gate (revoke, rotate) and a distinct history gate (git filter-repo, its consequences)', () => {
  const wf = load();
  const rotation = stepOf(wf, 'rotation_gate');
  const history = stepOf(wf, 'history_gate');
  assert.equal(rotation.type, 'human_approval');
  assert.equal(history.type, 'human_approval');
  assert.ok(reachable(wf, 'fix_secret').has('rotation_gate'));
  assert.ok(reachable(wf, 'rotation_gate').has('history_gate'));
  assert.match(textOf(rotation), /revoke/i);
  assert.match(textOf(rotation), /rotat/i);
  assert.match(textOf(history), /git filter-repo/);
  assert.match(textOf(history), /re-?clone/i);
  assert.match(textOf(history), /force[- ]push/i);
  assert.doesNotMatch(textOf(rotation), /git filter-repo/, 'the rewrite is not proposed at the rotation gate');
});

test('#159 the history rewrite runs only after the history gate\'s explicit yes', () => {
  const wf = load();
  stepOf(wf, 'rewrite_history');
  const into = wf.steps.filter((s) => targets(s).includes('rewrite_history')).map((s) => s.id);
  assert.deepEqual(into, ['history_gate'], 'only the history gate leads to rewrite_history');
  const history = stepOf(wf, 'history_gate');
  const inputs = inputsFor(wf, 'secret');
  assert.equal(take(history, scopeOf(wf, inputs, { choice: 'rewrite' })).goto, 'rewrite_history');
  for (const choice of (history.choices || []).map((c) => c.id).filter((id) => id !== 'rewrite')) {
    assert.notEqual(take(history, scopeOf(wf, inputs, { choice })).goto, 'rewrite_history', `choice ${choice}`);
  }
});

test('#159 final_check re-runs the finding\'s tool plus the dependency scanners (type security_rerun), after every branch', () => {
  const wf = load();
  const check = stepOf(wf, 'final_check');
  assert.equal(check.type, 'security_rerun');
  assert.equal(check.agent, undefined, 'no agent');
  const raw = JSON.stringify(check);
  assert.match(raw, /npm-audit/);
  assert.match(raw, /osv-scanner/);
  for (const id of ['fix_dependency', 'fix_code', 'fix_secret', 'remove_malicious']) assert.ok(reachable(wf, id).has('final_check'), `${id} reaches final_check`);
});

test('#159 a finding still reported goes back to the kind\'s fixer, then to a human gate', () => {
  const wf = load();
  const check = stepOf(wf, 'final_check');
  const still = { kind: 'security_rerun', status: 'fail', still: [{ package: 'lodash' }], message: 'still reported' };
  for (const kind of ['dependency', 'code', 'secret', 'malicious']) {
    const inputs = inputsFor(wf, kind);
    let vars = {};
    const gotos = [];
    for (let i = 0; i < 5; i++) {
      const r = take(check, scopeOf(wf, inputs, { output: still, vars }));
      vars = r.vars;
      gotos.push(r.goto);
      if (stepOf(wf, r.goto).type === 'human_approval') break;
    }
    assert.equal(gotos[0], BRANCHES[kind], `kind ${kind}: back to its fixer`);
    assert.equal(stepOf(wf, gotos[gotos.length - 1]).type, 'human_approval', `kind ${kind}: ${gotos.join(', ')}`);
  }
  const passed = take(check, scopeOf(wf, inputsFor(wf, 'dependency'), { output: { kind: 'security_rerun', status: 'pass', still: [] } }));
  assert.equal(FIXERS.has(passed.goto), false, 'a pass goes on');
});

test('#159 the malicious-package branch removes it, checks the lock file and reports install scripts', () => {
  const step = stepOf(load(), 'remove_malicious');
  assert.match(textOf(step), /lock ?file/i);
  assert.match(textOf(step), /install script/i);
});

test('#159 a leaked secret is replaced by an environment variable or the secret store', () => {
  assert.match(textOf(stepOf(load(), 'fix_secret')), /environment variable|env var|secret store/i);
});

test('#159 the run suggests a patch release', () => {
  const { outputs } = load();
  assert.ok(outputs?.patch_release, 'outputs.patch_release');
  assert.match(JSON.stringify(outputs.patch_release), /patch/i);
});

test('#159 the run follows the project\'s mode as fix.yaml does (Local, Remote PR, Fork + PR)', () => {
  const wf = load();
  const fix = loadWorkflow(path.join(root, 'workflows', 'fix.yaml'));
  assert.deepEqual(wf.inputs.mode.enum, fix.inputs.mode.enum);
  assert.equal(wf.inputs.mode.default, fix.inputs.mode.default);
  assert.equal(wf.orchestrator.worktree.remote, fix.orchestrator.worktree.remote);
  assert.equal(wf.orchestrator.worktree.fork, fix.orchestrator.worktree.fork);
  for (const id of ['push_main', 'ci']) stepOf(wf, id);
});

test('#159 the agents use the security fixer skill and the dependency audit policy', () => {
  const skills = Object.values(load().agents).flatMap((a) => a.skills || []);
  assert.ok(skills.includes('security-fix'), skills.join(', '));
  assert.ok(skills.includes('dependency-audit-policy'), skills.join(', '));
});
