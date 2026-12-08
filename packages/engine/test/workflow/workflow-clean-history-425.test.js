// #425: the end of the flow cleans the branch's history: a `clean_history` step, run by the merge agent,
// comes before the local merge (Local mode) and before the PR/MR is opened or updated (Remote and Fork + PR).
// Acceptance tests, written before the code.
//
// Seams (the interface these tests assume):
//   - fragments/local-merge-pipeline.yaml and fragments/pr-pipeline.yaml each have a step `clean_history`:
//     an agent step whose output_schema has `commits`, an array of { message, through? } (the messages the
//     agent writes from the diff and the issue's Tasks; the engine squashes deterministically,
//     worktree.js cleanHistory).
//   - composeWorkflowSet (domains/workflow/workflow-compose.js) and the bundled workflows/feature.yaml and
//     workflows/fix.yaml, loaded with the engine's loadWorkflow (fragments expanded):
//       * only clean_history (and the merge fallbacks resolve_merge / merge_blocked) carry `merge: local`;
//         the steps that used to land the change (verify_change, verify_failed, validate) go to clean_history;
//       * only clean_history (and the PR steps' own loops: ci, ci_failed, pr_open, stack_follow) go to ci / pr_open;
//       * ci and pr_open can send the run back to clean_history (a branch that still has a WIP commit);
//       * in Local mode clean_history runs with resolve_merge's agent (the merge agent).
//   - The pr-pipeline clean_history prompt says a PR already under review is force-pushed with lease and
//     that its history was tidied.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const compose = (profile) => require('../../domains/workflow/workflow-compose').composeWorkflowSet({ profile, answers: {}, facts: FACTS });
const loadWorkflow = (file) => require('../../engine/run/load').loadWorkflow(file);

const FACTS = { languages: ['javascript'], skills: ['unit-test-writer-js'] };
const LOCAL = { mode: 'local', ci: 'none', tests: 'unit', release: 'per-merge', testCommand: 'npm test', checkCommand: null, languages: ['javascript'] };
const REMOTE = { ...LOCAL, mode: 'remote', ci: 'pr+release' };

const MERGE_SOURCES = ['clean_history', 'merge_blocked', 'resolve_merge'];
const PR_SOURCES = ['ci', 'ci_failed', 'clean_history', 'pr_open', 'stack_follow'];

