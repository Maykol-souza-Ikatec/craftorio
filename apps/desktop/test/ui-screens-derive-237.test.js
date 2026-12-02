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

  test(`${file} (#237): back from developer_screenshots with nothing captured, the develop prompt shows the capture's message`, () => {
    const { render } = require('@craftorio/engine/engine/run/templates');
    const DEFAULTS = Object.fromEntries(Object.entries(wf.inputs || {}).filter(([, v]) => v && 'default' in v).map(([k, v]) => [k, v.default]));
    const message = 'runchat-derived: Unknown view runchat';
    const text = render(step(wf, 'develop').prompt, {
      inputs: { ...DEFAULTS, task: 't', issues: [], ui_folders: ['fronts/'] },
      vars: { ui_screens_returned: 'yes' },
      previous_step: 'developer_screenshots',
      run_dir: 'r',
      steps: {
        develop: { output: { committed: true, files_changed: ['fronts/build/views/runchat/a.js'], screenshots: [] } },
        developer_screenshots: { output: { taken: 0, errors: failed.errors, message } },
      },
    });
    assert.ok(text.includes(message), 'the capture\'s message is in the prompt');
    assert.match(text, /no_screens_reason/, 'the developer may answer a reason instead');
  });

  // mixed change: one UI file in a views folder and one outside any: develop still lists its screens,
  // at every step that routes a committed change the way develop does
  test(`${file} (#237): a UI file outside the views folders next to one inside still sends develop back once, at develop, testid_check and baseline_check`, () => {
    const files = ['fronts/build/views/run/run.js', 'packages/ui-kit/style.css'];
    const DEFAULTS = Object.fromEntries(Object.entries(wf.inputs || {}).filter(([, v]) => v && 'default' in v).map(([k, v]) => [k, v.default]));
    const develop = { committed: true, branch: 'feat', summary: 's', test_notes: 't', left_out: [], issues: [], files_changed: files, screenshots: [] };
    const routeScope = (output, vars = {}) => ({
      inputs: { ...DEFAULTS, mode: 'auto', screenshots: 'changed', issues: [], check_command: '', base_branch: 'main', task: 't', ui_folders: ['packages/ui-kit/', 'fronts/'] },
      vars, worktree_dir: '', steps: { develop: { output: develop } }, output: output || develop, previous_step: 'develop',
    });
    for (const [id, output] of [['develop', undefined], ['testid_check', { kind: 'test_ids', status: 'pass', missing: [] }], ['baseline_check', { status: 'pass', missing: [] }]]) {
      assert.equal(firstGoto(step(wf, id), routeScope(output)), 'develop', `${id} sends develop back`);
      assert.notEqual(firstGoto(step(wf, id), routeScope(output, { ui_screens_returned: 'yes' })), 'develop', `${id}: once`);
    }
  });
}
