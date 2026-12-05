// #291 (spec R14, mockup settings-workflows-by-type.png): Project Settings › Workflows becomes "Workflow by issue
// type": one row per type (fronts/analyser/views/project/project-settings.js) replacing the Feature / Fix selects.
// Acceptance tests, written before the code.
//
// Harness: packages/ui-kit/test/agent-chat-page-harness.js (the whole page on mini-dom: markup parsed, clicks bubble),
// opened on the project's Settings tab as project-settings-sections-267.test.js does.
// Data: the project record (`workflowKinds` { <kind>: { name, inputs } }, the kind of a type DefaultWorkflow.kindOfType
// (feat → feature): the owner's choice, #278's resolution order that the engine's kindEntry / kindWorkflow reads;
// `manifest.kinds` the repository's), api.listWorkflows (the installed workflows: feature, fix, refactor, write-doc,
// release; perf, style, test, deps, ci, chore and revert are not installed yet).
//
// The data-testid contract (the developer renders exactly these):
// - settings-type-table, with one settings-type-row-<type> per type (feat … revert, IssueTypes order);
// - settings-type-workflow-<type>: the row's select, its value the workflow name (no .yaml);
// - settings-type-badge-<type> with data-badge = default | adjusted | repository | soon (soon: not installed, its
//   text naming the workflow kindWorkflow falls back to: the project's Feature entry, its Fix entry for revert);
// - settings-type-mode-<type>: Merge local / Remote PR tiles (the picked one aria-pressed="true", data-value the
//   mode) where the workflow has modes; docs: "in the docs repository"; ci: "always remote PR";
// - settings-type-proof-<type>: what proves the type done (non-empty);
// - settings-type-filter-all | -adjusted | -missing: a row that does not match is hidden (the `hidden` attribute
//   or the class `hidden` on the row or an ancestor: both are accepted here);
// - settings-type-restore: puts every type back to its default (an unsaved change);
// - settings-type-manifest-note-<type>: on a row the repository's manifest chose, naming .craftorio/project.yaml;
// - Save (project-settings-save) sends api.updateProject(id, patch) with patch.workflowKinds.<kind>.name, never
//   workflowTypes (the engine does not read it).
const test = require('node:test');
const assert = require('node:assert/strict');
const DefaultWorkflow = require('@craftorio/shared/default-workflow');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const TYPES = ['feat', 'fix', 'perf', 'refactor', 'style', 'test', 'docs', 'build', 'ci', 'chore', 'revert'];
const MODE = { label: 'Mode', group: 'How it runs', type: 'string', enum: ['local', 'remote', 'fork'], default: 'local', project: true };
const wf = (name, inputs = {}) => ({ file: `${name}.yaml`, name, category: 'build', origin: 'bundled', steps: [], agents: {}, inputs: { task: { label: 'Task', type: 'string', required: true }, ...inputs } });
const WORKFLOWS = [wf('feature', { mode: MODE }), wf('fix', { mode: MODE }), wf('refactor', { mode: MODE }), wf('write-doc'), { ...wf('release'), inputs: {} }];
const PROJECT = { id: 'p1', name: 'Shop', description: '', repo: 'https://github.com/o/shop.git', folder: 'C:/p/shop', exists: true, isGit: true, runDefaults: {} };

async function settings(project = {}) {
  let record = { ...PROJECT, ...project };
  const page = await loadPage({
    api: {
      getSettings: async () => ({ setupDone: true }),
      listProjects: async () => [JSON.parse(JSON.stringify(record))],
      listWorkflows: async () => JSON.parse(JSON.stringify(WORKFLOWS)),
      listPipelines: async () => [],
      projectInputHints: async () => ({ runDefaults: {} }),
      projectManifest: async () => (record.manifest ? JSON.parse(JSON.stringify(record.manifest)) : null),
      listProjectRuns: async () => ({ runs: [], project: JSON.parse(JSON.stringify(record)), local: null }),
      updateProject: async (id, patch) => { record = { ...record, ...JSON.parse(JSON.stringify(patch)) }; return JSON.parse(JSON.stringify(record)); },
    },
  });
  page.run("openProjectView('p1', { tab: 'settings' })");
  await settle(40);
  await click(page, 'project-settings-nav-workflows');
  page.record = () => JSON.parse(JSON.stringify(record));
  return page;
}
const FILES = WORKFLOWS.map((w) => w.file);
// what the engine runs for an issue type of the saved record (projects.workflowForKind → kindWorkflow)
const engineRuns = (record, type) => DefaultWorkflow.kindWorkflow(record, record.manifest || null, DefaultWorkflow.kindOfType(type), FILES).name;

