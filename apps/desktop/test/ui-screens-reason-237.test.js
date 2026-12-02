// Acceptance tests for #237: a UI change with no visible effect skips the "list your screens" return
// in the repository's own tests-first workflows (.craftorio/workflows/ai-development-local-hero.yaml and
// ai-development-remote-hero.yaml). Three routes after a committed develop turn that changed files
// under the UI folders and listed no screen (`screenshots: []`):
// - develop answers `no_screens_reason` (no visible change): the run goes on, never back to develop,
//   and the reason reaches the UI reviewer;
// - the changed files are in a screen's views folder (fronts/<front>/views/<view>/): the screens are
//   derived and captured (developer_screenshots) without asking develop;
// - neither: back to develop once, as before (#670).
// The seam: the workflow as loaded, its transitions evaluated in the run's scope, and its prompts rendered.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow, evalExpr } = require('@craftorio/engine/engine/workflow');
const { render } = require('@craftorio/engine/engine/run/templates');

const ROOT = path.join(__dirname, '..', '..', '..');
const WORKFLOWS = ['ai-development-local-hero.yaml', 'ai-development-remote-hero.yaml'];
const load = (file) => loadWorkflow(path.join(ROOT, '.craftorio', 'workflows', file));
const DEFAULTS = (wf) => Object.fromEntries(Object.entries(wf.inputs || {}).filter(([, v]) => v && 'default' in v).map(([k, v]) => [k, v.default]));
// this repository's UI folders (#588)
const REPO_UI = ['packages/ui-kit/', 'fronts/', 'apps/desktop/renderer/', 'apps/web/renderer/'];
const REASON = 'Only a data-testid was added to the run card: nothing a person sees changes.';
const step = (wf, id) => wf.steps.find((s) => s.id === id);

// the secret scan and the dependency check are followed to where a pass sends the run (vars.after_scan)
const PASS_THROUGH = ['dependency_check', 'secret_scan'];
function firstGoto(wf, st, scope) {
  const tr = st.transitions.find((x) => x.when === undefined || evalExpr(x.when, scope));
  if (!tr || !PASS_THROUGH.includes(tr.goto)) return tr && tr.goto;
  return firstGoto(wf, step(wf, tr.goto), { ...scope, vars: { ...scope.vars, ...tr.set }, output: { status: 'pass' } });
}

// the run's state when a committed develop turn is routed, first time (no return yet); `extra` is
// added to develop's answer (no_screens_reason)
function scope(wf, { files, extra = {}, output, vars = {} }) {
  const develop = { committed: true, branch: 'feat', summary: 's', test_notes: 't', left_out: [], issues: [], files_changed: files, screenshots: [], ...extra };
  return {
    inputs: { ...DEFAULTS(wf), mode: 'auto', screenshots: 'changed', issues: [], check_command: '', base_branch: 'main', task: 't', ui_folders: REPO_UI },
    vars,
    steps: { develop: { output: develop } },
    output: output || develop,
    previous_step: 'develop',
  };
}
// every step that routes a committed change the way develop does
const ROUTES = [
  ['develop', undefined],
  ['testid_check', { kind: 'test_ids', status: 'pass', missing: [] }],
  ['baseline_check', { status: 'pass', missing: [] }],
];

for (const file of WORKFLOWS) {
  test(`${file} (#237): develop's answer declares no_screens_reason next to screenshots`, () => {
    const wf = load(file);
    const props = step(wf, 'develop').output_schema?.properties || {};
    assert.ok(props.screenshots, 'develop still answers screenshots');
    assert.ok(props.no_screens_reason, 'develop may answer no_screens_reason');
    assert.equal(props.no_screens_reason.type, 'string');
  });

  test(`${file} (#237): the develop prompt tells the developer to answer no_screens_reason for a UI change with no visible effect`, () => {
    const wf = load(file);
    assert.match(String(step(wf, 'develop').prompt), /no_screens_reason/);
  });

  test(`${file} (#237): UI files changed with no screen but a no_screens_reason go on without the return to develop`, () => {
    const wf = load(file);
    const files = ['packages/ui-kit/style.css', 'packages/engine/engine/workflow.js'];
    for (const [id, output] of ROUTES) {
      const to = firstGoto(wf, step(wf, id), scope(wf, { files, extra: { no_screens_reason: REASON }, output }));
      assert.ok(to, `${id} has a route`);
      assert.notEqual(to, 'develop', `${id} does not send develop back for its screens`);
    }
  });

  test(`${file} (#237): an empty or blank no_screens_reason still sends develop back once`, () => {
    const wf = load(file);
    const files = ['packages/ui-kit/style.css'];
    for (const reason of ['', '   ']) {
      assert.equal(firstGoto(wf, step(wf, 'develop'), scope(wf, { files, extra: { no_screens_reason: reason } })), 'develop', `reason ${JSON.stringify(reason)}`);
    }
  });

  test(`${file} (#237): files changed in a screen's views folder with no screen listed are captured without asking develop`, () => {
    const wf = load(file);
    for (const changed of ['fronts/build/views/run/run.js', 'fronts\\plan\\views\\board\\board.js']) {
      for (const [id, output] of ROUTES) {
        const to = firstGoto(wf, step(wf, id), scope(wf, { files: ['packages/engine/engine/workflow.js', changed], output }));
        assert.equal(to, 'developer_screenshots', `${id}: ${changed} is captured`);
      }
    }
  });

  test(`${file} (#237, #670): UI files changed with no screen, no reason and no views folder still go back to develop once`, () => {
    const wf = load(file);
    const files = ['packages/ui-kit/style.css'];
    for (const [id, output] of ROUTES) {
      assert.equal(firstGoto(wf, step(wf, id), scope(wf, { files, output })), 'develop', `${id} sends develop back`);
    }
    // once: after the return, the run goes on to the capture
    assert.equal(firstGoto(wf, step(wf, 'develop'), scope(wf, { files, vars: { ui_screens_returned: 'yes' } })), 'developer_screenshots');
  });

  test(`${file} (#237): the UI reviewer reads develop's no_screens_reason`, () => {
    const wf = load(file);
    const s = { ...scope(wf, { files: ['packages/ui-kit/style.css'], extra: { no_screens_reason: REASON } }), previous_step: 'developer_screenshots', agent: 'ui_reviewer' };
    const text = render(step(wf, 'code_review').prompt, s);
    assert.ok(text.includes(REASON), 'the reason is in the ui_reviewer\'s prompt');
  });
}
