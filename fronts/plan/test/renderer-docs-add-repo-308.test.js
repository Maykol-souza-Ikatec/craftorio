// #308 the Documents screen (fronts/plan/views/docs/docs.js) when the repository's manifest puts the documents in
// a repository that is not a workspace project yet (eduardogalbiati/craftorio-docs for Craftorio). Acceptance tests
// written before the code: the real page in the renderer harness (packages/ui-kit/test/renderer-app-harness.js)
// with a fake window.api. The contract (the developer renders exactly these):
// - the screen asks window.api.docsLocation(projectId) (channel docs:location) besides listDocItems; a location
//   { missing: true, missingRepo: 'eduardogalbiati/craftorio-docs', source: 'manifest' } shows, in the list area
//   (#docs-list), a message naming eduardogalbiati/craftorio-docs and a button data-testid="docs-add-repo" with the
//   text "Add craftorio-docs" and data-docs-add-repo="eduardogalbiati/craftorio-docs" (a delegated click of #docs-list,
//   as the list's other buttons);
// - its click calls window.api.createProject (channel projects:create) with { name, repo } where repo names
//   eduardogalbiati/craftorio-docs (the slug or its GitHub URL), then sets the location (updateProject or similar,
//   not asserted) and reloads the list (listDocItems and docsLocation asked again);
// - a rejected createProject (no access, offline) shows its reason in #docs-list-error and updates nothing
//   (no updateProject call).
// English text only is asserted; the strings come from packages/shared/i18n/en.json and pt-BR.json.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const SLUG = 'eduardogalbiati/craftorio-docs';
const MISSING = { mode: 'repo', repo: null, folder: 'intents', docsProjectId: null, separate: true, push: false, source: 'manifest', missing: true, missingRepo: SLUG };
const FOUND = { mode: 'repo', repo: 'C:/repos/craftorio-docs', folder: 'intents', docsProjectId: 'craftorio-docs', separate: true, push: false, source: 'manifest' };
const HERE = { mode: 'project', repo: 'C:/repo', folder: 'docs/work', docsProjectId: null, separate: false, push: false, source: 'default' };

// the Documents screen of p1; `location` what docs:location answers, `create` the fake createProject
async function documents({ location = () => MISSING, create = async (data) => ({ id: 'craftorio-docs', name: data?.name, status: 'cloning' }) } = {}) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Craftorio', repo: 'https://github.com/eduardogalbiati/craftorio', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', developerMode: true }),
      listDocItems: async () => [],
      docsLocation: async () => location(),
      createProject: create,
      updateProject: async (id, patch) => ({ id, ...patch }),
    },
  });
  await app.boot();
  app.run("showView('docs')");
  await app.settle(10);
  return app;
}
// what the page's elements hold now (the view's static markup left out)
const shownMarkup = (app) => [...app.elements.values(), ...app.created].map((e) => `${e.innerHTML || ''} ${e.textContent || ''}`).join('\n');
const addRepo = (app) => app.click('#docs-list', { dataset: { docsAddRepo: SLUG } });
const listError = (app) => String(app.el('#docs-list-error').textContent || '');

test('#308 a missing documents repository: the screen names it and offers Add craftorio-docs', async () => {
  const app = await documents();
  const html = shownMarkup(app);
  assert.deepEqual([text(html).includes(SLUG), html.includes('data-testid="docs-add-repo"'), /Add craftorio-docs/.test(text(html))], [true, true, true]);
});

test('#308 documents in the project\'s own repository: no Add button', async () => {
  const app = await documents({ location: () => HERE });
  assert.equal(shownMarkup(app).includes('data-testid="docs-add-repo"'), false);
});

test('#308 New item is hidden while the documents repository is missing, shown otherwise', async () => {
  const hidden = async (location) => (await documents({ location: () => location })).el('#docs-new-item').classList.contains('hidden');
  assert.deepEqual([await hidden(MISSING), await hidden(FOUND), await hidden(HERE)], [true, false, false]);
});

test('#308 Add craftorio-docs creates the documents project from its repository and reloads the list', async () => {
  let made = false;
  const app = await documents({ location: () => (made ? FOUND : MISSING), create: async (data) => { made = true; return { id: 'craftorio-docs', name: data?.name, status: 'cloning' }; } });
  const listsBefore = app.callsTo('listDocItems').length;
  await addRepo(app);
  await app.settle(20);
  const creates = app.callsTo('createProject');
  assert.equal(creates.length, 1, 'one projects:create');
  assert.equal(String(creates[0][0]?.repo || '').includes(SLUG), true, `repo: ${creates[0][0]?.repo}`);
  assert.equal(creates[0][0]?.checkAccess, true, 'the access is checked first, and an existing project is reused');
  assert.equal(app.callsTo('listDocItems').length > listsBefore, true, 'the list is asked again');
});

test('#308 a rejected Add (private or offline) shows the reason and changes nothing', async () => {
  const app = await documents({ create: async () => { throw new Error('Repository not found'); } });
  await addRepo(app);
  await app.settle(20);
  assert.deepEqual([listError(app).includes('Repository not found'), app.callsTo('updateProject').length], [true, 0]);
});
