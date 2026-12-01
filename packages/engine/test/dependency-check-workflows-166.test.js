// #166 acceptance tests, written before the code: the workflows whose agents change a project's code check
// the dependencies the run's diff adds or changes, with no agent, before the review.
//
// Contract (the interface these tests assume; the check itself is in test/security/dependency-guard-166.test.js):
// - One `type: dependency_check` step with no agent, reached from each developer step (feature, fix and the two
//   AI Development heroes: develop; refactor: refactor; security: fix_dependency and try_major) through agent-less
//   steps only, before the reviewer's step (code_review, or review in refactor).
// - Its output: { kind: 'dependency_check', status: 'pass' | 'skipped' | 'fail' | 'gate', packages: [...], message }.
//   'fail' (a MAL- advisory or a failed signature) goes back to the developer step at once; when it fails again in
//   the same round, a human gate decides (never the review, never a merge).
//   'gate' (a new direct dependency, a heuristic warning or an install script not allowed yet) stops at a
//   human_approval step whose message has the packages, the developer's reason, the checks' results and
//   alternatives (an existing dependency or the standard library), with an approve choice and a refuse choice.
//   'pass' and 'skipped' go on without a gate and without returning to the developer.
// - The reviewer's prompt has the dependency check's packages (a required review item), and the code-review skill
//   says new dependencies are a required item.
// Seam: the loaded workflow (loadWorkflow) and the engine's template evaluator.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadWorkflow } = require('../engine/workflow');
const { render, evalExpr } = require('../engine/run/templates');

const ROOT = path.join(__dirname, '..', '..', '..');
const WORKFLOWS = {
  'workflows/feature.yaml': { developers: ['develop'], reviewer: 'code_review' },
  'workflows/fix.yaml': { developers: ['develop'], reviewer: 'code_review' },
  'workflows/refactor.yaml': { developers: ['refactor'], reviewer: 'review' },
  'workflows/security.yaml': { developers: ['fix_dependency', 'try_major'], reviewer: 'code_review' },
  '.craftorio/workflows/ai-development-local-hero.yaml': { developers: ['develop'], reviewer: 'code_review' },
  '.craftorio/workflows/ai-development-remote-hero.yaml': { developers: ['develop'], reviewer: 'code_review' },
};
const TYPE = 'dependency_check';
const gotos = (step) => (step.transitions || []).map((tr) => tr.goto).filter(Boolean);
const defaults = (wf) => Object.fromEntries(Object.entries(wf.inputs || {}).map(([k, v]) => [k, v && v.default !== undefined ? v.default : '']));
const textOf = (step) => JSON.stringify(step);

// the transition the engine takes for this scope (first `when` that holds), with its `set` applied
function take(step, scope) {
  for (const tr of step.transitions || []) {
    let ok = false;
    try { ok = !tr.when || !!evalExpr(String(tr.when), scope); } catch { ok = false; }
    if (!ok) continue;
    const vars = { ...scope.vars };
    for (const [k, v] of Object.entries(tr.set || {})) vars[k] = typeof v === 'string' ? render(v, scope) : v;
    return { goto: tr.goto, status: tr.status || null, vars };
  }
  return { goto: null, status: null, vars: scope.vars };
}

const PKG_NEW = { name: 'left-padder', version: '1.0.0', previous: null, change: 'added', direct: true, malicious: [], signature: 'ok', warnings: [], installScript: null };
const PKG_MAL = { ...PKG_NEW, name: 'evil-helper', malicious: ['MAL-2026-1234'] };
const out = (status, packages) => ({ kind: TYPE, status, packages, message: `${packages.length} dependencies checked` });

function setup(file) {
  const wf = loadWorkflow(path.join(ROOT, ...file.split('/')));
  const byId = Object.fromEntries(wf.steps.map((s) => [s.id, s]));
  const step = wf.steps.find((s) => s.type === TYPE);
  const developerTurn = { branch: 'feature-166', summary: 'Added left-padder to pad the report columns', files_changed: ['package.json', 'package-lock.json'], committed: true, commit_sha: 'abc1234', issues: [], left_out: [], screenshots: [] };
  const scope = (output, vars = {}) => {
    const steps = {};
    for (const id of WORKFLOWS[file].developers) steps[id] = { output: developerTurn, outputs: [developerTurn], visits: 1 };
    if (step) steps[step.id] = { output, outputs: [output], visits: 1 };
    return { inputs: { ...defaults(wf), task: 'Pad the report columns', repo_path: '/repos/widgets', base_branch: 'main', issues: [] }, vars, output, steps, worktree_dir: '', run_dir: '/runs/run-166', runs_dir: '/runs', run_id: 'run-166', previous_step: step ? step.id : '', trail: [] };
  };
  return { wf, byId, step, scope };
}

