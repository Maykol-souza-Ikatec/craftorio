// #267: the Start panel (packages/ui-kit/start-drawer.js openDrawer) opens with the project's own workflow parameters
// for the workflow's kind (Settings › "Parâmetros do workflow"), and they stay changeable for this run.
// Acceptance tests written before the code. Harness: agent-chat-page-harness.js (the whole page on mini-dom, as
// start-drawer-checks-50.test.js), a fake window.api: nothing is started for real.
//
// Contract assumed here:
// - the project record of api.listProjects() carries `workflowInputs` ({ <kind>: { <input>: value } }); the drawer
//   fills each `project: true` input of the chosen workflow with the project's value of that workflow's kind
//   (feature.yaml → feature, fix.yaml → fix; or the project's workflowKinds) in its field
//   ([data-wi-input="<input>"], workflow-inputs.js), before the workflow's default;
// - the field stays enabled and the person may change it: Start sends what the field holds (readInputs, the
//   api.startRun payload's inputs);
//   the project record is not changed by a run (no api.updateProject).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPage, settle } = require('../agent-chat-page-harness');

const params = {
  review: { label: 'Review', group: 'How it runs', type: 'string', enum: ['single', 'multi_model'], default: 'single', project: true },
  novel_knob: { label: 'Novel knob', group: 'Novel group', type: 'string', enum: ['alpha', 'beta'], default: 'alpha', project: true },
};
const workflow = (name) => ({ file: `${name}.yaml`, name, steps: [], agents: {}, inputs: { task: { label: 'Task', type: 'string', required: true }, ...params } });
const WORKFLOWS = [workflow('feature'), workflow('fix')];
const PROJECT = { id: 'p1', name: 'Shop', folder: 'C:/p/shop', exists: true, repo: null, workflowInputs: { feature: { review: 'multi_model', novel_knob: 'beta' } } };

async function drawer(file = 'feature.yaml', project = PROJECT) {
  const page = await loadPage({
    api: {
      getSettings: async () => ({ setupDone: true }),
      listProjects: async () => [JSON.parse(JSON.stringify(project))],
      listPipelines: async () => [],
      listWorkflows: async () => JSON.parse(JSON.stringify(WORKFLOWS)),
      startRun: async () => ({ runId: 'r-267' }),
    },
  });
  page.run(`openDrawer(${JSON.stringify({ workflow: file, project: 'p1' })})`);
  await settle(30);
  return page;
}

const field = (page, input) => page.$(`#drawer [data-wi-input="${input}"]`);
const valueOf = (page, input) => (field(page, input) ? String(field(page, input).value) : null);

test('#267 the Start panel opens with the project\'s parameters for the workflow\'s kind', async () => {
  const page = await drawer('feature.yaml');
  assert.deepEqual([valueOf(page, 'review'), valueOf(page, 'novel_knob')], ['multi_model', 'beta']);
});

test('#267 the project\'s parameters stay changeable: Start sends the value the person picked for this run', async () => {
  const page = await drawer('feature.yaml');
  const before = valueOf(page, 'review');
  const pill = page.$('#drawer .wi-field[data-wi-key="review"] [data-wi-pill="single"]');
  assert.equal(!!pill, true, 'the Review field offers "single"');
  assert.equal(field(page, 'review').disabled, false);
  pill.click();
  await settle(10);
  // what Start sends (start-drawer.js readInputs, the payload's `inputs`)
  const sent = JSON.parse(page.run('JSON.stringify(readInputs())'));
  assert.deepEqual([before, sent.review ?? null, page.callsTo('updateProject').length], ['multi_model', 'single', 0]);
});

// the repository's kinds (`.craftorio/project.yaml` kinds.<kind>.inputs, on the record as `manifest.kinds`, as
// projects:list adds it): workflow → repository → this project → the run
const REPO_KINDS = { kinds: { feature: { name: 'feature', inputs: { review: 'multi_model' } } } };

test('#267 the Start panel opens with the repository\'s value for the kind when the project has none of its own', async () => {
  const page = await drawer('feature.yaml', { ...PROJECT, workflowInputs: {}, manifest: REPO_KINDS });
  assert.deepEqual([valueOf(page, 'review'), valueOf(page, 'novel_knob')], ['multi_model', 'alpha']);
});

test('#267 the project\'s own value wins over the repository\'s in the Start panel', async () => {
  const page = await drawer('feature.yaml', { ...PROJECT, workflowInputs: { feature: { review: 'single' } }, manifest: REPO_KINDS });
  assert.equal(valueOf(page, 'review'), 'single');
});

test('#267 guard: another kind\'s workflow keeps its own default when the project set nothing for that kind', async () => {
  const page = await drawer('fix.yaml');
  assert.deepEqual([valueOf(page, 'review'), valueOf(page, 'novel_knob')], ['single', 'alpha']);
});
