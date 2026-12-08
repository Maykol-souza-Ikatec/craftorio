// #475 an import's unanswered documents question leaves the location to the repository's manifest when it declares
// `docs` (#308: only an explicit choice wins over it): projects:manifest returns the manifest's `docs`, and the
// wizard's documents module (project-wizard-docs.js) then saves nothing at Finish and picks no answer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const FILE = path.join(__dirname, '..', 'views', 'projects', 'project-wizard-docs.js');

function docsModule(state) {
  const window = {};
  vm.runInNewContext(fs.readFileSync(FILE, 'utf8'), { window, esc: String, t: (k) => k });
  return window.ProjectWizardDocs({ cur: () => state, question: (q, l, o) => `[${q}:${o.picked || ''}]`, render: () => {} });
}

// the module runs in its own vm realm: its objects compared as plain data
const plain = (v) => JSON.parse(JSON.stringify(v));
const DECLARED ={ repo: 'o/shop-docs', folder: 'intents' };

test('#475 an unanswered import whose manifest declares docs saves nothing and picks no answer', () => {
  const docs = docsModule({ model: { source: 'url' }, docs: {}, manifest: { docs: DECLARED } });
  assert.deepEqual(docs.declared(), DECLARED);
  assert.equal(docs.patch(), null);
  assert.equal(docs.complete(), true);
  const html = docs.html();
  assert.match(html, /\[docs:\]/);
  assert.match(html, /wizard-docs-manifest/);
  assert.match(html, /o\/shop-docs/);
});

test('#475 an answered question wins over the manifest', () => {
  const docs = docsModule({ model: { source: 'url' }, docs: { where: 'local' }, manifest: { docs: DECLARED } });
  assert.equal(docs.declared(), null);
  assert.deepEqual(plain(docs.patch()), { mode: 'local' });
});

test('#475 an import without a manifest docs keeps local only by default', () => {
  const docs = docsModule({ model: { source: 'url' }, docs: {}, manifest: { workflows: [] } });
  assert.equal(docs.declared(), null);
  assert.deepEqual(plain(docs.patch()), { mode: 'local' });
  assert.match(docs.html(), /\[docs:local\]/);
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
