// #282 the light Chore and Style workflows (workflows/chore.yaml, workflows/style.yaml), checked without a
// whole run: the definitions, their steps and models, their transitions. Acceptance tests written before
// the code: each workflow is loaded inside each test (the files do not exist yet).
// Contract assumed by these tests:
// - chore: a developer agent step, then the project's rule checks (a `check` step), then the suite (a
//   `suite` step), then the work lands (DefaultWorkflow.ending is not null); no test writer, no screenshots,
//   no visual baselines; a review step reached only on a condition (when the change touches production
//   code), never by every run; every agent runs a cheaper model than Opus by default.
// - style: no agent on the way to the merge when the formatter does all of it (every step of the happy path is
//   a machine step, each reporting `status: 'pass'`); the formatter's fix, then a `format_check` step (the
//   format-only proof, engine/format-only.js), then a `suite` step, then the merge; a `format_check` that
//   fails (the diff changes logic: a refactor) stops the run as failed at `end`.
// - both are the bundled workflows of their kind (#278: KIND_DEFAULTS names them after the kind).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadWorkflow, evalExpr } = require('../../engine/workflow');
const { MACHINE_STEP_TYPES } = require('../../engine/run/load');
const DefaultWorkflow = require('@craftorio/shared/default-workflow');

const root = path.join(__dirname, '..', '..', '..', '..');
const fileOf = (name) => path.join(root, 'workflows', `${name}.yaml`);
const load = (name) => loadWorkflow(fileOf(name));
const isMachine = (step) => MACHINE_STEP_TYPES.includes(step.type);
const defaultsOf = (wf) => Object.fromEntries(Object.entries(wf.inputs || {}).map(([k, v]) => [k, v?.default]));

// The steps a run walks when every machine step passes (output.status 'pass'), from the first step to `end`
// or to the first agent or gate step; the transitions it took. `inputs` over the workflow's defaults.
function happyPath(wf, inputs = {}) {
  const ctx = { inputs: { ...defaultsOf(wf), ...inputs }, vars: {}, steps: {} };
  const visited = [];
  const taken = [];
  let step = wf.steps[0];
  for (let i = 0; step && i < 20; i += 1) {
    visited.push(step);
    if (!isMachine(step) || step.type === 'human_approval') break;
    const output = { status: 'pass' };
    const tr = (step.transitions || []).find((t) => evalExpr(t.when, { ...ctx, output }));
    if (!tr) break;
    taken.push(tr);
    ctx.steps[step.id] = { output };
    if (tr.goto === 'end') break;
    step = wf.steps.find((s) => s.id === tr.goto);
  }
  return { visited, taken };
}

test('#282 chore and style: the bundled workflows load, named after their kind, in Code & Build', () => {
  for (const name of ['chore', 'style']) {
    const wf = load(name);
    assert.equal(wf.metadata.name, name);
    assert.equal(wf.metadata.category, 'build', `${name} is a build workflow`);
    for (const input of ['task', 'repo_path']) assert.ok(wf.inputs[input], `${name}: input "${input}"`);
  }
});

test('#282 chore and style: each kind runs its own bundled workflow, without the Feature fallback', () => {
  const files = fs.readdirSync(path.join(root, 'workflows')).filter((f) => f.endsWith('.yaml'));
  for (const kind of ['chore', 'style']) {
    const got = DefaultWorkflow.kindWorkflow({}, null, kind, files);
    assert.equal(got.file, `${kind}.yaml`, `${kind} work runs ${kind}.yaml`);
    assert.equal(got.fallback, null);
  }
});

test('#282 chore: develop, then the rule checks, then the suite, and the work lands', () => {
  const wf = load('chore');
  const ids = wf.steps.map((s) => s.id);
  const develop = wf.steps.findIndex((s) => !isMachine(s) && s.agent === 'developer');
  const check = wf.steps.findIndex((s) => s.type === 'check');
  const suite = wf.steps.findIndex((s) => s.type === 'suite');
  assert.ok(develop >= 0, `a developer step in ${ids.join(', ')}`);
  assert.ok(check > develop, 'the rule checks come after the developer');
  assert.ok(suite > check, 'the suite comes after the rule checks');
  assert.notEqual(DefaultWorkflow.ending(wf, {}), null, 'a chore run merges its work (or opens its PR)');
});