const q = (page, testid) => page.$(`[data-testid="${testid}"]`);
const shown = (el) => !!el && !el.closest('[hidden], .hidden');
const textOf = (el) => String(el?.textContent || '').replace(/\s+/g, ' ').trim();
const badge = (page, type) => { const el = q(page, `settings-type-badge-${type}`); return el ? el.getAttribute('data-badge') : null; };
const workflowOf = (page, type) => { const el = q(page, `settings-type-workflow-${type}`); return el ? String(el.value) : null; };
const shownRows = (page) => TYPES.filter((type) => shown(q(page, `settings-type-row-${type}`)));
const updates = (page) => page.callsTo('updateProject');
async function click(page, testid) {
  const el = q(page, testid);
  assert.equal(!!el, true, `[data-testid="${testid}"] exists`);
  el.click();
  await settle(20);
}
async function pick(page, type, name) {
  const el = q(page, `settings-type-workflow-${type}`);
  assert.equal(!!el, true, `the ${type} row has its select`);
  el.value = name;
  assert.equal(String(el.value), name, `${name} is one of the ${type} select's options`);
  el.dispatchEvent(new page.dom.classes.Event('change', { bubbles: true }));
  await settle(20);
}

test('#291 Workflows shows one row per issue type, in order, each with its select on the default and what proves it', async () => {
  const page = await settings();
  assert.equal(!!q(page, 'settings-type-table'), true, 'the settings-type-table');
  const rows = [...page.document.querySelectorAll('[data-testid^="settings-type-row-"]')].map((el) => el.getAttribute('data-testid').slice('settings-type-row-'.length));
  assert.deepEqual(rows, TYPES);
  assert.deepEqual(TYPES.map((type) => workflowOf(page, type)), ['feature', 'fix', 'perf', 'refactor', 'style', 'test', 'write-doc', 'deps', 'ci', 'chore', 'revert']);
  assert.deepEqual(TYPES.filter((type) => !textOf(q(page, `settings-type-proof-${type}`))), [], 'every row says what proves it');
});

test('#291 badges: an installed default is "default", a workflow not installed yet is "soon" and names the fallback that runs', async () => {
  const page = await settings();
  assert.deepEqual(TYPES.map((type) => badge(page, type)), ['default', 'default', 'soon', 'default', 'soon', 'soon', 'default', 'soon', 'soon', 'soon', 'soon']);
  assert.deepEqual([textOf(q(page, 'settings-type-badge-perf')).includes('feature'), textOf(q(page, 'settings-type-badge-revert')).includes('fix')], [true, true]);
});

test('#291 a "soon" badge names the workflow the engine really runs: the project\'s Feature entry, its Fix entry for revert', async () => {
  const project = { workflowKinds: { feature: { name: 'refactor', inputs: {} }, fix: { name: 'write-doc', inputs: {} } } };
  const page = await settings(project);
  const record = { ...PROJECT, ...project };
  assert.deepEqual([engineRuns(record, 'perf'), engineRuns(record, 'revert')], ['refactor', 'write-doc'], 'what kindWorkflow runs');
  assert.deepEqual([badge(page, 'perf'), badge(page, 'revert')], ['soon', 'soon']);
  const perf = textOf(q(page, 'settings-type-badge-perf'));
  const revert = textOf(q(page, 'settings-type-badge-revert'));
  assert.deepEqual([perf.includes('refactor'), revert.includes('write-doc')], [true, true], `perf: "${perf}", revert: "${revert}"`);
});

test('#291 the project\'s choice (a workflowKinds entry) is "adjusted"; a Fix entry is kept with its mode (nothing lost)', async () => {
  const page = await settings({ workflowKinds: { refactor: { name: 'feature', inputs: {} }, docs: { name: 'feature', inputs: {} }, fix: { name: 'fix', inputs: { mode: 'remote' } } } });
  assert.deepEqual([badge(page, 'refactor'), workflowOf(page, 'refactor'), badge(page, 'docs'), workflowOf(page, 'docs'), badge(page, 'fix'), workflowOf(page, 'fix')], ['adjusted', 'feature', 'adjusted', 'feature', 'adjusted', 'fix']);
  const pressed = [...(q(page, 'settings-type-mode-fix')?.querySelectorAll('[aria-pressed="true"]') || [])].map((el) => `${el.getAttribute('data-value') || ''} ${textOf(el)}`.toLowerCase());
  assert.equal(pressed.length, 1, 'one mode picked on the fix row');
  assert.equal(/remote/.test(pressed[0]), true, `the fix row's mode is Remote PR: ${pressed[0]}`);
});

