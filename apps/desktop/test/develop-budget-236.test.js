// Acceptance tests for #236: develop's request budget (max_requests, #302) follows the issue's
// complexity in the repository's own tests-first workflows (.craftorio/workflows/ai-development-
// local-hero.yaml and ai-development-remote-hero.yaml). Develop's first visit gets 40 below
// complexity 3 and 60 at 3 and above; an unknown complexity (0 or missing, every roadmap item today)
// gets the complexity-3 budget; a fix round (develop visited again) keeps 40.
// The seam: the budget the engine renders for the developer's develop turn, from the workflow as
// loaded and the run's template scope (inputs, steps.<id>.visits counted before the turn starts).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow } = require('@craftorio/engine/engine/workflow');
const { render } = require('@craftorio/engine/engine/run/templates');

const ROOT = path.join(__dirname, '..', '..', '..');
const WORKFLOWS = ['ai-development-local-hero.yaml', 'ai-development-remote-hero.yaml'];
const DEFAULTS = (wf) => Object.fromEntries(Object.entries(wf.inputs || {}).filter(([, v]) => v && 'default' in v).map(([k, v]) => [k, v.default]));

// The develop turn's max_requests: the step's own value when it has one, else the developer agent's
// (over the workflow's defaults), rendered in the run's scope for this complexity and visit of develop.
function developBudget(file, { complexity, visit = 1, output } = {}) {
  const wf = loadWorkflow(path.join(ROOT, '.craftorio', 'workflows', file));
  const develop = wf.steps.find((s) => s.id === 'develop');
  assert.equal(develop.agent, 'developer');
  const agent = { ...(wf.defaults || {}), ...wf.agents.developer };
  const raw = develop.max_requests ?? agent.max_requests;
  assert.notEqual(raw, undefined, `${file}: develop has a max_requests`);
  const inputs = DEFAULTS(wf);
  if (complexity === undefined) delete inputs.complexity;
  else inputs.complexity = complexity;
  const steps = Object.fromEntries(wf.steps.map((s) => [s.id, { visits: 0, output: null, outputs: [] }]));
  steps.develop = { visits: visit, output: output !== undefined ? output : (visit > 1 ? { committed: true } : null), outputs: [] };
  const text = render(String(raw), { inputs, steps, vars: {} }).trim();
  assert.match(text, /^\d+$/, `${file}: max_requests renders to a whole number (got "${text}")`);
  return Number(text);
}

for (const file of WORKFLOWS) {
  test(`${file} (#236): develop's first visit gets 40 requests below complexity 3`, () => {
    assert.equal(developBudget(file, { complexity: 1 }), 40);
    assert.equal(developBudget(file, { complexity: 2 }), 40);
  });

  test(`${file} (#236): develop's first visit gets 60 requests at complexity 3 and above`, () => {
    assert.equal(developBudget(file, { complexity: 3 }), 60);
    assert.equal(developBudget(file, { complexity: 4 }), 60);
    assert.equal(developBudget(file, { complexity: 5 }), 60);
  });

  test(`${file} (#236): an unknown complexity (0 or missing) gets the complexity-3 budget`, () => {
    assert.equal(developBudget(file, { complexity: 0 }), 60, 'complexity 0 (the default)');
    assert.equal(developBudget(file, { complexity: undefined }), 60, 'no complexity input');
  });

  test(`${file} (#236): a fix round (develop visited again) keeps 40 requests, whatever the complexity`, () => {
    assert.equal(developBudget(file, { complexity: 5, visit: 2 }), 40);
    assert.equal(developBudget(file, { complexity: 3, visit: 3 }), 40);
    assert.equal(developBudget(file, { complexity: 0, visit: 2 }), 40);
    assert.equal(developBudget(file, { complexity: 1, visit: 2 }), 40);
  });

  // review round: cases the acceptance tests left open
  test(`${file} (#236): a complexity given as text (--input complexity=4) reads as the number`, () => {
    assert.equal(developBudget(file, { complexity: '2' }), 40);
    assert.equal(developBudget(file, { complexity: '4' }), 60);
    assert.equal(developBudget(file, { complexity: '0' }), 60, 'text "0" is unknown complexity');
    assert.equal(developBudget(file, { complexity: '' }), 60, 'an empty value is unknown complexity');
  });

  test(`${file} (#236): a later step that delegates a fix to the developer (develop answered once) gets 40`, () => {
    assert.equal(developBudget(file, { complexity: 5, visit: 1, output: { committed: true } }), 40);
    assert.equal(developBudget(file, { complexity: 0, visit: 1, output: { committed: true } }), 40);
  });

  test(`${file} (#236): a first-visit turn cut by its budget continues with the complexity budget (no output yet)`, () => {
    assert.equal(developBudget(file, { complexity: 4, visit: 1, output: null }), 60);
    assert.equal(developBudget(file, { complexity: 2, visit: 1, output: null }), 40);
  });
}