// a composed workflow (by name), written to a temp folder and loaded with fragments expanded
function composed(t, profile, name) {
  const out = compose(profile);
  const w = out.workflows.find((x) => String(x.name) === name);
  assert.ok(w, `the composed set has ${name}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wfc-425-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const file = path.join(dir, `${name}.yaml`);
  fs.writeFileSync(file, w.yaml);
  return loadWorkflow(file);
}
const bundled = (name) => loadWorkflow(path.join(ROOT, 'workflows', `${name}.yaml`));

const stepList = (wf) => (Array.isArray(wf.steps) ? wf.steps : Object.entries(wf.steps || {}).map(([id, s]) => ({ id, ...s })));
const stepOf = (wf, id) => stepList(wf).find((s) => String(s.id) === id);
// every transition of a step, nested ones too (recover, goal), as { from, t }
function* transitionsOf(step) {
  const walk = function* (v) {
    if (Array.isArray(v)) for (const x of v) yield* walk(x);
    else if (v && typeof v === 'object') {
      if (typeof v.goto === 'string' || v.merge) yield v;
      for (const x of Object.values(v)) yield* walk(x);
    }
  };
  yield* walk(step.transitions || []);
}
const all = (wf) => stepList(wf).flatMap((s) => [...transitionsOf(s)].map((t) => ({ from: String(s.id), t })));

const mergeSources = (wf) => [...new Set(all(wf).filter((x) => x.t.merge === 'local').map((x) => x.from))].sort();
const sourcesOf = (wf, target) => [...new Set(all(wf).filter((x) => x.t.goto === target).map((x) => x.from))].sort();
const goesTo = (wf, from, target) => all(wf).some((x) => x.from === from && x.t.goto === target);

function assertLocalCleans(wf, label) {
  assert.ok(stepOf(wf, 'clean_history'), `${label} has a clean_history step`);
  const outside = mergeSources(wf).filter((s) => !MERGE_SOURCES.includes(s));
  assert.deepEqual(outside, [], `${label}: steps that merge locally without cleaning first`);
  assert.equal(all(wf).some((x) => x.from === 'clean_history' && x.t.merge === 'local'), true, `${label}: clean_history lands the change`);
  assert.equal(goesTo(wf, 'verify_failed', 'clean_history'), true, `${label}: verify_failed's approval goes to clean_history`);
  const resolve = stepOf(wf, 'resolve_merge');
  if (resolve) assert.equal(stepOf(wf, 'clean_history').agent, resolve.agent, `${label}: clean_history runs with the merge agent`);
}

function assertRemoteCleans(wf, label, prStep) {
  assert.ok(stepOf(wf, 'clean_history'), `${label} has a clean_history step`);
  assert.equal(typeof stepOf(wf, 'clean_history').agent, 'string', `${label}: clean_history is an agent step`);
  const outside = sourcesOf(wf, prStep).filter((s) => !PR_SOURCES.includes(s));
  assert.deepEqual(outside, [], `${label}: steps that open the PR/MR without cleaning first`);
  assert.equal(goesTo(wf, 'clean_history', prStep), true, `${label}: clean_history goes on to ${prStep}`);
  assert.equal(goesTo(wf, prStep, 'clean_history'), true, `${label}: ${prStep} sends a branch with WIP commits back to clean_history`);
}

// ---- fragments ------------------------------------------------------------------------------------

const fragment = (name) => yaml.load(fs.readFileSync(path.join(ROOT, 'fragments', `${name}.yaml`), 'utf8')).steps || {};

for (const name of ['local-merge-pipeline', 'pr-pipeline']) {
  test(`#425 fragments/${name}.yaml has a clean_history step whose output is the clean commits' messages`, () => {
    const step = fragment(name).clean_history;
    assert.ok(step, `fragments/${name}.yaml has clean_history`);
    const commits = step.output_schema?.properties?.commits;
    assert.equal(commits?.type, 'array', 'output.commits is an array');
    assert.equal((commits.items?.required || []).includes('message'), true, 'each commit has a message');
  });
}

test('#425 pr-pipeline clean_history force-pushes a PR under review with lease and says the history was tidied', () => {
  const prompt = String(fragment('pr-pipeline').clean_history?.prompt || '');
  assert.match(prompt, /--force-with-lease/);
  assert.match(prompt, /tid(y|ied)/i);
});

// ---- composed workflows -----------------------------------------------------------------------------

for (const name of ['feature', 'fix']) {
  test(`#425 composed local ${name}: the change lands only through clean_history`, (t) => {
    assertLocalCleans(composed(t, LOCAL, name), `local ${name}`);
  });
  test(`#425 composed remote ${name} (ci pr+release): clean_history comes before ci`, (t) => {
    assertRemoteCleans(composed(t, REMOTE, name), `remote ${name}`, 'ci');
  });
  test(`#425 composed remote ${name} (ci none): clean_history comes before pr_open`, (t) => {
    assertRemoteCleans(composed(t, { ...REMOTE, ci: 'none' }, name), `remote ${name} ci none`, 'pr_open');
  });
  test(`#425 composed fork ${name}: clean_history comes before ci`, (t) => {
    assertRemoteCleans(composed(t, { ...REMOTE, mode: 'fork' }, name), `fork ${name}`, 'ci');
  });
}

// ---- bundled workflows --------------------------------------------------------------------------------

for (const name of ['feature', 'fix']) {
  test(`#425 bundled ${name}.yaml: the local merge goes through clean_history`, () => {
    assertLocalCleans(bundled(name), `${name}.yaml`);
  });
  test(`#425 bundled ${name}.yaml: the PR/MR opens only after clean_history`, () => {
    const wf = bundled(name);
    assertRemoteCleans(wf, `${name}.yaml`, 'ci');
    assertRemoteCleans(wf, `${name}.yaml`, 'pr_open');
  });
}

// ---- if_step (load.js expandFragments) and the way back from ci / pr_open ----------------------------

const evalExpr = (expr, scope) => require('../../engine/run/templates').evalExpr(String(expr ?? 'true'), scope);
const firstTransition = (wf, id, scope) => (stepOf(wf, id).transitions || []).find((tr) => evalExpr(tr.when, scope));
const REMOTE_SCOPE = { inputs: { mode: 'remote', ci: 'pr+release', base_branch: 'main', parent_branch: '' }, steps: {} };

for (const name of ['feature', 'fix']) {
  test(`#425 bundled ${name}.yaml: ci and pr_open with wip_commits (the engine's wip_guard) go back to clean_history, no if_step left`, () => {
    const wf = bundled(name);
    for (const id of ['ci', 'pr_open']) {
      assert.equal(stepOf(wf, id).wip_guard, true, `${id} is guarded`);
      assert.equal(firstTransition(wf, id, { ...REMOTE_SCOPE, output: { wip_commits: true, wip: [] } })?.goto, 'clean_history', id);
      assert.deepEqual(all(wf).filter((x) => 'if_step' in x.t).map((x) => x.from), [], 'the loader drops the if_step key');
    }
  });
}

// the bundled workflow without its clean_history step (the steps that went there go to ci instead)
function withoutCleanHistory(t) {
  const wf = yaml.load(fs.readFileSync(path.join(ROOT, 'workflows', 'feature.yaml'), 'utf8'));
  wf.steps = wf.steps.filter((s) => s.id !== 'clean_history');
  const redirect = (v) => {
    if (Array.isArray(v)) {
      for (let i = v.length - 1; i >= 0; i--) if (v[i] === 'clean_history') v.splice(i, 1); else redirect(v[i]);
    } else if (v && typeof v === 'object') {
      if (v.goto === 'clean_history') v.goto = 'ci';
      Object.values(v).forEach(redirect);
    }
  };
  redirect(wf);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wfc-425-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const file = path.join(dir, 'feature.yaml');
  fs.writeFileSync(file, yaml.dump(wf));
  return loadWorkflow(file);
}

test('#425 if_step: a workflow without clean_history loads pr-pipeline\'s ci and pr_open without the way back to it', (t) => {
  const wf = withoutCleanHistory(t);
  for (const id of ['ci', 'pr_open']) {
    const ts = [...transitionsOf(stepOf(wf, id))];
    assert.ok(ts.length, `${id} keeps its other transitions`);
    assert.equal(ts.some((x) => x.goto === 'clean_history' || 'if_step' in x || String(x.when).includes('wip_commits')), false, id);
  }
});