test('#291 the mode column: docs runs in the docs repository, ci always as a remote PR', async () => {
  const page = await settings();
  assert.deepEqual([/docs/i.test(textOf(q(page, 'settings-type-mode-docs'))), /PR|pull request/i.test(textOf(q(page, 'settings-type-mode-ci')))], [true, true]);
});

test('#291 a row the repository\'s manifest chose is badged "repository" and says the change is written to .craftorio/project.yaml', async () => {
  // a cloned project: the manifest's kinds.fix (feature / fix only) and the copy the clone wrote in workflowKinds
  const entry = () => ({ name: 'fix', inputs: { mode: 'remote' } });
  const page = await settings({ manifest: { kinds: { fix: entry() } }, workflowKinds: { fix: entry() } });
  assert.deepEqual([badge(page, 'fix'), workflowOf(page, 'fix')], ['repository', 'fix']);
  assert.equal(textOf(q(page, 'settings-type-manifest-note-fix')).includes('.craftorio/project.yaml'), true);
  assert.equal(!!q(page, 'settings-type-manifest-note-feat'), false, 'no note on a row the manifest did not choose');
});

test('#291 a non-feat/fix type the repository\'s manifest chose (kinds.docs) is badged "repository" with the manifest note', async () => {
  const entry = () => ({ name: 'feature', inputs: {} });
  const page = await settings({ manifest: { kinds: { docs: entry() } }, workflowKinds: { docs: entry() } });
  assert.deepEqual([badge(page, 'docs'), workflowOf(page, 'docs')], ['repository', 'feature']);
  assert.equal(textOf(q(page, 'settings-type-manifest-note-docs')).includes('.craftorio/project.yaml'), true);
});

test('#291 a mode-only change of a type is listed in the save bar by its mode, not as "<workflow> → <same workflow>"', async () => {
  const page = await settings();
  const tile = q(page, 'settings-type-mode-refactor')?.querySelector('[data-value="remote"]');
  assert.equal(!!tile, true, 'the refactor row has a Remote PR tile');
  tile.click();
  await settle(20);
  const items = [...page.document.querySelectorAll('[data-testid="savebar-change"]')].map(textOf);
  const mine = items.filter((s) => s.includes('refactor'));
  assert.equal(mine.length, 1, `one save bar item for refactor: ${JSON.stringify(items)}`);
  assert.deepEqual([/remote/i.test(mine[0]), /refactor\s*→\s*refactor/.test(mine[0])], [true, false], mine[0]);
});

test('#291 picking a type\'s workflow keeps the focus on that type\'s select', async () => {
  const page = await settings();
  q(page, 'settings-type-workflow-perf').focus();
  await pick(page, 'perf', 'refactor');
  const active = page.document.activeElement;
  assert.equal(active ? active.getAttribute('data-testid') : null, 'settings-type-workflow-perf');
});

test('#291 the filters: Adjusted shows the project\'s choices only, Not installed yet the "soon" rows, All every row', async () => {
  const page = await settings({ workflowKinds: { refactor: { name: 'feature', inputs: {} } } });
  await click(page, 'settings-type-filter-adjusted');
  const adjusted = shownRows(page);
  await click(page, 'settings-type-filter-missing');
  const missing = shownRows(page);
  await click(page, 'settings-type-filter-all');
  assert.deepEqual([adjusted, missing, shownRows(page)], [['refactor'], ['perf', 'style', 'test', 'build', 'ci', 'chore', 'revert'], TYPES]);
});

test('#291 picking another workflow for a type and saving sends workflowKinds.<kind>.name, which the engine then runs; the row is "adjusted"', async () => {
  const page = await settings();
  await pick(page, 'perf', 'refactor');
  await pick(page, 'docs', 'feature');
  assert.equal(updates(page).length, 0, 'nothing sent before Save');
  await click(page, 'project-settings-save');
  const sent = updates(page);
  assert.equal(sent.length, 1, 'one updateProject');
  const patch = sent[0][1] || {};
  assert.deepEqual([sent[0][0], patch.workflowKinds?.perf?.name ?? null, patch.workflowKinds?.docs?.name ?? null, patch.workflowTypes ?? null], ['p1', 'refactor', 'feature', null]);
  // the round trip: what Settings saved is what the engine's resolution runs
  assert.deepEqual([engineRuns(page.record(), 'perf'), engineRuns(page.record(), 'docs')], ['refactor', 'feature']);
  assert.deepEqual([badge(page, 'perf'), badge(page, 'docs')], ['adjusted', 'adjusted']);
});

