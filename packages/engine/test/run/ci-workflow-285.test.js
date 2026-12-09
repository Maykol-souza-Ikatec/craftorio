// workflows/ci.yaml (#285): the CI / release-process workflow, checked without a whole run (the definition, its
// inputs, the local validation, the pull request proven on the platform, the developer rounds on a red CI, the release
// gate before the merge, the secrets never written). Acceptance tests written before the code: the workflow is loaded
// inside each test.
// Contract assumed by these tests:
// - metadata.name 'ci', metadata.category 'build' (the loader's categories: plan / build / monitor,
//   packages/engine/domains/workflow/workflow-categories.js).
// - inputs: task, repo_path, base_branch, template (enum '', milestone, per-merge, train, rc-stable; default ''),
//   test_command (optional, not required), max_ci_rounds (integer, default 1..5).
// - Always Remote: orchestrator.worktree.remote is true; no `mode` input offering local, no push_main step and no
//   `merge: local` transition (nothing merges on this machine).
// - change: the agent step that edits the pipeline files (.github/workflows, .gitlab-ci.yml) or applies the template
//   input; its prompt says secrets are never written into files; output_schema requires release_before,
//   release_after (strings: the release process before / after) and secrets (array: the names the owner adds).
// - validate: after change, lints the pipeline locally (actionlint for GitHub Actions, GitLab's CI lint API); its
//   failure (output.status 'fail' for a check-like step, or valid: false for an agent step) goes back to change.
//   Nothing reaches the platform (pr_open, ci) without validate and secret_scan (`type: secret_scan`, #49).
// - pr_open and ci: as fix.yaml / deps.yaml (fragments/pr-pipeline.yaml): ci is the PR checks monitor
//   (wait.probe pr_checks, the same step type as fix.yaml's ci). Its outputs: { pr_url, pr_number, ci_status,
//   failure_log, failure_class }.
// - A red ci (ci_status 'failed', not infra) goes back to change, whose prompt then carries ci's failure_log, at most
//   inputs.max_ci_rounds times, then to ci_gate (human_approval).
// - A green ci goes to release_gate (human_approval, not an escalation, no timeout, never reached by on_exhausted):
//   its text shows change's release_before, release_after and secrets, and says who tags, when, what is published.
//   Approving it goes to `merge` (the step that merges the pull request); release_gate is the only step leading to
//   merge, and no path from change reaches merge without ci and release_gate.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow, evalExpr, render } = require('../../engine/workflow');