test('#282 chore: no acceptance tests, screenshots or visual baselines', () => {
  const wf = load('chore');
  assert.equal(Object.hasOwn(wf.agents || {}, 'test_writer'), false, 'no test writer');
  const types = wf.steps.map((s) => s.type).filter(Boolean);
  for (const type of ['screenshots', 'visual_baselines']) assert.equal(types.includes(type), false, `no ${type} step`);
});

test('#282 chore: a cheap model by default: no agent runs Opus', () => {
  const wf = load('chore');
  const models = Object.entries(wf.agents || {}).map(([name, a]) => `${name}:${a.model}`);
  assert.ok(models.length > 0);
  for (const m of models) {
    assert.doesNotMatch(m, /opus/i, `${m} is not Opus`);
    assert.match(m, /sonnet|haiku/i, `${m} is a cheap model`);
  }
});

test('#282 chore: the review is reached only on a condition, and the run can go on to the suite without it', () => {
  const wf = load('chore');
  const review = wf.steps.find((s) => !isMachine(s) && /review/i.test(`${s.id} ${s.agent}`));
  assert.ok(review, 'chore keeps a review for a change of production code');
  const into = wf.steps.flatMap((s) => (s.transitions || []).filter((t) => t.goto === review.id).map((t) => ({ from: s, t })));
  assert.ok(into.length > 0, 'some step goes to the review');
  for (const { from, t } of into) {
    if (from.type === 'human_approval' || from.id === review.id) continue;
    assert.ok(t.when && String(t.when).trim() !== 'true', `${from.id} → ${review.id} is conditional`);
  }
  const suiteIds = wf.steps.filter((s) => s.type === 'suite').map((s) => s.id);
  const skips = into.some(({ from }) => (from.transitions || []).some((t) => suiteIds.includes(t.goto)));
  assert.ok(skips, 'the step that may go to the review may also go straight to the suite');
});

test('#282 style: no agent on the way to the merge when the formatter does all of it', () => {
  const wf = load('style');
  const { visited, taken } = happyPath(wf, wf.inputs.mode ? { mode: 'local' } : {});
  const names = visited.map((s) => `${s.id}(${s.type || s.agent})`).join(' → ');
  for (const step of visited) assert.ok(isMachine(step) && step.type !== 'human_approval', `${names}: ${step.id} needs no agent and no gate`);
  assert.equal(taken.at(-1)?.goto, 'end', `${names} reaches the end`);
  assert.equal(taken.at(-1)?.status ?? null, null, 'a happy run is not failed');
  assert.notEqual(DefaultWorkflow.ending(wf, {}), null, 'a style run merges its work');
});

test('#282 style: the format-only proof comes before the quick suite on the way to the merge', () => {
  const wf = load('style');
  const { visited } = happyPath(wf, wf.inputs.mode ? { mode: 'local' } : {});
  const types = visited.map((s) => s.type);
  assert.ok(types.includes('format_check'), `format_check in ${types.join(', ')}`);
  assert.ok(types.includes('suite'), `suite in ${types.join(', ')}`);
  assert.ok(types.indexOf('format_check') < types.indexOf('suite'), 'the proof comes before the suite');
  assert.ok(types.indexOf('format_check') > 0, 'the formatter runs before the proof');
});

test('#282 style: a diff that changes logic (format_check fails) stops the run as failed', () => {
  const wf = load('style');
  const check = wf.steps.find((s) => s.type === 'format_check');
  assert.ok(check, 'a format_check step');
  const ctx = { inputs: defaultsOf(wf), vars: {}, steps: {}, output: { status: 'fail', reason: 'src/a.js changes logic: a refactor', files: ['src/a.js'] } };
  const tr = (check.transitions || []).find((t) => evalExpr(t.when, ctx));
  assert.ok(tr, 'a transition for a failed proof');
  assert.equal(tr.goto, 'end');
  assert.equal(tr.status, 'failed');
  assert.equal(tr.merge ?? null, null, 'nothing merges');
});

test('#282 format_check is a step the engine runs without an agent', () => {
  assert.ok(MACHINE_STEP_TYPES.includes('format_check'));
});