test('#291 picking a saved type\'s own default back and saving drops its entry; the row is "default" again', async () => {
  const page = await settings({ workflowKinds: { docs: { name: 'feature', inputs: {} }, refactor: { name: 'feature', inputs: {} } } });
  assert.deepEqual([workflowOf(page, 'docs'), badge(page, 'docs')], ['feature', 'adjusted']);
  await pick(page, 'docs', 'write-doc');
  assert.deepEqual([workflowOf(page, 'docs'), badge(page, 'docs'), badge(page, 'refactor')], ['write-doc', 'default', 'adjusted'], 'the badge before Save');
  await click(page, 'project-settings-save');
  const sent = updates(page);
  assert.equal(sent.length, 1, 'one updateProject');
  const patch = sent[0][1] || {};
  assert.deepEqual([patch.workflowKinds?.docs ?? null, patch.workflowKinds?.refactor?.name ?? null], [null, 'feature'], 'the docs entry dropped, the untouched refactor entry kept');
  assert.deepEqual([page.record().workflowKinds?.docs ?? null, engineRuns(page.record(), 'docs')], [null, 'write-doc']);
  assert.deepEqual([workflowOf(page, 'docs'), badge(page, 'docs'), badge(page, 'refactor')], ['write-doc', 'default', 'adjusted']);
});

test('#291 Restore defaults puts every type back and Save drops the project\'s choices', async () => {
  const page = await settings({ workflowKinds: { refactor: { name: 'feature', inputs: {} }, docs: { name: 'feature', inputs: {} } } });
  await click(page, 'settings-type-restore');
  assert.deepEqual([workflowOf(page, 'refactor'), badge(page, 'refactor'), workflowOf(page, 'docs'), badge(page, 'docs')], ['refactor', 'default', 'write-doc', 'default']);
  await click(page, 'project-settings-save');
  const sent = updates(page);
  assert.equal(sent.length, 1, 'one updateProject');
  const patch = sent[0][1] || {};
  assert.deepEqual(['workflowKinds' in patch, patch.workflowKinds ?? null, patch.workflowTypes ?? null], [true, null, null]);
  assert.deepEqual([engineRuns(page.record(), 'refactor'), engineRuns(page.record(), 'docs')], ['refactor', 'write-doc']);
});

test('#291 saving another feat workflow writes the Feature entry and the default workflow, never workflowTypes.feat', async () => {
  const page = await settings();
  await pick(page, 'feat', 'refactor');
  await click(page, 'project-settings-save');
  const sent = updates(page);
  assert.equal(sent.length, 1, 'one updateProject');
  const patch = sent[0][1] || {};
  assert.deepEqual([patch.workflowKinds?.feature?.name ?? null, patch.defaultWorkflow ?? null, patch.workflowTypes?.feat ?? null], ['refactor', 'refactor', null]);
  assert.deepEqual([workflowOf(page, 'feat'), badge(page, 'feat')], ['refactor', 'adjusted']);
});

test('#291 saving another fix workflow writes the Fix entry, never workflowTypes.fix nor the default workflow', async () => {
  const page = await settings();
  await pick(page, 'fix', 'feature');
  await click(page, 'project-settings-save');
  const sent = updates(page);
  assert.equal(sent.length, 1, 'one updateProject');
  const patch = sent[0][1] || {};
  assert.deepEqual([patch.workflowKinds?.fix?.name ?? null, 'defaultWorkflow' in patch, patch.workflowTypes?.fix ?? null], ['feature', false, null]);
  assert.deepEqual([workflowOf(page, 'fix'), badge(page, 'fix')], ['feature', 'adjusted']);
});

test('#291 saving only the fix workflow leaves the feat row on its default badge', async () => {
  const page = await settings();
  await pick(page, 'fix', 'feature');
  await click(page, 'project-settings-save');
  assert.deepEqual([workflowOf(page, 'feat'), badge(page, 'feat')], ['feature', 'default']);
});

test('#291 Restore defaults on a project with Feature / Fix entries and a default workflow drops them all', async () => {
  const page = await settings({ defaultWorkflow: 'refactor', workflowKinds: { feature: { name: 'refactor', inputs: {} }, fix: { name: 'feature', inputs: {} } } });
  assert.deepEqual([workflowOf(page, 'feat'), workflowOf(page, 'fix')], ['refactor', 'feature']);
  await click(page, 'settings-type-restore');
  assert.deepEqual([workflowOf(page, 'feat'), badge(page, 'feat'), workflowOf(page, 'fix'), badge(page, 'fix')], ['feature', 'default', 'fix', 'default']);
  await click(page, 'project-settings-save');
  const sent = updates(page);
  assert.equal(sent.length, 1, 'one updateProject');
  const patch = sent[0][1] || {};
  assert.deepEqual(['workflowKinds' in patch, patch.workflowKinds ?? null, 'defaultWorkflow' in patch, patch.defaultWorkflow ?? null], [true, null, true, null]);
});
