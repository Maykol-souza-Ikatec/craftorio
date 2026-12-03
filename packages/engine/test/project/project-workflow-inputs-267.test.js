// #267: a project's own workflow parameters per kind of work, where each value comes from, and how they are saved.
// Acceptance tests written before the code. The contract the developer implements:
//
// - packages/engine/domains/project/project-run-defaults.js exports (new)
//     resolveProjectInputs({ workflow, kind, repository, detected, project, run })
//       → { values: { <input>: value }, origins: { <input>: 'workflow' | 'repository' | 'detected' | 'project' | 'run' } }
//   for every input of `workflow.inputs` marked `project: true`:
//     run (what this run was given) > project (`project.workflowInputs[kind][input]`, the owner's choice saved on
//     the project record) > repository (`repository[kind].inputs[input]`, the repository manifest's `kinds`
//     map as packages/engine/domains/project/project-manifest.js parses it: { <kind>: { name, inputs } })
//     and detected (`detected[input]`, the project's run defaults read from its files, projectRunDefaults) >
//     workflow (`def.default`).
//   The order between `repository` and `detected` is not asserted here (the issue does not say it).
//   A value outside the input's enum is not taken (the next source is). Another kind's values never apply.
//   resolveRunInputs (#735) keeps its contract (its own tests: project-run-defaults-735.test.js).
// - packages/engine/domains/project/projects.js exports (new)
//     cleanWorkflowInputs(value, workflows) → { <kind>: { <input>: value } } | null
//   `workflows`: { <kind>: { inputs } } (each kind's workflow definition); only keys that are `project: true`
//   inputs of that kind's workflow stay; unknown keys, inputs not marked `project`, kinds without a workflow and
//   enum values outside the enum are dropped; nothing left → null.
//   updateProject / the `projects:update` channel take `patch.workflowInputs` and save it cleaned against the
//   project's workflow of each kind (projects.workflowForKind) in the project record (<workspace>/projects/<id>.json),
//   never in the repository (no .craftorio/project.yaml written); the other settings (runDefaults…) keep working.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const runDefaults = () => require('../../domains/project/project-run-defaults');
const projects = () => require('../../domains/project/projects');

const WORKFLOW = {
  inputs: {
    task: { type: 'string', required: true },
    base_branch: { type: 'string', default: 'main' },
    mode: { type: 'string', enum: ['local', 'remote', 'fork'], default: 'local', group: 'How it runs', project: true },
    review: { type: 'string', enum: ['single', 'multi_model'], default: 'single', group: 'How it runs', project: true },
    test_order: { type: 'string', enum: ['e2e_first', 'code_first'], default: 'e2e_first', group: 'Tests', project: true },
    check_command: { type: 'string', default: '', group: 'Checks', project: true },
  },
};

const resolve = (given) => runDefaults().resolveProjectInputs({ workflow: WORKFLOW, kind: 'feature', repository: {}, detected: {}, project: {}, run: {}, ...given });
const pick = (out, key) => [out?.values?.[key], out?.origins?.[key]];

// ---- precedence and origin ----------------------------------------------------------------------------

test('#267 a parameter nobody set keeps the workflow\'s default, origin workflow', () => {
  assert.deepEqual(pick(resolve({}), 'review'), ['single', 'workflow']);
});

test('#267 the repository\'s kinds.<kind>.<input> wins over the workflow\'s default, origin repository', () => {
  const out = resolve({ repository: { feature: { name: 'feature', inputs: { test_order: 'code_first' } } } });
  assert.deepEqual(pick(out, 'test_order'), ['code_first', 'repository']);
});

test('#267 a value detected from the project\'s files wins over the workflow\'s default, origin detected', () => {
  const out = resolve({ detected: { check_command: 'npm run lint' } });
  assert.deepEqual(pick(out, 'check_command'), ['npm run lint', 'detected']);
});

test('#267 this project\'s choice wins over the repository\'s, origin project', () => {
  const out = resolve({
    repository: { feature: { name: 'feature', inputs: { mode: 'remote' } } },
    project: { workflowInputs: { feature: { mode: 'fork' } } },
  });
  assert.deepEqual(pick(out, 'mode'), ['fork', 'project']);
});

test('#267 this project\'s choice wins over the detected value, origin project', () => {
  const out = resolve({ detected: { mode: 'remote' }, project: { workflowInputs: { feature: { mode: 'fork' } } } });
  assert.deepEqual(pick(out, 'mode'), ['fork', 'project']);
});

test('#267 a project\'s choice equal to the workflow\'s default is still the project\'s (origin project)', () => {
  const out = resolve({ repository: { feature: { name: 'feature', inputs: { test_order: 'code_first' } } }, project: { workflowInputs: { feature: { test_order: 'e2e_first' } } } });
  assert.deepEqual(pick(out, 'test_order'), ['e2e_first', 'project']);
});

