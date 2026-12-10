// #308: Project Settings › Documents (fronts/analyser/views/project/project-settings.js) says when the documents'
// location comes from the repository's manifest (.craftorio/project.yaml `docs`) rather than from this setting.
// Acceptance tests written before the code.
// Harness: packages/ui-kit/test/agent-chat-page-harness.js (as project-settings-docs-push-290.test.js), the page opened
// with openProjectView('p1', { tab: 'settings' }), the Documents section opened from the left list.
// The contract (the developer renders exactly these):
// - the page asks window.api.docsLocation(projectId) (channel docs:location, packages/engine/fronts/plan/channels/docs.js);
// - when it answers source: 'manifest', data-testid="docs-location-source" shows inside
//   project-settings-section-documents with the text "from the repository's manifest" (i18n en.json / pt-BR.json);
// - source 'settings' (the project's own setting) or 'default': not shown.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const APP = { id: 'p1', name: 'Craftorio', description: '', repo: 'https://github.com/eduardogalbiati/craftorio.git', folder: 'C:/p/craftorio', exists: true, isGit: true, runDefaults: {} };
const DOCS = { id: 'craftorio-docs', name: 'craftorio-docs', description: '', repo: 'https://github.com/eduardogalbiati/craftorio-docs.git', folder: 'C:/p/craftorio-docs', exists: true, isGit: true, runDefaults: {} };
const FROM_MANIFEST = { mode: 'repo', repo: DOCS.folder, folder: 'intents', docsProjectId: DOCS.id, separate: true, push: false, source: 'manifest' };
const FROM_SETTINGS = { ...FROM_MANIFEST, source: 'settings' };

async function documents({ record = APP, location }) {
  const records = [record, DOCS];
  const page = await loadPage({
    api: {
      getSettings: async () => ({ setupDone: true }),
      listProjects: async () => JSON.parse(JSON.stringify(records)),
      listWorkflows: async () => [],
      listPipelines: async () => [],
      projectInputHints: async () => ({ runDefaults: {} }),
      docsLocation: async () => JSON.parse(JSON.stringify(location)),
      updateProject: async (id, patch) => ({ ...records[0], ...JSON.parse(JSON.stringify(patch)) }),
    },
  });
  page.run("openProjectView('p1', { tab: 'settings' })");
  await settle(40);
  const nav = page.$('[data-testid="project-settings-nav-documents"]');
  assert.equal(!!nav, true, 'the Documents section is listed');
  nav.click();
  await settle(20);
  return page;
}

const source = (page) => page.$('[data-testid="docs-location-source"]');
const shown = (el) => !!el && !el.closest('[hidden], .hidden');
const inDocuments = (el) => !!el && !!el.closest('[data-testid="project-settings-section-documents"]');

test('#308 a location from the manifest: Documents says "from the repository\'s manifest"', async () => {
  const page = await documents({ location: FROM_MANIFEST });
  const el = source(page);
  assert.deepEqual([shown(el), inDocuments(el), String(el?.textContent || '').includes('from the repository\'s manifest')], [true, true, true]);
});

test('#308 with a manifest location, choosing "this repository" and saving sends the explicit docs/work choice', async () => {
  const page = await documents({ location: FROM_MANIFEST });
  const select = page.$('#ps-docs');
  assert.equal(!!select, true, 'the documents select exists');
  assert.equal(/value="\."/.test(String(select.outerHTML || select.innerHTML || '')), true, 'the select offers "this repository" (.)');
  select.value = '.';
  page.$('[data-testid="project-settings-save"]').click();
  await settle(20);
  const sent = page.callsTo('updateProject');
  const docs = sent[sent.length - 1]?.[1]?.docs || null;
  assert.deepEqual([sent.length, docs?.mode, docs?.folder, docs?.explicit], [1, 'project', 'docs/work', true]);
});

test('#308 with a manifest location, leaving the select on "follow the manifest" saves no docs choice', async () => {
  const page = await documents({ location: FROM_MANIFEST });
  page.$('[data-testid="project-settings-save"]').click();
  await settle(20);
  const sent = page.callsTo('updateProject');
  const docs = sent[sent.length - 1]?.[1]?.docs ?? null;
  assert.deepEqual([sent.length, docs?.explicit === true, docs?.mode === 'repo' && !docs?.push], [1, false, false]);
});

test('#308 a location from the project\'s own setting: no manifest note', async () => {
  const page = await documents({ record: { ...APP, docs: { mode: 'repo', project: DOCS.id, folder: 'intents' } }, location: FROM_SETTINGS });
  assert.equal(shown(source(page)), false);
});
