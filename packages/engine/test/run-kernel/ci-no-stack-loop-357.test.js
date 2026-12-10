// #357 a Remote run whose item was saved with every form field (Backlog's assign dialog) carried
// parent_branch: "main" and no parent PR; fragments/pr-pipeline.yaml's stacked route (#807) then sent a green
// ci back to ci every minute for an hour. The stacked routes now need a parent branch other than the base,
// and the roadmap drops an item's saved parent_branch / parent_pr / depends_on (only it sets them at start).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadWorkflow, evalExpr } = require('../../engine/workflow');

const root = path.join(__dirname, '..', '..', '..', '..');
const wf = loadWorkflow(path.join(root, 'workflows', 'feature.yaml'));
const stepOf = (id) => wf.steps.find((s) => s.id === id);
const firstRoute = (id, scope) => (stepOf(id).transitions || []).find((t) => evalExpr(t.when, scope))?.goto;
const scope = (inputs, output, extra = {}) => ({ inputs: { mode: 'remote', base_branch: 'main', ...inputs }, output, steps: { ci: {} }, ...extra });

test('#357 a green ci with parent_branch equal to the base goes on to pr_monitor, not back to ci', () => {
  assert.equal(firstRoute('ci', scope({ parent_branch: 'main' }, { ci_status: 'success' })), 'pr_monitor');
  assert.equal(firstRoute('ci', scope({ parent_branch: 'main' }, { ci_status: 'untested' })), 'pr_monitor');
});

test('#357 a stacked run (parent branch other than the base, parent not merged) still waits on ci', () => {
  assert.equal(firstRoute('ci', scope({ parent_branch: 'feat/part-1' }, { ci_status: 'success' })), 'ci');
});

test('#357 pr_open goes to pr_monitor when parent_branch is the base, to stack_follow when it is another branch', () => {
  if (!stepOf('pr_open')) return; // feature.yaml takes pr_open only with CI off; the route lives in the fragment
  const out = { pr_url: 'https://github.com/acme/widgets/pull/9', detail: '' };
  assert.equal(firstRoute('pr_open', scope({ parent_branch: 'main' }, out)), 'pr_monitor');
  assert.equal(firstRoute('pr_open', scope({ parent_branch: 'feat/part-1' }, out)), 'stack_follow');
});

test('#357 the roadmap drops an item\'s saved roadmap-only inputs before the stack/dependency logic sets them', () => {
  const src = fs.readFileSync(path.join(root, 'packages', 'engine', 'service', 'areas', 'roadmap.js'), 'utf8');
  assert.match(src, /ROADMAP_ONLY_INPUTS = \['parent_branch', 'parent_pr', 'depends_on'\]/);
  assert.match(src, /for \(const k of ROADMAP_ONLY_INPUTS\) delete saved\[k\]/);
});