for (const [file, { developers, reviewer }] of Object.entries(WORKFLOWS)) {
  test(`#166 ${file}: a dependency_check step with no agent is reached from ${developers.join(' and ')} before the review`, () => {
    const { byId, step } = setup(file);
    assert.ok(step, `${file} has no step of type ${TYPE}`);
    assert.ok(!step.agent, `${TYPE} calls no agent`);
    for (const dev of developers) {
      assert.ok(byId[dev], `${file} has the developer step ${dev}`);
      const seen = new Set();
      const queue = gotos(byId[dev]);
      let found = false;
      while (queue.length) {
        const id = queue.shift();
        if (seen.has(id) || !byId[id]) continue;
        seen.add(id);
        if (id === step.id) { found = true; break; }
        if (id === reviewer) continue;
        if (!byId[id].agent && byId[id].type !== 'human_approval') queue.push(...gotos(byId[id]));
      }
      assert.ok(found, `${step.id} is not reached from ${dev} through agent-less steps before ${reviewer}`);
    }
  });

  test(`#166 ${file}: a malicious package fails the check and goes back to the developer, then to a human gate`, () => {
    const { byId, step, scope } = setup(file);
    assert.ok(step, `${file} has no step of type ${TYPE}`);
    const first = take(step, scope(out('fail', [PKG_MAL])));
    assert.ok(developers.includes(first.goto), `a malicious package goes back to the developer (got ${first.goto})`);
    const second = take(step, scope(out('fail', [PKG_MAL]), first.vars));
    assert.ok(second.goto && byId[second.goto], `the second failure goes somewhere (got ${second.goto})`);
    assert.equal(byId[second.goto].type, 'human_approval', `the second failure in the round stops at a human gate (got ${second.goto})`);
  });

  test(`#166 ${file}: a new direct dependency stops at a human gate with approve and refuse choices`, () => {
    const { byId, step, scope } = setup(file);
    assert.ok(step, `${file} has no step of type ${TYPE}`);
    const r = take(step, scope(out('gate', [PKG_NEW])));
    assert.ok(r.goto && byId[r.goto], `a 'gate' result goes to a step (got ${r.goto})`);
    const gate = byId[r.goto];
    assert.equal(gate.type, 'human_approval', `a new direct dependency stops at a human gate (got ${r.goto})`);
    assert.ok((gate.choices || []).length >= 2, 'the gate offers approve and refuse');
    const ids = (gate.choices || []).map((c) => c.id);
    for (const choice of ids) {
      const next = take(gate, { ...scope(out('gate', [PKG_NEW])), choice });
      assert.ok(next.goto, `the choice ${choice} goes somewhere`);
    }
    const ends = ids.map((choice) => take(gate, { ...scope(out('gate', [PKG_NEW])), choice }).goto);
    assert.ok(ends.some((g) => g !== r.goto && !developers.includes(g)), 'one choice approves and the run goes on');
    assert.ok(ends.some((g) => developers.includes(g) || g === 'end'), 'one choice refuses: back to the developer, or the run ends');
  });

  test(`#166 ${file}: the dependency gate shows the packages, the developer's reason, the checks and alternatives`, () => {
    const { byId, step, scope } = setup(file);
    assert.ok(step, `${file} has no step of type ${TYPE}`);
    const gateId = take(step, scope(out('gate', [PKG_NEW]))).goto;
    const gate = byId[gateId];
    assert.ok(gate, 'a gate step');
    const message = render(String(gate.message || gate.summary || ''), scope(out('gate', [{ ...PKG_NEW, warnings: ['typosquat'] }])));
    assert.match(message, /left-padder/, 'the gate names the package');
    assert.match(message, /typosquat|close to/i, 'the gate shows the checks\' warnings');
    assert.match(message, /Added left-padder to pad the report columns|reason/i, 'the gate has the developer\'s reason');
    assert.match(message, /alternative|standard library|existing dependenc/i, 'the gate names the alternatives');
  });

  test(`#166 ${file}: a pass or a skipped dependency check goes on with no gate and no return to the developer`, () => {
    const { byId, step, scope } = setup(file);
    assert.ok(step, `${file} has no step of type ${TYPE}`);
    const bump = { ...PKG_NEW, name: 'lodash', version: '4.17.22', previous: '4.17.21', change: 'changed' };
    for (const [status, packages] of [['pass', [bump]], ['skipped', []]]) {
      const r = take(step, scope(out(status, packages)));
      assert.ok(r.goto, `${status} goes on`);
      assert.ok(!developers.includes(r.goto), `${status} does not return to the developer (got ${r.goto})`);
      assert.notEqual(byId[r.goto]?.type, 'human_approval', `${status} stops at no gate of its own (got ${r.goto})`);
      assert.notEqual(r.goto, 'end');
    }
  });

  test(`#166 ${file}: the reviewer's prompt lists the dependency check's packages as a required item`, () => {
    const { byId, step } = setup(file);
    assert.ok(step, `${file} has no step of type ${TYPE}`);
    const review = byId[reviewer];
    assert.ok(review, `${file} has the reviewer step ${reviewer}`);
    assert.match(textOf(review), new RegExp(`steps\\.${step.id}\\.output`), `the ${reviewer} prompt reads the ${step.id} output`);
  });
}

test('#166 the code-review skill makes new and changed dependencies a required review item', () => {
  const text = fs.readFileSync(path.join(ROOT, 'skills', 'code-review', 'SKILL.md'), 'utf8');
  assert.match(text, /new (and changed )?dependenc/i, 'the skill names new dependencies');
  assert.match(text, /required/i);
  assert.match(text, /typosquat|install script|MAL-/i, 'the skill says what to look at in a new dependency');
});
