// workflows/deps.yaml (#284): the build/deps workflow, checked without a whole run (the definition, its inputs,
// its checks before anything lands, the breaking-upgrade path, the note). Acceptance tests written before the code:
// the workflow is loaded inside each test.
// Contract assumed by these tests:
// - inputs: task, repo_path, base_branch, package (the dependency or tool the issue names; empty: the outdated
//   ones of `group`), group, mode (as fix.yaml: local | remote | fork), test_command,
//   max_major_rounds (integer, the developer rounds a breaking major upgrade gets before the gate).
// - update: the agent step that updates the dependency or tool, lockfile included; its output_schema requires
//   `major` (boolean: a major version was taken) and `changelog` (the upstream changelog / breaking changes).
// - install and build: steps of their own (`type: check`, or an agent step such as the build skill's builder)
//   after the update; in Remote / Fork + PR mode the pull request's CI builds every platform (`ci` step).
// - suite (`type: suite`, the full suite), dependency_check (`type: dependency_check`, #166) and secret_scan
//   (`type: secret_scan`, #49), reused from their fragments; nothing lands (push_main, ci, pr_open) without them.
// - Breaking upgrade: the suite failing after a major update goes to `upgrade_major` (an agent step whose prompt
//   has the upstream changelog) at most inputs.max_major_rounds times, then to `major_gate` (human_approval).
// - Note: an agent prompt asks for the changelog / changeset line of an app dependency (a patch).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow, evalExpr, render } = require('../engine/workflow');

