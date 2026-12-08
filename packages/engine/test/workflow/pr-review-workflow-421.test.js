// #421 the bundled workflow of the review of a person's PR (workflows/pr-review.yaml): the code reviewer and the
// UI Reviewer, the PR's url and the review's budget as inputs, and never a merge. Acceptance tests, written before
// the code: the workflow is loaded inside each test.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..', '..', '..');
const FILE = path.join(root, 'workflows', 'pr-review.yaml');

const loadBundled = () => {
  assert.equal(fs.existsSync(FILE), true, 'workflows/pr-review.yaml exists');
  return require('../../engine/workflow').loadWorkflow(FILE);
};
const skillsOf = (agent) => [].concat(agent?.skills ?? []);

test('#421 pr-review.yaml loads', () => {
  const wf = loadBundled();
  assert.equal(typeof wf, 'object');
});

test('#421 pr-review.yaml has a reviewer with the code-review skill', () => {
  const wf = loadBundled();
  assert.equal(skillsOf(wf.agents?.reviewer).includes('code-review'), true, `its agents: ${JSON.stringify(Object.keys(wf.agents || {}))}`);
});

test('#421 pr-review.yaml has a ui_reviewer with the ui-conventions skill', () => {
  const wf = loadBundled();
  assert.equal(skillsOf(wf.agents?.ui_reviewer).includes('ui-conventions'), true, `its agents: ${JSON.stringify(Object.keys(wf.agents || {}))}`);
});

test('#421 pr-review.yaml takes the PR\'s url and the review\'s budget as inputs', () => {
  const wf = loadBundled();
  const names = Object.keys(wf.inputs || {});
  assert.deepEqual([names.includes('pr_url'), names.includes('budget_usd')], [true, true], `its inputs: ${JSON.stringify(names)}`);
});

test('#421 pr-review.yaml never merges (no merge command, no auto_merge)', () => {
  assert.equal(fs.existsSync(FILE), true, 'workflows/pr-review.yaml exists');
  const raw = fs.readFileSync(FILE, 'utf8');
  assert.deepEqual([raw.includes('requestMergeCommand'), raw.includes('auto_merge')], [false, false]);
});
