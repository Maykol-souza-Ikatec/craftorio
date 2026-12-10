// #475 an import's unanswered documents question leaves the location to the repository's manifest when it declares
// `docs` (#308: only an explicit choice wins over it): projects:manifest returns the manifest's `docs`, and the
// wizard's documents module (project-wizard-docs.js) then saves nothing at Finish and picks no answer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const FILE = path.join(__dirname, '..', '..', 'views', 'projects', 'project-wizard-docs.js');

function docsModule(state) {
  const window = {};
  vm.runInNewContext(fs.readFileSync(FILE, 'utf8'), { window, esc: String, t: (k) => k });
  return window.ProjectWizardDocs({ cur: () => state, question: (q, l, o) => `[${q}:${o.picked || ''}]`, render: () => {} });
}

// the module runs in its own vm realm: its objects compared as plain data
const plain = (v) => JSON.parse(JSON.stringify(v));
const DECLARED ={ repo: 'o/shop-docs', folder: 'intents' };

test('#475 an unanswered import whose manifest declares docs saves nothing and picks no answer', () => {
  const docs = docsModule({ model: { source: 'import' }, docs: {}, manifest: { docs: DECLARED } });
  assert.deepEqual(docs.declared(), DECLARED);
  assert.equal(docs.patch(), null);
  assert.equal(docs.complete(), true);
  const html = docs.html();
  assert.match(html, /\[docs:\]/);
  assert.match(html, /wizard-docs-manifest/);
  assert.match(html, /o\/shop-docs/);
});

test('#475 an answered question wins over the manifest', () => {
  const docs = docsModule({ model: { source: 'import' }, docs: { where: 'local' }, manifest: { docs: DECLARED } });
  assert.equal(docs.declared(), null);
  assert.deepEqual(plain(docs.patch()), { mode: 'local' });
});

test('#475 an import without a manifest docs keeps local only by default', () => {
  const docs = docsModule({ model: { source: 'import' }, docs: {}, manifest: { workflows: [] } });
  assert.equal(docs.declared(), null);
  assert.deepEqual(plain(docs.patch()), { mode: 'local' });
  assert.match(docs.html(), /\[docs:local\]/);
});

// ---- the wizard's patch read back by the engine (review of #475) ----------------------------------------------
// A real project record whose folder's .craftorio/project.yaml declares `docs`; the wizard's Finish patch goes
// through projects.updateProject (cleanDocs), then docs-location.js says where the documents live and why (source).

function importWithManifest(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wizard-docs-475-engine-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const folder = path.join(dir, 'shop');
  fs.mkdirSync(path.join(folder, '.craftorio'), { recursive: true });
  fs.writeFileSync(path.join(folder, '.craftorio', 'project.yaml'), 'docs:\n  folder: intents\n');
  const projectsDir = path.join(dir, 'projects');
  fs.mkdirSync(projectsDir);
  fs.writeFileSync(path.join(projectsDir, 'shop.json'), JSON.stringify({ id: 'shop', name: 'Shop', folder }, null, 2));
  return {
    // Finish: the wizard's patch, when it gives one, saved on the record; then the engine's location
    finish(docsPatch) {
      const { updateProject } = require('@craftorio/engine/domains/project/projects');
      if (docsPatch) updateProject(projectsDir, 'shop', { docs: docsPatch });
      const loc = require('@craftorio/engine/domains/project/docs-location').docsLocation(projectsDir, 'shop');
      return [loc.mode, loc.source];
    },
  };
}

test('#475 an import\'s untouched question with a manifest that declares docs leaves the manifest in charge', (t) => {
  const docs = docsModule({ model: { source: 'import' }, docs: {}, manifest: { docs: { folder: 'intents' } } });
  assert.deepEqual(importWithManifest(t).finish(plain(docs.patch())), ['project', 'manifest']);
});

test('#475 "This repository" clicked on an import wins over a manifest that declares docs', (t) => {
  const docs = docsModule({ model: { source: 'import' }, docs: { where: 'project' }, manifest: { docs: { folder: 'intents' } } });
  assert.deepEqual(importWithManifest(t).finish(plain(docs.patch())), ['project', 'settings']);
});

test('#475 "Local only" clicked on an import wins over a manifest that declares docs', (t) => {
  const docs = docsModule({ model: { source: 'import' }, docs: { where: 'local' }, manifest: { docs: { folder: 'intents' } } });
  assert.deepEqual(importWithManifest(t).finish(plain(docs.patch())), ['local', 'settings']);
});

test('#475 projects:manifest returns the docs a folder\'s manifest declares', async () => {
  const { projectManifest } = require('@craftorio/engine/domains/project/projects');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wizard-docs-475-'));
  try {
    fs.mkdirSync(path.join(dir, '.craftorio'));
    fs.writeFileSync(path.join(dir, '.craftorio', 'project.yaml'), 'docs:\n  repo: o/shop-docs\n  folder: intents\n');
    const m = await projectManifest({ folder: dir });
    assert.deepEqual(m.docs, DECLARED);
    fs.writeFileSync(path.join(dir, '.craftorio', 'project.yaml'), 'workflows: []\n');
    assert.equal((await projectManifest({ folder: dir })).docs, undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
