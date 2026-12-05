// #308 the service side of a documents repository the manifest names but the workspace does not have yet:
// - run:start of a workflow that writes documents (write-doc, sdlc-record: they declare docs_folder) is refused with
//   a client error (400) naming the missing repository, and no run starts (nothing written to the product's docs/work);
// - projects:create { repo, checkAccess: true } (the Documents screen's Add): an unreachable repository is a 400 and
//   nothing is created; a repository the workspace already has answers that project (a failed clone cloned again),
//   never a second copy.
// Seam: the service's channels (makeService, a scratch workspace, CRAFTORIO_SIMULATION_ONLY); git runs on local
// file:// repositories only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { makeService } = require('./helpers');
const { makeRepo } = require('../repo-workflow-fixtures-485');
const projects = require('../../domains/project/projects');
const { cloned } = require('../project/clone-wait');

const SLUG = 'eduardogalbiati/craftorio-docs';
const MANIFEST = `version: 1\nworkflows:\n  - name: feature\n    category: solo\ndocs: { repo: ${SLUG}, folder: intents }\n`;
const INTENT = ['---', 'item: 2026-12-03-demo', 'stage: intent', 'status: draft', 'date: 2026-12-03', '---', '', '# Intent: Demo', ''].join('\n');

const recordCount = (api) => api['projects:list']().then((list) => list.length);

for (const file of ['write-doc.yaml', 'sdlc-record.yaml']) {
  test(`#308 run:start of ${file} is refused while the manifest's documents repository is not in the workspace`, async (t) => {
    const { api } = makeService(t);
    const product = makeRepo(t, { '.craftorio/project.yaml': MANIFEST });
    const project = await api['projects:create']({ name: 'Product', folder: product.dir });
    await assert.rejects(
      api['run:start']({ file, inputs: { task: 'Write the intent' }, mock: true, projectId: project.id }),
      (e) => e.status === 400 && e.message.includes(SLUG) && /not in the workspace/.test(e.message),
    );
    assert.equal(api['runs:active']().length, 0, 'no run started');
    assert.equal(fs.existsSync(path.join(product.dir, 'docs', 'work')), false, 'nothing written to the product\'s docs/work');
  });
}

test('#308 projects:create with checkAccess: an unreachable repository is a 400 in words and nothing is created', async (t) => {
  const { api } = makeService(t);
  const gone = pathToFileURL(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'docs-308-gone-')), 'nothing-here')).href;
  const before = await recordCount(api);
  await assert.rejects(
    api['projects:create']({ name: 'craftorio-docs', repo: gone, checkAccess: true }),
    (e) => e.status === 400 && e.message.startsWith(`Could not add ${gone}`),
  );
  assert.equal(await recordCount(api), before);
});

test('#308 projects:create with checkAccess of a repository the workspace already has answers that project, no second copy', async (t) => {
  const { service, api } = makeService(t);
  const docsRepo = makeRepo(t, { 'intents/2026-12-03-demo/intent.md': INTENT });
  const url = pathToFileURL(docsRepo.dir).href;
  const first = await api['projects:create']({ name: 'craftorio-docs', repo: url });
  assert.equal((await cloned(projects, service.workspace().projects, first.id)).status, 'ready');
  const again = await api['projects:create']({ name: 'craftorio-docs', repo: url, checkAccess: true });
  assert.equal(again.id, first.id);
  assert.equal(await recordCount(api), 1);
});

test('#308 projects:create with checkAccess of a project whose clone failed clones it again in the same project', async (t) => {
  const { service, api } = makeService(t);
  const docsRepo = makeRepo(t, { 'intents/2026-12-03-demo/intent.md': INTENT });
  const url = pathToFileURL(docsRepo.dir).href;
  const dir = service.workspace().projects;
  const folder = path.join(service.workspace().repos, 'craftorio-docs');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'craftorio-docs.json'), JSON.stringify({ id: 'craftorio-docs', name: 'craftorio-docs', folder, repo: null, source: url, status: 'failed', cloneError: 'network down' }, null, 2));
  const again = await api['projects:create']({ name: 'craftorio-docs', repo: url, checkAccess: true });
  assert.equal(again.id, 'craftorio-docs');
  const done = await cloned(projects, dir, 'craftorio-docs');
  assert.deepEqual([done.status, fs.existsSync(path.join(folder, 'intents', '2026-12-03-demo', 'intent.md')), await recordCount(api)], ['ready', true, 1]);
});
