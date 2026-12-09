// #290: the project setting that lets the app push the documents repository (Project Settings › Documents,
// "Commit and push automatically"): off by default, only for documents in an external repository.
// Acceptance tests written before the code.
//
// The interface these tests assume:
// - projects.js cleanDocs (updateProject's `docs`): { mode: 'repo', project, folder, push: true } keeps `push: true`;
//   push false / missing / not a boolean → no `push` key (off is the default, the record unchanged); a
//   { mode: 'project' } setting never keeps `push` (the product repository is never pushed).
// - docs-location.js docsLocation(...) → also `push`: true only for { mode: 'repo', push: true } with a separate
//   repository, else false.
// - docsRunInputs(location) → also `docs_push`: 'yes' when location.push and location.separate, else 'no'.
//   (docs-location-259.test.js's deepEquals gain `push: false` / `docs_push: 'no'`.)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeRepo } = require('../repo-workflow-fixtures-485');
const projects = require('../../domains/project/projects');
const { docsLocation, docsRunInputs } = require('../../domains/project/docs-location');

function projectsDir(t, records) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-290-projects-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const r of records) fs.writeFileSync(path.join(dir, `${r.id}.json`), JSON.stringify(r, null, 2));
  return dir;
}

test('#290 cleanDocs keeps push: true for documents in another project\'s repository', (t) => {
  const dir = projectsDir(t, [{ id: 'app', name: 'App', folder: '/x/app' }, { id: 'docs', name: 'Docs', folder: '/x/docs' }]);
  const set = (docs) => projects.updateProject(dir, 'app', { docs }).docs;
  assert.deepEqual(set({ mode: 'repo', project: 'docs', folder: 'intents', push: true }), { mode: 'repo', project: 'docs', folder: 'intents', push: true });
});

test('#290 cleanDocs: push off, missing or not a boolean is no push key (off by default)', (t) => {
  const dir = projectsDir(t, [{ id: 'app', name: 'App', folder: '/x/app' }, { id: 'docs', name: 'Docs', folder: '/x/docs' }]);
  const set = (docs) => projects.updateProject(dir, 'app', { docs }).docs;
  const plain = { mode: 'repo', project: 'docs', folder: 'intents' };
  assert.deepEqual([set({ ...plain, push: false }), set({ ...plain, push: 'yes' }), set(plain)], [plain, plain, plain]);
});

test('#290 cleanDocs: documents in the project\'s own repository never keep push', (t) => {
  const dir = projectsDir(t, [{ id: 'app', name: 'App', folder: '/x/app' }]);
  const docs = projects.updateProject(dir, 'app', { docs: { mode: 'project', folder: 'notes', push: true } }).docs;
  assert.deepEqual(docs, { mode: 'project', folder: 'notes' });
});

test('#290 docsLocation and docsRunInputs: push on for an external repository gives push true and docs_push yes', async (t) => {
  const docsRepo = makeRepo(t, { 'intents/.keep': '' });
  const dir = projectsDir(t, [
    { id: 'app', name: 'App', folder: '/x/app', docs: { mode: 'repo', project: 'docs', folder: 'intents', push: true } },
    { id: 'docs', name: 'Docs', folder: docsRepo.dir },
  ]);
  const loc = docsLocation(dir, 'app');
  const inputs = await docsRunInputs(loc);
  assert.deepEqual([loc.push, inputs.docs_push, inputs.docs_repo], [true, 'yes', docsRepo.dir]);
});

test('#290 docsLocation and docsRunInputs: push off by default, and never for the project\'s own repository', async (t) => {
  const docsRepo = makeRepo(t, { 'intents/.keep': '' });
  const dir = projectsDir(t, [
    { id: 'app', name: 'App', folder: '/x/app', docs: { mode: 'repo', project: 'docs', folder: 'intents' } },
    { id: 'docs', name: 'Docs', folder: docsRepo.dir },
    { id: 'own', name: 'Own', folder: '/x/own', docs: { mode: 'project', folder: 'notes', push: true } },
  ]);
  const off = docsLocation(dir, 'app');
  const own = docsLocation(dir, 'own');
  assert.deepEqual(
    [off.push, (await docsRunInputs(off)).docs_push, own.push, (await docsRunInputs(own)).docs_push],
    [false, 'no', false, 'no'],
  );
});
