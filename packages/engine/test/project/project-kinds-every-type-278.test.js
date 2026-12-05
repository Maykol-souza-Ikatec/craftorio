// #278: each issue type runs its default workflow: the project's side. Acceptance tests, written before the code.
// Seams:
// - project-manifest.js parseManifest(text): `kinds:` accepts every kind (feature, fix, refactor, docs, test,
//   perf, style, chore, build, ci, revert) and still refuses a key that is no kind;
// - projects.js workflowForKind(project, kind): every kind (the project's own, then its manifest's, then the
//   bundled default: docs → write-doc, build → deps); updateProject keeps a `workflowKinds` entry of any kind;
// - service/seed-runs.js productOwnerWorkflows(ctx, project): the Product Owner gets the workflow of every kind.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseManifest } = require('../../domains/project/project-manifest');
const projects = require('../../domains/project/projects');
const { productOwnerWorkflows } = require('../../service/seed-runs');

const NEW_KINDS = ['refactor', 'docs', 'test', 'perf', 'style', 'chore', 'build', 'ci', 'revert'];
const LIST = `version: 1\nworkflows:\n  - { name: feature, category: solo }\n  - { name: fix, category: fix }\n${NEW_KINDS.map((k) => `  - { name: m-${k}, category: solo }\n`).join('')}`;

function tmp(t, prefix) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function folderWith(t, text) {
  const dir = tmp(t, 'kinds-278-');
  fs.mkdirSync(path.join(dir, '.craftorio'));
  fs.writeFileSync(path.join(dir, '.craftorio', 'project.yaml'), text);
  return dir;
}

// ---- the manifest ---------------------------------------------------------------------------------

for (const kind of NEW_KINDS) {
  test(`#278 a manifest's kinds accept ${kind}`, () => {
    const m = parseManifest(`${LIST}kinds:\n  ${kind}: { name: m-${kind} }\n`);
    assert.deepEqual([m.errors, m.kinds[kind]?.name], [[], `m-${kind}`]);
  });
}

test('#278 a manifest may map every kind at once', () => {
  const m = parseManifest(`${LIST}kinds:\n  feature: { name: feature }\n  fix: { name: fix }\n${NEW_KINDS.map((k) => `  ${k}: { name: m-${k} }\n`).join('')}`);
  assert.deepEqual([m.errors, Object.keys(m.kinds).sort()], [[], ['feature', 'fix', ...NEW_KINDS].sort()]);
});

test('#278 a manifest kind keeps its inputs', () => {
  const m = parseManifest(`${LIST}kinds:\n  docs: { name: m-docs, writers: 2 }\n`);
  assert.deepEqual(m.kinds.docs, { name: 'm-docs', inputs: { writers: 2 } });
});

test('#278 a manifest\'s feature and fix entries keep working', () => {
  const m = parseManifest(`${LIST}kinds:\n  feature: { name: feature }\n  fix: { name: fix, mode: remote }\n`);
  assert.deepEqual([m.errors, m.kinds], [[], { feature: { name: 'feature', inputs: {} }, fix: { name: 'fix', inputs: { mode: 'remote' } } }]);
});

test('#278 a key that is no kind is still a manifest error naming it', () => {
  const m = parseManifest(`${LIST}kinds:\n  banana: { name: fix }\n`);
  assert.deepEqual([m.errors.some((e) => /kinds\.banana/.test(e)), m.kinds.banana], [true, undefined]);
});

// ---- workflowForKind -------------------------------------------------------------------------------

test('#278 a project with no folder runs docs on the bundled write-doc', () => {
  assert.equal(projects.workflowForKind({ id: 'demo' }, 'docs').name, 'write-doc');
});

test('#278 a project with no folder runs build on the bundled deps', () => {
  assert.equal(projects.workflowForKind({ id: 'demo' }, 'build').name, 'deps');
});

for (const kind of ['test', 'perf', 'ci', 'revert', 'refactor']) {
  test(`#278 a project with no folder runs ${kind} on the bundled ${kind}`, () => {
    assert.equal(projects.workflowForKind({ id: 'demo' }, kind).name, kind);
  });
}

test('#278 a refactor no longer takes the project\'s Feature workflow', () => {
  assert.equal(projects.workflowForKind({ id: 'demo', workflowKinds: { feature: { name: 'hero', inputs: {} } } }, 'refactor').name, 'refactor');
});

test('#278 a manifest\'s docs workflow wins over the bundled default', (t) => {
  const folder = folderWith(t, `${LIST}kinds:\n  docs: { name: m-docs }\n`);
  assert.equal(projects.workflowForKind({ id: 'demo', folder }, 'docs').name, 'm-docs');
});

test('#278 the project\'s own docs workflow wins over the manifest\'s', (t) => {
  const folder = folderWith(t, `${LIST}kinds:\n  docs: { name: m-docs }\n`);
  assert.equal(projects.workflowForKind({ id: 'demo', folder, workflowKinds: { docs: { name: 'my-docs', inputs: {} } } }, 'docs').name, 'my-docs');
});

test('#278 the project record keeps its own workflow of any kind', (t) => {
  const dir = tmp(t, 'kinds-278-projects-');
  fs.writeFileSync(path.join(dir, 'demo.json'), JSON.stringify({ name: 'Demo', folder: dir }));
  const saved = projects.updateProject(dir, 'demo', { workflowKinds: { docs: { name: 'my-docs', inputs: {} }, refactor: { name: 'my-refactor', inputs: {} }, fix: { name: 'fix', inputs: {} } } });
  assert.deepEqual([saved.workflowKinds?.docs?.name, saved.workflowKinds?.refactor?.name, saved.workflowKinds?.fix?.name], ['my-docs', 'my-refactor', 'fix']);
});

// ---- the Product Owner's options --------------------------------------------------------------------

const task = { task: { type: 'string' } };
const ctx = () => ({ listWorkflows: () => [{ file: 'feature.yaml', inputs: task }, { file: 'fix.yaml', inputs: task }, { file: 'write-doc.yaml', inputs: task }] });

test('#278 the Product Owner gets the workflow of every kind', () => {
  const kinds = productOwnerWorkflows(ctx(), { id: 'demo' }).workflowKinds || {};
  assert.deepEqual(Object.keys(kinds).sort(), ['feature', 'fix', ...NEW_KINDS].sort());
});

test('#278 the Product Owner\'s docs workflow is write-doc, and write-doc is offered', () => {
  const out = productOwnerWorkflows(ctx(), { id: 'demo' });
  assert.deepEqual([out.workflowKinds?.docs?.name, out.workflows.some((w) => w.file === 'write-doc.yaml')], ['write-doc', true]);
});
