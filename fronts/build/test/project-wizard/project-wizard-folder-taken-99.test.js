// #99: the create step's folder in repos/ (fronts/build/views/projects/project-wizard-new-folder.js) when it is
// already taken, on the real page (renderer-app-harness via project-wizard-helpers.js):
// - a listed project whose folder is …/repos/<slug> (an imported clone): wizard-new-folder-taken names
//   <workspace>/repos/<slug> and Next is off; another name hides the line and Next works again;
// - the engine's refusal at Next (api.createOnboarding rejects "The folder …/repos/<slug> is not empty…"): the line
//   shows, no toast, the wizard stays on the repository step; any other error is still the toast;
// - a project made before #99 (its record's folder <workspace>/projects/<id>), resumed and back on its create step:
//   the folder line is the record's folder, never rebuilt in repos/ from the slug.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const H = require('@craftorio/ui-kit/test/page-pieces');
const W = require('../project-wizard-helpers');

const I18N_DIR = path.join(path.dirname(require.resolve('@craftorio/shared/package.json')), 'i18n');
const EN = JSON.parse(fs.readFileSync(path.join(I18N_DIR, 'en.json'), 'utf8'));
const CREATE_FAILED = EN['onboarding.new_create_failed'];

const IMPORTED = { id: 'shared-notes', name: 'Shared notes', folder: '/ws/repos/notes', repo: 'https://github.com/acme/notes.git', status: 'ready', exists: true };
const created = { projectId: 'notes', status: 'ready', jobs: W.jobs({ clone: { status: 'skipped' } }), cli: null };

// the create step of a new project, the listed projects `projects`, api.createOnboarding `createOnboarding`
async function atCreate({ projects = [], createOnboarding = async () => W.clone(created) } = {}) {
  const app = W.page({
    api: {
      listProjects: async () => W.clone(projects),
      onboardingAccounts: async () => [],
      createOnboarding,
      onboardingStatus: async () => W.clone(created),
    },
  });
  await app.boot();
  W.wizard(app).open();
  await app.settle(20);
  await W.press(app, 'wizard-source-new');
  await W.press(app, 'wizard-next');
  assert.equal(W.currentStep(app), 'repository', 'the create step');
  return app;
}

// a line's state: shown when updated in place (its live element, hidden false, with text) or drawn shown (its
// markup without `hidden`, with text); the harness's fake DOM keeps a live element's properties across a render
function line(app, testid) {
  const el = W.byTestId(W.wizardMarkup(app), testid);
  const live = W.existing(app, testid);
  const liveText = String(live?.textContent || '').trim();
  const drawnText = el ? H.visibleText(el.inner).trim() : '';
  const shown = (live?.hidden === false && !!liveText) || (!!el && !('hidden' in el.attrs) && !!drawnText);
  return { shown, text: liveText || drawnText };
}

function nextDisabled(app) {
  const live = W.existing(app, 'wizard-next');
  if (typeof live?.disabled === 'boolean') return live.disabled;
  return 'disabled' in (W.byTestId(W.wizardMarkup(app), 'wizard-next')?.attrs || {});
}

const toastText = (app) => String(W.existing(app, 'toast')?.innerHTML || '') + String(W.existing(app, 'toast')?.textContent || '');

// ---- a listed imported project holds <workspace>/repos/<slug> ---------------------------------------------------

test('#99 create step: a name whose repos/ folder an imported project holds shows wizard-new-folder-taken naming it', { timeout: 20000 }, async () => {
  const app = await atCreate({ projects: [IMPORTED] });
  await W.typeInto(app, '#wizard-new-name', 'Notes');
  const taken = line(app, 'wizard-new-folder-taken');
  assert.equal(taken.shown, true, `the taken line: ${JSON.stringify(taken)}`);
  assert.match(taken.text, /<workspace>\/repos\/notes\b/, `the taken line: ${taken.text}`);
});

test('#99 create step: while its repos/ folder is taken, Next is off', { timeout: 20000 }, async () => {
  const app = await atCreate({ projects: [IMPORTED] });
  await W.typeInto(app, '#wizard-new-name', 'Notes');
  assert.equal(nextDisabled(app), true);
});

