// #236 / #306: develop's request budget (max_requests, #302). #236 made it follow the issue's complexity
// (40 below complexity 3, 60 at 3 and above on a first visit) in the repository's own hero copies
// (.craftorio/workflows/ai-development-*-hero.yaml). #306 removed those copies: the repository runs on the
// bundled workflows/feature.yaml, whose developer has #302's flat budget, 40 requests a turn. These tests
// pin what the bundled workflow really gives develop: 40 on every visit, whatever the complexity.
// The seam: the budget the engine renders for the developer's develop turn, from the workflow as
// loaded and the run's template scope (inputs, steps.<id>.visits counted before the turn starts).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow } = require('@craftorio/engine/engine/workflow');
const { render } = require('@craftorio/engine/engine/run/templates');

const ROOT = path.join(__dirname, '..', '..', '..');
const WORKFLOWS = ['feature.yaml'];
const DEFAULTS = (wf) => Object.fromEntries(Object.entries(wf.inputs || {}).filter(([, v]) => v && 'default' in v).map(([k, v]) => [k, v.default]));

// The develop turn's max_requests: the step's own value when it has one, else the developer agent's
// (over the workflow's defaults), rendered in the run's scope for this complexity and visit of develop.
function developBudget(file, { complexity, visit = 1, output } = {}) {
  const wf = loadWorkflow(path.join(ROOT, 'workflows', file));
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
  test(`${file} (#306): develop's first visit gets 40 requests at every complexity, known or not`, () => {
    for (const complexity of [1, 2, 3, 4, 5, 0, undefined, '4', '']) {
      assert.equal(developBudget(file, { complexity }), 40, `complexity ${JSON.stringify(complexity)}`);
    }
  });

  test(`${file} (#306): a fix round (develop visited again) or a delegated fix gets 40 requests too`, () => {
    assert.equal(developBudget(file, { complexity: 5, visit: 2 }), 40);
    assert.equal(developBudget(file, { complexity: 0, visit: 3 }), 40);
    assert.equal(developBudget(file, { complexity: 5, visit: 1, output: { committed: true } }), 40);
  });
}
