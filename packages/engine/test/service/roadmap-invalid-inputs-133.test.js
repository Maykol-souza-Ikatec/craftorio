// #133: a roadmap item whose inputs its workflow would refuse shows it when the roadmap is saved, not
// only when the item starts. Acceptance tests written before the code, through the service
// (roadmap:save then roadmap:get), simulated, on the bundled feature.yaml (`no_tests`: enum [continue, ask]).
// Contract the developer provides (chosen here):
// - after roadmap:save, each item of the roadmap (as roadmap:get gives it; stored on the item or
//   computed for the view) whose inputs its workflow would refuse carries `inputErrors`: a non-empty
//   array of strings, one per refused input, in resolveInputs' words (packages/engine/engine/run/setup.js),
//   e.g. 'Input "no_tests" must be one of continue, ask';
// - an item whose inputs are valid has no `inputErrors` (absent or empty).
// The save itself is not refused and the owner's inputs are not changed by it.
process.env.CRAFTORIO_MOCK_DELAY_SCALE ??= '0.05';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeService, roadmapProject } = require('./helpers');

const numbersIn = (item) => (item.issues || []).map((i) => (typeof i === 'object' ? i.number : i));

async function saved(t, name, inputs) {
  const { service, api } = makeService(t);
  const p = await roadmapProject(api, service.workspace(), t, [1], name);
  await api['roadmap:save']({ projectId: p.id, stages: [{ name: 'One', note: '', items: [{ workflow: 'feature.yaml', issues: [1], mock: true, inputs }] }], label: 'Planned' });
  const view = await api['roadmap:get']({ projectId: p.id });
  return view.stages.flatMap((s) => s.items).find((x) => numbersIn(x).includes(1));
}

test('#133 roadmap:save marks an item whose no_tests is outside its enum, naming the input and its allowed values', async (t) => {
  const item = await saved(t, 'invalid-133', { no_tests: true });
  const errors = (item.inputErrors || []).map(String);
  assert.ok(errors.some((e) => e.includes('no_tests') && e.includes('continue')), `inputErrors: ${JSON.stringify(item.inputErrors)}`);
});

test('#133 roadmap:save leaves an item with a valid no_tests (ask) unmarked', async (t) => {
  const item = await saved(t, 'valid-133', { no_tests: 'ask' });
  assert.deepEqual([item.inputs?.no_tests, (item.inputErrors || []).length], ['ask', 0]);
});

// the item base-health's addFixItem writes ("Fix the base"), and roadmaps saved before #630: an old
// `mode: auto` the start moves to `validation`, so nothing is refused
test('#133 roadmap:save leaves an item with an old mode: auto on feature.yaml unmarked', async (t) => {
  const item = await saved(t, 'old-mode-133', { mode: 'auto' });
  assert.deepEqual([item.inputs?.mode, (item.inputErrors || []).length], ['auto', 0]);
});