const root = path.join(__dirname, '..', '..', '..', '..');
const WORKFLOW = path.join(root, 'workflows', 'ci.yaml');
const load = () => loadWorkflow(WORKFLOW);
const stepOf = (wf, id) => {
  const step = wf.steps.find((s) => s.id === id);
  assert.ok(step, `step "${id}" in workflows/ci.yaml`);
  return step;
};
const defaults = (wf) => Object.fromEntries(Object.entries(wf.inputs || {}).map(([k, v]) => [k, v?.default]));
const inputsOf = (wf, extra = {}) => ({
  ...defaults(wf), task: 'Switch the release process to release candidates', repo_path: '/repos/demo', base_branch: 'main',
  ...extra,
});
const BEFORE = 'Milestone: the owner tags vX.Y.Z by hand when a milestone closes; npm publish on tag';
const AFTER = 'Release candidates: every merge to main publishes vX.Y.Z-rc.N; the owner promotes a stable';
const changeOutput = (extra = {}) => ({
  branch: 'ci-285', summary: 'release candidates on every merge', files_changed: ['.github/workflows/release.yml'],
  release_before: BEFORE, release_after: AFTER, secrets: ['NPM_TOKEN'], ...extra,
});
const JOB_LOG = 'job release / step Publish: npm ERR! code E403 You cannot publish over the previously published version 1.4.0-rc.1';
const failingCi = { pr_url: 'https://github.com/acme/demo/pull/7', pr_number: 7, ci_status: 'failed', failure_class: 'code', failure_log: JOB_LOG };
const greenCi = { pr_url: 'https://github.com/acme/demo/pull/7', pr_number: 7, ci_status: 'success', failure_log: '' };
const scopeOf = (inputs, { output = {}, vars = {}, choice = null, steps = {}, previous = null } = {}) => ({
  inputs, vars, output, choice, approved: choice === true, rejected: choice === false, steps,
  worktree_dir: '', run_dir: '/runs/run-285', run_id: 'run-285', run_branch: 'run/run-285', previous_step: previous, trail: [], no_test_command: false,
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
  step.on_error, step.on_exhausted, step.goal?.on_exhausted,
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

// ci red again and again: every step ci sends the run to, the developer's rounds counted as the engine does
// (vars carried; a transition's max_visits, rendered, sends it to its on_exhausted once used up)
function redPath(wf, inputs, hops = 12) {
  const ci = stepOf(wf, 'ci');
  const steps = { change: { output: changeOutput(), visits: 1 }, ci: { output: failingCi, visits: 1 } };
  let vars = {};
  const taken = new Map();
  const out = [];
  for (let i = 0; i < hops; i++) {
    const scope = scopeOf(inputs, { output: failingCi, vars, steps, previous: 'change' });
    const r = take(ci, scope);
    let goto = r.goto;
    if (r.transition && r.transition.max_visits !== undefined) {
      const max = Number(render(String(r.transition.max_visits), scope));
      const n = (taken.get(r.transition) || 0) + 1;
      taken.set(r.transition, n);
      if (n > max) goto = r.transition.on_exhausted;
    }
    vars = r.vars;
    out.push(goto);
    const next = wf.steps.find((s) => s.id === goto);
    if (!next || next.type === 'human_approval' || goto === 'end') break;
  }
  return out;
}

test('#285 workflows/ci.yaml loads and validates with the project\'s loader', () => {
  const wf = load();
  assert.equal(wf.metadata.name, 'ci');
  assert.equal(wf.metadata.category, 'build');
  assert.ok(wf.steps.length > 0);
});

test('#285 inputs: the task, the repository, the base, the release-flow template, an optional test command, the CI rounds', () => {
  const { inputs } = load();
  for (const name of ['task', 'repo_path', 'base_branch', 'template', 'test_command', 'max_ci_rounds']) {
    assert.ok(inputs[name], `input "${name}"`);
  }
  assert.deepEqual([...inputs.template.enum].sort(), ['', 'milestone', 'per-merge', 'rc-stable', 'train']);
  assert.equal(inputs.template.default, '');
  assert.notEqual(inputs.test_command.required, true);
  assert.equal(inputs.max_ci_rounds.type, 'integer');
  const n = Number(inputs.max_ci_rounds.default);
  assert.ok(Number.isInteger(n) && n >= 1 && n <= 5, `max_ci_rounds default ${inputs.max_ci_rounds.default}`);
});

test('#285 always Remote: the worktree is remote, no mode offers Local, nothing merges on this machine', () => {
  const wf = load();
  assert.equal(String(wf.orchestrator.worktree.remote), 'true');
  const modes = wf.inputs.mode ? (wf.inputs.mode.enum || []) : [];
  assert.equal(modes.includes('local'), false, `mode enum: ${modes.join(', ')}`);
  assert.equal(wf.steps.some((s) => s.id === 'push_main'), false, 'no push_main step');
  const local = wf.steps.filter((s) => (s.transitions || []).some((tr) => tr.merge === 'local')).map((s) => s.id);
  assert.deepEqual(local, []);
});

test('#285 change: an agent edits the pipeline files, applies the template when one is set, and never writes a secret', () => {
  const wf = load();
  const change = stepOf(wf, 'change');
  assert.ok(change.agent && wf.agents[change.agent], 'change is an agent step');
  const steps = { change: { visits: 1 } };
  const prompt = render(String(change.prompt), scopeOf(inputsOf(wf, { template: 'rc-stable' }), { steps }));
  assert.ok(prompt.includes('rc-stable'), 'the prompt names the template');
  assert.match(prompt, /\.github\/workflows/);
  assert.match(prompt, /\.gitlab-ci\.yml/);
  const secretLines = prompt.split('\n').filter((l) => /secret/i.test(l));
  assert.ok(secretLines.some((l) => /never/i.test(l)), 'a line of the prompt says secrets are never written');
});

test('#285 change answers the release process before and after, and the secrets the owner must add', () => {
  const wf = load();
  const schema = stepOf(wf, 'change').output_schema || {};
  const required = schema.required || [];
  for (const key of ['release_before', 'release_after', 'secrets']) assert.ok(required.includes(key), `required: ${required.join(', ')}`);
  assert.equal(schema.properties.secrets.type, 'array');
  assert.equal(schema.properties.release_before.type, 'string');
  assert.equal(schema.properties.release_after.type, 'string');
});

test('#285 validate: after change, the pipeline is linted locally (actionlint, GitLab CI lint) and a failure goes back to change', () => {
  const wf = load();
  const validate = stepOf(wf, 'validate');
  const text = JSON.stringify(validate);
  assert.match(text, /actionlint/);
  assert.match(text, /gitlab/i);
  assert.match(text, /lint/i);
  assert.ok(reachable(wf, 'change').has('validate'), 'change leads to validate');
  const failed = { status: 'fail', valid: false, findings: 'release.yml:12: unknown key "on.pushh"', report: 'release.yml:12: unknown key "on.pushh"' };
  const steps = { change: { output: changeOutput(), visits: 1 }, validate: { output: failed, visits: 1 } };
  assert.equal(take(validate, scopeOf(inputsOf(wf), { output: failed, steps })).goto, 'change');
});

test('#285 nothing reaches the platform without the local validation and the secret scan', () => {
  const wf = load();
  assert.equal(stepOf(wf, 'secret_scan').type, 'secret_scan');
  const landing = ['pr_open', 'ci'];
  const all = reachable(wf, 'change');
  for (const id of landing) assert.ok(all.has(id), `change can reach ${id}`);
  for (const check of ['validate', 'secret_scan']) {
    const without = reachable(wf, 'change', new Set([check]));
    assert.deepEqual(landing.filter((id) => without.has(id)), [], `a path from change reaches the platform without ${check}`);
  }
});

test('#285 pr_open and ci: the pull request and its checks, followed in the PR monitor as fix.yaml does', () => {
  const wf = load();
  const fix = loadWorkflow(path.join(root, 'workflows', 'fix.yaml'));
  const fixCi = fix.steps.find((s) => s.id === 'ci');
  const ci = stepOf(wf, 'ci');
  stepOf(wf, 'pr_open');
  assert.equal(ci.type, fixCi.type);
  assert.equal(ci.wait?.probe, 'pr_checks');
});

test('#285 a red CI goes back to change with the job log in its prompt', () => {
  const wf = load();
  const inputs = inputsOf(wf);
  const steps = { change: { output: changeOutput(), visits: 1 }, ci: { output: failingCi, visits: 1 } };
  const r = take(stepOf(wf, 'ci'), scopeOf(inputs, { output: failingCi, steps }));
  assert.equal(r.goto, 'change');
  const prompt = render(String(stepOf(wf, 'change').prompt), scopeOf(inputs, {
    vars: r.vars, steps: { ...steps, change: { output: changeOutput(), visits: 2 } }, previous: 'ci',
  }));
  assert.ok(prompt.includes(JOB_LOG), 'the prompt has the failing job\'s log');
});

test('#285 a red CI gets at most max_ci_rounds developer rounds, then ci_gate', () => {
  const wf = load();
  for (const rounds of [Number(wf.inputs.max_ci_rounds.default), 1]) {
    const route = redPath(wf, inputsOf(wf, { max_ci_rounds: rounds }));
    assert.equal(route.filter((id) => id === 'change').length, rounds, `max_ci_rounds ${rounds}: ${route.join(', ')}`);
    assert.equal(route[route.length - 1], 'ci_gate', `ends at ci_gate: ${route.join(', ')}`);
  }
  assert.equal(stepOf(wf, 'ci_gate').type, 'human_approval');
});

test('#285 a green CI goes to the release gate', () => {
  const wf = load();
  const steps = { change: { output: changeOutput(), visits: 1 }, ci: { output: greenCi, visits: 1 } };
  assert.equal(take(stepOf(wf, 'ci'), scopeOf(inputsOf(wf), { output: greenCi, steps })).goto, 'release_gate');
});

test('#285 release_gate shows the release process before and after and the secrets to add', () => {
  const wf = load();
  const gate = stepOf(wf, 'release_gate');
  assert.equal(gate.type, 'human_approval');
  const steps = { change: { output: changeOutput(), visits: 1 }, ci: { output: greenCi, visits: 1 } };
  const text = render(textOf(gate), scopeOf(inputsOf(wf), { steps }));
  assert.ok(text.includes(BEFORE), 'the release process before');
  assert.ok(text.includes(AFTER), 'the release process after');
  assert.ok(text.includes('NPM_TOKEN'), 'the secret the owner must add');
});

test('#285 release_gate says who tags, when, and what is published, whatever change wrote', () => {
  const wf = load();
  const plain = changeOutput({ release_before: 'A', release_after: 'B', secrets: [] });
  const text = render(textOf(stepOf(wf, 'release_gate')), scopeOf(inputsOf(wf), { steps: { change: { output: plain, visits: 1 } } }));
  assert.match(text, /tag/i);
  assert.match(text, /publish/i);
  assert.match(text, /when/i);
  assert.match(text, /who/i);
});

test('#285 approving release_gate merges; refusing does not', () => {
  const wf = load();
  const gate = stepOf(wf, 'release_gate');
  const steps = { change: { output: changeOutput(), visits: 1 }, ci: { output: greenCi, visits: 1 } };
  stepOf(wf, 'merge');
  assert.equal(take(gate, scopeOf(inputsOf(wf), { choice: true, steps })).goto, 'merge');
  assert.notEqual(take(gate, scopeOf(inputsOf(wf), { choice: false, steps })).goto, 'merge');
});

test('#285 no automation crosses the release gate: only its approval leads to merge, never without ci', () => {
  const wf = load();
  const gate = stepOf(wf, 'release_gate');
  assert.notEqual(gate.kind, 'escalation');
  assert.equal(gate.timeout, undefined);
  assert.notEqual(gate.by, 'agent');
  const exhaustedTo = wf.steps.filter((s) => [...(s.transitions || []).map((tr) => tr.on_exhausted), s.on_exhausted, s.goal?.on_exhausted]
    .includes('release_gate')).map((s) => s.id);
  assert.deepEqual(exhaustedTo, [], 'no used-up loop lands on release_gate (a supervised gate)');
  // merge (pr_monitor) may come back to itself (the fragment's "Ask for a fix": delegate, then goto merge)
  const toMerge = wf.steps.filter((s) => s.id !== 'merge' && targets(s).includes('merge')).map((s) => s.id);
  // #288: breaking_gate (a breaking change's migration notes) also merges, only after release_gate's approval
  assert.deepEqual(toMerge, ['release_gate', 'breaking_gate']);
  assert.ok(reachable(wf, 'change').has('merge'), 'change can reach merge');
  for (const id of ['release_gate', 'ci']) {
    assert.equal(reachable(wf, 'change', new Set([id])).has('merge'), false, `a path from change merges without ${id}`);
  }
});

// ---- review round: the owner's refusal, the PR body, an untested CI, the template the change prompt shows ----

test('#285 refusing release_gate sends the owner\'s note back to change', () => {
  const wf = load();
  const NOTE = 'Keep the stable tag manual: only the release candidates are automatic';
  const steps = { change: { output: changeOutput(), visits: 1 }, ci: { output: greenCi, visits: 1 }, release_gate: { output: { feedback: NOTE }, visits: 1 } };
  const r = take(stepOf(wf, 'release_gate'), scopeOf(inputsOf(wf), { choice: false, steps }));
  assert.equal(r.goto, 'change');
  const prompt = render(String(stepOf(wf, 'change').prompt), scopeOf(inputsOf(wf), { steps: { ...steps, change: { output: changeOutput(), visits: 2 } }, previous: 'release_gate' }));
  assert.ok(prompt.includes(NOTE), 'the change prompt carries the owner\'s note');
});

test('#285 the pull request ci.yaml opens never says it is not tested on CI (its CI is the point)', () => {
  const wf = load();
  const steps = { change: { output: changeOutput(), visits: 1 }, validate: { output: { status: 'pass', valid: true }, visits: 1 } };
  const prompt = render(String(stepOf(wf, 'pr_open').prompt || ''), scopeOf(inputsOf(wf), { steps }));
  assert.doesNotMatch(prompt, /Not tested on CI/);
});

test('#285 a CI that did not run on the pull request (untested) stops at ci_gate, never at release_gate', () => {
  const wf = load();
  const untested = { pr_url: 'https://github.com/acme/demo/pull/7', pr_number: 7, ci_status: 'untested', failure_log: '' };
  const steps = { change: { output: changeOutput(), visits: 1 }, ci: { output: untested, visits: 1 } };
  const r = take(stepOf(wf, 'ci'), scopeOf(inputsOf(wf), { output: untested, steps }));
  assert.equal(r.goto, 'ci_gate');
});

test('#285 the change prompt shows the template\'s files and secrets for the platform, and names an unknown flow', () => {
  const wf = load();
  const steps = { change: { visits: 1 } };
  const prompt = (extra) => render(String(stepOf(wf, 'change').prompt), scopeOf(inputsOf(wf, extra), { steps }));
  const gh = prompt({ template: 'rc-stable', git_platform: 'gh' });
  assert.ok(gh.includes('.github/workflows/release.yml'), 'the GitHub pipeline file of the template');
  assert.ok(gh.includes('.changeset/config.json'));
  assert.match(gh, /Secrets the pipeline needs/);
  const gl = prompt({ template: 'rc-stable', git_platform: 'gl' });
  assert.ok(gl.includes('.gitlab-ci.yml:'), 'the GitLab pipeline file of the template');
  assert.equal(gl.includes('.github/workflows/release.yml:'), false);
  assert.match(prompt({ template: 'weekly' }), /Unknown release-flow template: weekly/);
  assert.doesNotMatch(prompt({ template: '' }), /release-flow template/);
});

// ---- test step: ci_gate's choices, the conflict loop, the refused merge, the gate without a PR ----

const untestedCi = { pr_url: 'https://github.com/acme/demo/pull/7', pr_number: 7, ci_status: 'untested', failure_log: '' };

test('#285 approving ci_gate on an untested CI goes on to release_gate; on a red CI it checks CI again; rejecting stops', () => {
  const wf = load();
  const gate = stepOf(wf, 'ci_gate');
  const at = (ci, choice) => take(gate, scopeOf(inputsOf(wf), { choice, steps: { change: { output: changeOutput(), visits: 1 }, ci: { output: ci, visits: 1 } } }));
  assert.equal(at(untestedCi, true).goto, 'release_gate');
  assert.equal(at(failingCi, true).goto, 'ci');
  assert.equal(at({ ...failingCi, failure_class: 'infra' }, true).goto, 'ci');
  for (const ci of [untestedCi, failingCi]) {
    const stop = at(ci, false);
    assert.equal(stop.goto, 'end');
    assert.equal(stop.transition.status, 'failed');
  }
});

test('#285 a pull request that keeps conflicting ends the run as failed, never at ci_gate (no way to release_gate without CI)', () => {
  const wf = load();
  const conflict = { conflict: true, pr_url: '', detail: 'CONFLICT (content): .github/workflows/release.yml' };
  const r = take(stepOf(wf, 'pr_open'), scopeOf(inputsOf(wf), { output: conflict }));
  assert.equal(r.goto, 'change');
  assert.equal(r.transition.on_exhausted, 'end');
  assert.equal(r.transition.status, 'failed');
  assert.notEqual(r.transition.on_exhausted, 'ci_gate');
  assert.equal(targets(stepOf(wf, 'pr_open')).includes('ci_gate'), false);
});

test('#285 a merge the platform refuses after release_gate\'s approval waits in the PR monitor, never elsewhere', () => {
  const wf = load();
  const steps = { change: { output: changeOutput(), visits: 1 }, ci: { output: greenCi, visits: 1 } };
  const r = take(stepOf(wf, 'release_gate'), scopeOf(inputsOf(wf), { choice: true, steps }));
  assert.equal(r.goto, 'merge');
  assert.match(String(r.transition.action || ''), /gh pr merge 7\b|\{\{ *steps\.ci\.output\.pr_number *\}\}/);
  assert.equal(r.transition.on_error, 'merge');
  assert.equal(stepOf(wf, 'merge').type, 'pr_monitor');
});

test('#285 ci_gate without a pull request shows the CI step\'s own error', () => {
  const wf = load();
  const LOG = 'git push rejected: refusing to allow an OAuth App to create or update workflow .github/workflows/release.yml without workflow scope';
  const noPr = { pr_url: '', ci_status: 'failed', failure_class: 'infra', failure_log: LOG };
  const steps = { change: { output: changeOutput(), visits: 1 }, pr_open: { output: { pr_url: '', detail: '' }, visits: 1 }, ci: { output: noPr, visits: 1 } };
  const text = render(String(stepOf(wf, 'ci_gate').message), scopeOf(inputsOf(wf), { steps }));
  assert.ok(text.includes(LOG), text.split('\n')[0]);
});