test('#99 create step: another name hides the taken line and turns Next on again', { timeout: 20000 }, async () => {
  const app = await atCreate({ projects: [IMPORTED] });
  await W.typeInto(app, '#wizard-new-name', 'Notes');
  await W.typeInto(app, '#wizard-new-name', 'Field Notes');
  assert.equal(line(app, 'wizard-new-folder-taken').shown, false);
  assert.equal(nextDisabled(app), false);
});

test('#99 create step: a free name shows no taken line', { timeout: 20000 }, async () => {
  const app = await atCreate({ projects: [IMPORTED] });
  await W.typeInto(app, '#wizard-new-name', 'Field Notes');
  assert.equal(line(app, 'wizard-new-folder-taken').shown, false);
});

// ---- the engine refuses the folder at Next ---------------------------------------------------------------------

const refusal = () => Promise.reject(new Error('The folder /ws/repos/notes is not empty; a new project needs an empty folder. Choose another name.'));

test('#99 Next refused by the engine (repos/<slug> not empty): the taken line names the folder, no toast', { timeout: 20000 }, async () => {
  const app = await atCreate({ createOnboarding: refusal });
  await W.typeInto(app, '#wizard-new-name', 'Notes');
  await W.press(app, 'wizard-next');
  await app.settle(20);
  const taken = line(app, 'wizard-new-folder-taken');
  assert.equal(taken.shown, true, `the taken line: ${JSON.stringify(taken)}`);
  assert.match(taken.text, /repos\/notes\b/);
  assert.equal(toastText(app).includes(CREATE_FAILED), false, `the toast: ${toastText(app)}`);
});

test('#99 Next refused by the engine: the wizard stays on the repository step with Next off', { timeout: 20000 }, async () => {
  const app = await atCreate({ createOnboarding: refusal });
  await W.typeInto(app, '#wizard-new-name', 'Notes');
  await W.press(app, 'wizard-next');
  await app.settle(20);
  assert.equal(W.currentStep(app), 'repository');
  assert.equal(nextDisabled(app), true);
});

test('#99 Next failing for another reason still shows the toast, and no taken line', { timeout: 20000 }, async () => {
  const app = await atCreate({ createOnboarding: () => Promise.reject(new Error('The repository of Notes could not be created: git init failed')) });
  await W.typeInto(app, '#wizard-new-name', 'Notes');
  await W.press(app, 'wizard-next');
  await app.settle(20);
  assert.equal(toastText(app).includes(CREATE_FAILED), true, `the toast: ${toastText(app)}`);
  assert.equal(line(app, 'wizard-new-folder-taken').shown, false);
});

// ---- a project made before #99, resumed ------------------------------------------------------------------------

test('#99 a project created before #99, resumed and back on its create step, shows its recorded folder in projects/', { timeout: 20000 }, async () => {
  const record = { id: 'old-notes', name: 'Old Notes', repo: '', folder: '/ws/projects/old-notes', exists: true, onboarding: { finished: false, step: 'analysis' } };
  const status = { ...W.clone(W.READY), projectId: 'old-notes', jobs: W.jobs({ clone: { status: 'skipped' } }), wizard: { step: 'analysis', picks: { source: 'new', name: 'Old Notes', workflowsMode: 'manual' }, finished: false } };
  const app = W.page({
    api: {
      getSettings: async () => ({ setupDone: true }),
      listProjects: async () => [W.clone(record)],
      listProjectRuns: async () => ({ runs: [], project: W.clone(record), local: null }),
      onboardingAccounts: async () => [],
      onboardingStatus: async () => W.clone(status),
      saveOnboardingWizard: async (data) => ({ ...W.clone(status), wizard: { step: data?.step, picks: W.clone(data?.picks), finished: false } }),
      getBacklog: async () => ({ issues: [] }),
    },
  });
  await app.boot();
  W.wizard(app).open({ projectId: 'old-notes' });
  await app.settle(20);
  assert.equal(W.currentStep(app), 'analysis', 'resumed on step 3');
  await W.press(app, 'wizard-back');
  await app.settle(20);
  assert.equal(W.currentStep(app), 'repository', 'back on the create step');
  const shown = line(app, 'wizard-new-folder').text;
  assert.match(shown, /projects[\\/]old-notes$/, `the folder line (the record's folder): ${shown}`);
  assert.equal(/repos[\\/]/.test(shown), false, `never rebuilt in repos/: ${shown}`);
});
