// #194 workflows/mockup-generate.yaml, the designer's model (acceptance tests, written before the code):
// - the designer agent's model, rendered with the run's inputs (the inputs' defaults, then the given ones):
//   no designer_model and mode generate or recreate → claude-fable-5-2 (it was claude-opus-5-5); mode edit →
//   claude-sonnet-5-5 (unchanged); a designer_model given always wins;
// - designer_provider offers every agent CLI of the provider registry (packages/shared/providers/: claude,
//   codex, grok), each one defined in the workflow's `providers`, the designer's provider following it.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadWorkflow, render } = require('../../engine/workflow');

const FILE = path.join(__dirname, '..', '..', '..', '..', 'workflows', 'mockup-generate.yaml');
const wf = () => loadWorkflow(FILE);

// a designer field as a run sees it: the inputs' defaults, the given inputs over them
function rendered(field, given = {}) {
  const w = wf();
  const defaults = Object.fromEntries(Object.entries(w.inputs || {}).filter(([, d]) => d && d.default !== undefined).map(([k, d]) => [k, d.default]));
  return render(String(w.agents.designer[field]), { inputs: { ...defaults, ...given }, steps: {}, run: {} }).trim();
}

test('#194 a new screen (mode generate, no designer_model) is drawn by claude-fable-5-2', () => {
  assert.equal(rendered('model', { mode: 'generate' }), 'claude-fable-5-2');
});

test('#194 a recreated screen (mode recreate, no designer_model) is drawn by claude-fable-5-2', () => {
  assert.equal(rendered('model', { mode: 'recreate' }), 'claude-fable-5-2');
});

test('#194 the inputs\' defaults alone (no mode, no model given) give claude-fable-5-2', () => {
  assert.equal(rendered('model'), 'claude-fable-5-2');
});

test('#194 unchanged: mode edit without a designer_model stays claude-sonnet-5-5', () => {
  assert.equal(rendered('model', { mode: 'edit' }), 'claude-sonnet-5-5');
});

test('#194 a designer_model given wins in every mode', () => {
  const modes = ['generate', 'recreate', 'edit'];
  assert.deepEqual(modes.map((mode) => rendered('model', { mode, designer_model: 'gpt-6-luna' })), ['gpt-6-luna', 'gpt-6-luna', 'gpt-6-luna']);
});

test('#194 designer_provider offers every agent CLI of the provider registry (claude, codex, grok)', () => {
  const ids = require('@craftorio/shared/providers').clis().map((a) => a.id).sort();
  const offered = (wf().inputs?.designer_provider?.enum || []).map(String);
  assert.deepEqual(ids.filter((id) => !offered.includes(id)), []);
});

test('#194 every CLI designer_provider offers is defined in the workflow\'s providers', () => {
  const w = wf();
  const offered = (w.inputs?.designer_provider?.enum || []).map(String);
  assert.deepEqual([offered.includes('grok'), offered.filter((id) => !w.providers?.[id])], [true, []]);
});

test('#194 the designer\'s provider follows designer_provider (claude by default)', () => {
  assert.deepEqual([rendered('provider'), rendered('provider', { designer_provider: 'grok' })], ['claude', 'grok']);
});
