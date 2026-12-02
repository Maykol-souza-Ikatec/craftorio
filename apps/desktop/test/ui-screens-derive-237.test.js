// #237 internals: the hero workflows' developer_screenshots derives the screens of the changed views
// folders (derive_views: true) and sends develop back once when none of them could be captured and
// develop listed no screen nor gave a reason (a views folder the screenshot command has no view for).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow, evalExpr } = require('@craftorio/engine/engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..');
const step = (wf, id) => wf.steps.find((s) => s.id === id);
const firstGoto = (st, scope) => st.transitions.find((t) => t.when === undefined || evalExpr(t.when, scope))?.goto;

for (const file of ['ai-development-local-hero.yaml', 'ai-development-remote-hero.yaml']) {
  const wf = loadWorkflow(path.join(ROOT, '.craftorio', 'workflows', file));
  const shots = step(wf, 'developer_screenshots');
  const scope = ({ develop = {}, output, vars = {} }) => ({
    inputs: { screenshots: 'changed', mode: 'auto', task: 't', check_command: '', ui_folders: ['fronts/'] },
    vars,
    worktree_dir: '',
    steps: { develop: { output: { files_changed: ['fronts/build/views/runchat/a.js'], screenshots: [], ...develop } } },
    output,
  });
  const failed = { taken: 0, errors: [{ name: 'runchat-derived', error: 'Unknown view' }] };

  test(`${file} (#237): developer_screenshots derives the views`, () => {
    assert.equal(shots.derive_views, true);
  });

  test(`${file} (#237): derived screens that all failed send develop back once`, () => {
    assert.equal(firstGoto(shots, scope({ output: failed })), 'develop');
    assert.equal(shots.transitions.find((t) => t.goto === 'develop' && t.set?.ui_screens_returned).set.ui_screens_returned, 'yes');
    assert.notEqual(firstGoto(shots, scope({ output: failed, vars: { ui_screens_returned: 'yes' } })), 'develop', 'once');
  });

  test(`${file} (#237): a reason, a listed screen, a capture taken or a simulated run go on`, () => {
    assert.notEqual(firstGoto(shots, scope({ output: failed, develop: { no_screens_reason: 'a helper' } })), 'develop');
    assert.notEqual(firstGoto(shots, scope({ output: failed, develop: { screenshots: [{ name: 'a', caption: 'c', args: [] }] } })), 'develop');
    assert.notEqual(firstGoto(shots, scope({ output: { taken: 2, errors: [failed.errors[0]] } })), 'develop');
    assert.notEqual(firstGoto(shots, scope({ output: { taken: 0, errors: [] } })), 'develop');
  });
}
