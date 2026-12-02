'use strict';
// #238 (review round 1): the way back of an incomplete review table asks for the whole answer again,
// keeping the first commit (committed, commit_sha, files_changed, screenshots), and a later develop
// turn sees the Warm Up's reuse list it answers `reuse` for.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow, render } = require('../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..');
const stepOf = (wf, id) => wf.steps.find((s) => s.id === id);
const DEFAULTS = (wf) => Object.fromEntries(Object.entries(wf.inputs || {}).filter(([, v]) => v && typeof v === 'object' && 'default' in v).map(([k, v]) => [k, v.default]));

const previous = {
  committed: true, branch: 'feat', summary: 'Did it.', test_notes: 't', left_out: [], issues: [],
  files_changed: ['apps/desktop/renderer/gate.js'], commit_sha: 'def5678',
  screenshots: [{ name: '238-gate-default', caption: 'The gate', args: ['--view', 'gates'] }],
  requirements: [{ criterion: 'The gate shows the failing guard', evidence: null }],
  reuse: [],
};

function wayBackPrompt(wf) {
  return render(stepOf(wf, 'develop').prompt, {
    agent: 'developer', run_dir: 'C:/runs/r1', previous_step: 'develop', test_map: 'C:/runs/r1/test-map.md',
    inputs: { ...DEFAULTS(wf), task: 'Guards fail the step', base_branch: 'main', issues: [], screenshots: 'changed', mode: 'auto' },
    vars: { table_returned: 'yes' }, loop: { iteration: 0 },
    steps: {
      acceptance_tests: { output: { branch: 'feat', tests_added: ['packages/engine/test/x.test.js'], committed: true, commit: 'abc1234', criteria: [], affected_tests: [] } },
      warm_up: { output: { map: 'm', reuse: [{ name: 'shellArg', path: 'packages/engine/engine/run/shell.js', line: 12, what: 'quotes an argument' }] } },
      develop: { output: previous },
    },
  });
}

for (const name of ['ai-development-local-hero.yaml', 'ai-development-remote-hero.yaml']) {
  test(`#238 ${name}: the table's way back keeps the first commit and lists the Warm Up's reuse items`, () => {
    const prompt = wayBackPrompt(loadWorkflow(path.join(ROOT, '.craftorio', 'workflows', name)));
    assert.ok(prompt.includes('The gate shows the failing guard'), 'the incomplete row');
    assert.match(prompt, /Answer again in full/);
    assert.ok(prompt.includes('commit_sha: def5678'));
    assert.ok(prompt.includes('apps/desktop/renderer/gate.js'));
    assert.ok(prompt.includes('238-gate-default'));
    assert.ok(prompt.includes('`shellArg` (packages/engine/engine/run/shell.js:12)'), 'the reuse list on a later turn');
  });
}