const root = path.join(__dirname, '..', '..', '..');
const WORKFLOW = path.join(root, 'workflows', 'deps.yaml');
const load = () => loadWorkflow(WORKFLOW);
const stepOf = (wf, id) => {
  const step = wf.steps.find((s) => s.id === id);
  assert.ok(step, `step "${id}" in workflows/deps.yaml`);
  return step;
};
const defaults = (wf) => Object.fromEntries(Object.entries(wf.inputs || {}).map(([k, v]) => [k, v?.default]));
const inputsOf = (wf, extra = {}) => ({
  ...defaults(wf), task: 'Update electron to 40', repo_path: '/repos/demo', base_branch: 'main',
  package: 'electron', group: '', ...extra,
});
const CHANGELOG = 'https://github.com/electron/electron/releases/tag/v40.0.0 BREAKING: drops the legacy preload API';
const updateOutput = (major) => ({
  branch: 'deps-284', summary: 'electron 39.2.0 -> 40.0.0', files_changed: ['package.json', 'package-lock.json'],
  major, changelog: major ? CHANGELOG : '',
});
const scopeOf = (inputs, { output = {}, vars = {}, choice = null, steps = {}, previous = null } = {}) => ({
  inputs, vars, output, choice, approved: choice === true, rejected: choice === false, steps,
  worktree_dir: '', run_dir: '/runs/run-284', run_id: 'run-284', previous_step: previous, trail: [], no_test_command: false,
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
const textOf = (step) => [step.message, step.summary, step.prompt].filter(Boolean).join('\n');
const LANDING = ['push_main', 'ci', 'pr_open'];
const failingSuite = { kind: 'suite', status: 'fail', failed: 3, message: '3 tests failing after the upgrade' };
const passingSuite = { kind: 'suite', status: 'pass', failed: 0, message: 'all tests pass' };

// the suite failing again and again: every step the suite sends the run to, the developer's rounds counted
// as the engine does (vars carried; a transition's max_visits sends it to its on_exhausted once used up)
function majorPath(wf, inputs, { major = true, hops = 12 } = {}) {
  const suite = stepOf(wf, 'suite');
  const steps = { update: { output: updateOutput(major), visits: 1 }, suite: { output: failingSuite, visits: 1 } };
  let vars = {};
  const taken = new Map();
  const path = [];
  for (let i = 0; i < hops; i++) {
    const r = take(suite, scopeOf(inputs, { output: failingSuite, vars, steps, previous: 'upgrade_major' }));
    let goto = r.goto;
    if (r.transition && r.transition.max_visits) {
      const n = (taken.get(r.transition) || 0) + 1;
      taken.set(r.transition, n);
      if (n > r.transition.max_visits) goto = r.transition.on_exhausted;
    }
    vars = r.vars;
    path.push(goto);
    const next = wf.steps.find((s) => s.id === goto);
    if (!next || next.type === 'human_approval' || goto === 'end') break;
  }
  return path;
}

test('#284 workflows/deps.yaml loads and validates with the project\'s loader', () => {
  const wf = load();
  assert.equal(wf.metadata.name, 'deps');
  assert.equal(wf.metadata.category, 'build');
  assert.ok(wf.steps.length > 0);
});

test('#284 inputs: the dependency or tool, a group of outdated ones, the mode, the test and build commands, the major rounds', () => {
  const { inputs } = load();
  for (const name of ['task', 'repo_path', 'base_branch', 'package', 'group', 'mode', 'test_command', 'max_major_rounds']) {
    assert.ok(inputs[name], `input "${name}"`);
  }
  assert.equal(inputs.max_major_rounds.type, 'integer');
  const n = Number(inputs.max_major_rounds.default);
  assert.ok(Number.isInteger(n) && n >= 1 && n <= 5, `max_major_rounds default ${inputs.max_major_rounds.default}`);
});

test('#284 the run follows the project\'s mode as fix.yaml does (Local, Remote PR, Fork + PR)', () => {
  const wf = load();
  const fix = loadWorkflow(path.join(root, 'workflows', 'fix.yaml'));
  assert.deepEqual(wf.inputs.mode.enum, fix.inputs.mode.enum);
  assert.equal(wf.inputs.mode.default, fix.inputs.mode.default);
  assert.equal(wf.orchestrator.worktree.remote, fix.orchestrator.worktree.remote);
  assert.equal(wf.orchestrator.worktree.fork, fix.orchestrator.worktree.fork);
  for (const id of ['push_main', 'ci']) stepOf(wf, id);
});

test('#284 update: an agent updates the dependency or tool with its lockfile and says whether it took a major, with the changelog', () => {
  const wf = load();
  const update = stepOf(wf, 'update');
  assert.ok(update.agent && wf.agents[update.agent], 'update is an agent step');
  assert.match(textOf(update), /lock ?file/i);
  const required = update.output_schema?.required || [];
  assert.ok(required.includes('major'), `required: ${required.join(', ')}`);
  assert.ok(required.includes('changelog'), `required: ${required.join(', ')}`);
  assert.equal(update.output_schema.properties.major.type, 'boolean');
});

test('#284 install and build: steps of their own after the update', () => {
  const wf = load();
  const install = stepOf(wf, 'install');
  const build = stepOf(wf, 'build');
  for (const step of [install, build]) {
    assert.ok(step.type === 'check' || (step.agent && wf.agents[step.agent]), `${step.id}: a check or an agent step`);
  }
  const after = reachable(wf, 'update');
  assert.ok(after.has('install'), 'update leads to install');
  assert.ok(after.has('build'), 'update leads to build');
});

test('#284 the full suite, the dependency guard (#166) and the secret scan are the reused steps, after the update', () => {
  const wf = load();
  assert.equal(stepOf(wf, 'suite').type, 'suite');
  assert.equal(stepOf(wf, 'dependency_check').type, 'dependency_check');
  assert.equal(stepOf(wf, 'secret_scan').type, 'secret_scan');
  for (const id of ['dependency_check', 'secret_scan']) assert.equal(stepOf(wf, id).agent, undefined, `${id}: no agent`);
  // the guard's own gates (#166 malicious package, new direct dependency), from its fragment
  assert.equal(stepOf(wf, 'dependency_gate').type, 'human_approval');
  const after = reachable(wf, 'update');
  for (const id of ['suite', 'dependency_check', 'secret_scan']) assert.ok(after.has(id), `update leads to ${id}`);
});

test('#284 nothing lands without the build, the suite, the dependency check and the secret scan', () => {
  const wf = load();
  const landing = LANDING.filter((id) => wf.steps.some((s) => s.id === id));
  assert.ok(landing.length >= 2, `landing steps: ${landing.join(', ')}`);
  const all = reachable(wf, 'update');
  for (const id of landing) assert.ok(all.has(id), `update can reach ${id}`);
  for (const check of ['build', 'suite', 'dependency_check', 'secret_scan']) {
    const without = reachable(wf, 'update', new Set([check]));
    assert.deepEqual(landing.filter((id) => without.has(id)), [], `a path from update lands without ${check}`);
  }
});

test('#284 Remote mode proves the build on every platform through the pull request\'s CI', () => {
  const wf = load();
  assert.ok(reachable(wf, 'suite').has('ci'), 'the suite leads on to ci');
  assert.ok(reachable(wf, 'suite').has('push_main'), 'and, in Local mode, to push_main');
});

test('#284 a breaking major upgrade with failing tests goes to the developer with the upstream changelog', () => {
  const wf = load();
  const inputs = inputsOf(wf);
  const path = majorPath(wf, inputs);
  assert.equal(path[0], 'upgrade_major', `the suite's failure after a major goes to upgrade_major (${path.join(', ')})`);
  const dev = stepOf(wf, 'upgrade_major');
  assert.ok(dev.agent && wf.agents[dev.agent], 'upgrade_major is an agent step');
  const steps = { update: { output: updateOutput(true), visits: 1 }, suite: { output: failingSuite, visits: 1 }, upgrade_major: { visits: 1 } };
  const prompt = render(String(dev.prompt), scopeOf(inputs, { steps, previous: 'suite' }));
  assert.ok(prompt.includes(CHANGELOG), 'the prompt has the update\'s changelog');
});

test('#284 the breaking upgrade gets at most max_major_rounds developer rounds, then the major gate', () => {
  const wf = load();
  for (const rounds of [Number(wf.inputs.max_major_rounds.default), 1]) {
    const path = majorPath(wf, inputsOf(wf, { max_major_rounds: rounds }));
    const devRounds = path.filter((id) => id === 'upgrade_major').length;
    assert.equal(devRounds, rounds, `max_major_rounds ${rounds}: ${path.join(', ')}`);
    assert.equal(path[path.length - 1], 'major_gate', `ends at major_gate: ${path.join(', ')}`);
  }
  const gate = stepOf(wf, 'major_gate');
  assert.equal(gate.type, 'human_approval');
  assert.match(textOf(gate), /changelog/i);
  assert.match(textOf(gate), /fail/i);
});

test('#284 a failing suite after a minor or patch update does not take the major-upgrade path', () => {
  const wf = load();
  const path = majorPath(wf, inputsOf(wf), { major: false, hops: 6 });
  assert.equal(path.includes('upgrade_major'), false, path.join(', '));
  assert.equal(path.includes('major_gate'), false, path.join(', '));
});

test('#284 a passing suite goes on, never to the major-upgrade path', () => {
  const wf = load();
  const steps = { update: { output: updateOutput(true), visits: 1 }, suite: { output: passingSuite, visits: 1 } };
  const r = take(stepOf(wf, 'suite'), scopeOf(inputsOf(wf), { output: passingSuite, steps }));
  assert.ok(r.goto, 'a transition holds');
  assert.notEqual(r.goto, 'upgrade_major');
  assert.notEqual(r.goto, 'major_gate');
});

test('#284 the note: the changelog or changeset line of an app dependency, as a patch', () => {
  const wf = load();
  const prompts = wf.steps.filter((s) => s.agent && s.prompt).map((s) => String(s.prompt));
  assert.ok(prompts.some((p) => /changeset|changelog (line|entry)/i.test(p) && /patch/i.test(p)),
    'an agent prompt asks for the changelog/changeset line (patch)');
});
