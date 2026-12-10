// #446: a prompt that reads an output the run does not have renders, never throws: `join` of a
// missing list is empty, feature's prompts say the files were not recorded, and a render error
// names its template (`steps.<id>.prompt`), not nunjucks' "(unknown path)".
// Seam: render (packages/engine/engine/run/templates.js) and feature.yaml's prompts.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow, render } = require('../../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..', '..');

test('#446 join of a missing output renders empty instead of throwing', () => {
  assert.equal(render("[{{ steps.develop.output.files_changed | join(', ') }}]", { steps: { develop: {} } }), '[]');
  assert.equal(render("{{ xs | join(', ') }}", { xs: ['a', 'b'] }), 'a, b');
  assert.equal(render('{{ xs | join("-", "n") }}', { xs: [{ n: 1 }, { n: 2 }] }), '1-2');
});

test('#446 feature\'s prompts that list develop\'s files say so when develop has no output', () => {
  const wf = loadWorkflow(path.join(ROOT, 'workflows', 'feature.yaml'));
  const test = wf.steps.find((s) => s.id === 'test');
  const scope = { inputs: { task: 't', base_branch: 'main' }, vars: {}, steps: Object.fromEntries(wf.steps.map((s) => [s.id, {}])) };
  const out = render(test.prompt, scope, 'steps.test.prompt');
  assert.match(out, /Files: \(not recorded in this run: see the branch's diff\)/);
});

test('#446 a render error names the template it came from', () => {
  assert.throws(() => render('{{ x.y.z() }}', { x: {} }, 'steps.test.prompt'), /steps\.test\.prompt/);
});