test('#267 the run\'s own value wins over every other source, origin run', () => {
  const out = resolve({
    repository: { feature: { name: 'feature', inputs: { mode: 'remote' } } },
    detected: { mode: 'remote' },
    project: { workflowInputs: { feature: { mode: 'fork' } } },
    run: { mode: 'local' },
  });
  assert.deepEqual(pick(out, 'mode'), ['local', 'run']);
});

test('#267 another kind\'s project values never apply (fix values on a feature run)', () => {
  const out = resolve({ project: { workflowInputs: { fix: { mode: 'remote' } } } });
  assert.deepEqual(pick(out, 'mode'), ['local', 'workflow']);
});

test('#267 a project value outside the input\'s enum is not taken: the next source is', () => {
  const out = resolve({ repository: { feature: { name: 'feature', inputs: { review: 'multi_model' } } }, project: { workflowInputs: { feature: { review: 'triple' } } } });
  assert.deepEqual(pick(out, 'review'), ['multi_model', 'repository']);
});

test('#267 an input not marked project: true gets no project value (base_branch, task)', () => {
  const out = resolve({ project: { workflowInputs: { feature: { base_branch: 'develop', task: 'x' } } } });
  assert.deepEqual([out?.origins?.base_branch === 'project', out?.origins?.task === 'project'], [false, false]);
});

// ---- cleaning what is saved ---------------------------------------------------------------------------

const WORKFLOWS = { feature: WORKFLOW, fix: { inputs: { mode: WORKFLOW.inputs.mode, hotfix: { type: 'boolean', default: false } } } };

test('#267 cleanWorkflowInputs keeps only the project: true inputs of each kind\'s workflow', () => {
  const out = projects().cleanWorkflowInputs({ feature: { mode: 'remote', task: 'do it', bogus: 1, review: 'multi_model' }, fix: { mode: 'fork', hotfix: true } }, WORKFLOWS);
  assert.deepEqual(JSON.parse(JSON.stringify(out)), { feature: { mode: 'remote', review: 'multi_model' }, fix: { mode: 'fork' } });
});

test('#267 cleanWorkflowInputs drops a kind without a workflow and a value outside the enum', () => {
  const out = projects().cleanWorkflowInputs({ feature: { mode: 'sideways', test_order: 'code_first' }, release: { mode: 'remote' } }, WORKFLOWS);
  assert.deepEqual(JSON.parse(JSON.stringify(out)), { feature: { test_order: 'code_first' } });
});

test('#267 cleanWorkflowInputs answers null when nothing is left', () => {
  assert.equal(projects().cleanWorkflowInputs({ feature: { task: 'x' } }, WORKFLOWS), null);
});

// ---- saving through the service: the project record, never the repository ---------------------------

const FIXTURE = `apiVersion: craftorio/v1
kind: Workflow
metadata:
  name: fixture-267
inputs:
  task: { type: string, default: "" }
  review_depth: { label: "Review depth", group: Review, type: string, enum: [quick, deep], default: quick, project: true }
  notes: { type: string, default: "" }
agents:
  a: { provider: claude, model: m, session: ephemeral }
steps:
  - id: work
    agent: a
    prompt: "do the work"
`;

async function serviceProject(t) {
  const { makeService } = require('../service/helpers');
  const { service, api } = makeService(t);
  fs.writeFileSync(path.join(service.workspace().workflows, 'fixture-267.yaml'), FIXTURE);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'project-267-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const p = await api['projects:create']({ name: 'Params', folder });
  await api['projects:update']({ id: p.id, patch: { workflowKinds: { feature: { name: 'fixture-267' } } } });
  return { service, api, p, folder };
}

test('#267 projects:update saves workflowInputs cleaned against the kind\'s workflow (project: true inputs only)', async (t) => {
  const { api, p } = await serviceProject(t);
  const saved = await api['projects:update']({ id: p.id, patch: { workflowInputs: { feature: { review_depth: 'deep', notes: 'n', task: 'x', bogus: 1 } } } });
  assert.deepEqual(JSON.parse(JSON.stringify(saved?.workflowInputs ?? null)), { feature: { review_depth: 'deep' } });
});

test('#267 the project\'s workflow parameters live in the project record of the workspace, not in the repository', async (t) => {
  const { service, api, p, folder } = await serviceProject(t);
  await api['projects:update']({ id: p.id, patch: { workflowInputs: { feature: { review_depth: 'deep' } } } });
  const record = JSON.parse(fs.readFileSync(path.join(service.workspace().projects, `${p.id}.json`), 'utf8'));
  assert.deepEqual([record.workflowInputs?.feature?.review_depth ?? null, fs.existsSync(path.join(folder, '.craftorio'))], ['deep', false]);
});

test('#267 saving workflow parameters keeps the existing settings working (runDefaults saved with them)', async (t) => {
  const { api, p } = await serviceProject(t);
  const saved = await api['projects:update']({ id: p.id, patch: { runDefaults: { base_branch: 'develop' }, workflowInputs: { feature: { review_depth: 'deep' } } } });
  assert.deepEqual([saved?.runDefaults?.base_branch ?? null, saved?.workflowInputs?.feature?.review_depth ?? null], ['develop', 'deep']);
});
