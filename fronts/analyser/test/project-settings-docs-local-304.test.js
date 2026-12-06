// #304: Project Settings › Documents (fronts/analyser/views/project/project-settings.js) offers "Local only": the
// documents kept on this machine, in the workspace, never in a repository. Acceptance tests written before the code
// (review of #304). Harness: packages/ui-kit/test/agent-chat-page-harness.js (as project-settings-docs-source-308).
// The contract:
// - the documents select #ps-docs offers an option whose label starts with "Local only";
// - picking it and saving sends `docs: { mode: 'local' }` through window.api.updateProject;
// - a project whose documents are local shows that option picked, its section summary
//   (project-settings-summary-documents) says "Local only" (never "This repository · docs/work"), and the folder
//   field (#ps-docs-folder) and the push switch (#ps-docs-push-box) are hidden: neither applies to local documents;
// - picking "Local only" in the select hides the folder field at once.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const APP = { id: 'p1', name: 'Craftorio', description: '', repo: 'https://github.com/o/app.git', folder: 'C:/p/app', exists: true, isGit: true, runDefaults: {} };
const OTHER = { id: 'app-docs', name: 'app-docs', description: '', repo: 'https://github.com/o/app-docs.git', folder: 'C:/p/app-docs', exists: true, isGit: true, runDefaults: {} };
const LOCAL = { mode: 'local', repo: 'C:/w/documents/p1', folder: 'docs/work', docsProjectId: null, separate: true, push: false, source: 'settings' };
const HERE = { mode: 'project', repo: APP.folder, folder: 'docs/work', docsProjectId: null, separate: false, push: false, source: 'default' };

async function documents({ record = APP, location = HERE } = {}) {
  const records = [record, OTHER];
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

const shown = (el) => !!el && !el.closest('[hidden], .hidden');
// the value of the select's option labelled "Local only…", null when there is none
function localValue(page) {
  const select = page.$('#ps-docs');
  assert.equal(!!select, true, 'the documents select exists');
  const option = Array.from(select.querySelectorAll('option')).find((o) => /^\s*Local only/.test(String(o.textContent || '')));
  return option ? String(option.getAttribute('value') ?? '') : null;
}
function pick(page, value) {
  const select = page.$('#ps-docs');
  select.value = value;
  select.dispatchEvent(new page.dom.classes.Event('change', { bubbles: true }));
}

test('#304 Project Settings › Documents offers "Local only"', async () => {
  const page = await documents();
  assert.equal(localValue(page) !== null, true);
});

test('#304 choosing "Local only" and saving sends the local mode', async () => {
  const page = await documents();
  const value = localValue(page);
  assert.equal(value !== null, true, 'the select offers "Local only"');
  pick(page, value);
  await settle(20);
  page.$('[data-testid="project-settings-save"]').click();
  await settle(20);
  const sent = page.callsTo('updateProject');
  const docs = sent[sent.length - 1]?.[1]?.docs || null;
  assert.deepEqual([sent.length, docs?.mode ?? null, docs?.push ?? null], [1, 'local', null]);
});

test('#304 a project with local documents shows "Local only" picked', async () => {
  const page = await documents({ record: { ...APP, docs: { mode: 'local' } }, location: LOCAL });
  const value = localValue(page);
  assert.equal(value !== null && String(page.$('#ps-docs').value) === value, true);
});

test('#304 the Documents summary of a local project says "Local only", not this repository', async () => {
  const page = await documents({ record: { ...APP, docs: { mode: 'local' } }, location: LOCAL });
  const summary = String(page.$('[data-testid="project-settings-summary-documents"]')?.textContent || '');
  assert.deepEqual([summary.includes('Local only'), summary.includes('This repository')], [true, false], summary);
});

test('#304 a local project hides the folder field and the push switch', async () => {
  const page = await documents({ record: { ...APP, docs: { mode: 'local' } }, location: LOCAL });
  assert.deepEqual([shown(page.$('#ps-docs-folder')), shown(page.$('#ps-docs-push-box'))], [false, false]);
});

test('#304 picking "Local only" hides the folder field at once', async () => {
  const page = await documents();
  assert.equal(shown(page.$('#ps-docs-folder')), true, 'the folder field shows for this repository');
  const value = localValue(page);
  assert.equal(value !== null, true, 'the select offers "Local only"');
  pick(page, value);
  await settle(20);
  assert.equal(shown(page.$('#ps-docs-folder')), false);
});
