// #148: requirements_left_out's "continue" on the light path, checked on the loaded workflows (no run).
// In a validated run (Feature: inputs.validation) with screenshots on, no rule check and no expected docs,
// the light path skips the screenshots and still reaches the owner's gate through the secret scan
// (after_scan: gate); an auto run goes on to the review. #306: the repository's own AI Development hero
// copies are gone; the bundled Feature workflow in Local and in Remote mode is what they became.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow, evalExpr } = require('../../engine/workflow');

const root = path.join(__dirname, '..', '..', '..', '..');
const FEATURE = path.join(root, 'workflows', 'feature.yaml');
const FILES = [
  { file: FEATURE, validated: { validation: 'validated' }, auto: { validation: 'auto' } },
  { file: FEATURE, label: 'local mode', validated: { mode: 'local', validation: 'validated' }, auto: { mode: 'local', validation: 'auto' } },
  { file: FEATURE, label: 'remote mode', validated: { mode: 'remote', validation: 'validated' }, auto: { mode: 'remote', validation: 'auto' } },
];

const DEVELOP = { committed: true, branch: 'feat', files_changed: ['docs/guide.md'], screenshots: [], issues: [], left_out: [{ requirement: 'R1' }] };

function nextOf(wf, scope) {
  const step = wf.steps.find((s) => s.id === 'requirements_left_out');
  return (step.transitions || []).find((x) => x.when === undefined || evalExpr(x.when, scope)) || null;
}

function scopeFor(modeInputs) {
  return {
    choice: 'continue',
    inputs: { task: 'Fix a typo in the guide', issues: [], route: 'light', complexity: 1, screenshots: 'changed', ui_folders: ['packages/ui-kit'], check_command: '', ...modeInputs },
    vars: {}, worktree_dir: '',
    steps: { develop: { output: DEVELOP, outputs: [DEVELOP] } },
  };
}

for (const { file, label, validated, auto } of FILES) {
  const name = label ? `${path.basename(file)} (${label})` : path.basename(file);
  test(`#148 ${name}: a validated light run whose developer left requirements out goes to the secret scan, then the owner's gate`, () => {
    const tr = nextOf(loadWorkflow(file), scopeFor(validated));
    assert.ok(tr, 'no transition taken');
    assert.equal(tr.goto, 'secret_scan');
    assert.equal(tr.set && tr.set.after_scan, 'gate');
  });

  test(`#148 ${name}: an auto light run whose developer left requirements out goes to the secret scan, then the review`, () => {
    const tr = nextOf(loadWorkflow(file), scopeFor(auto));
    assert.ok(tr, 'no transition taken');
    assert.equal(tr.goto, 'secret_scan');
    assert.equal(tr.set && tr.set.after_scan, 'review');
  });
}
