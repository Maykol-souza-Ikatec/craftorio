// fronts/build/views/projects/project-wizard-workflows.js (#142, review round 2): one effective default
// (the owner's pick, else the repository's workflow of step 3's way of working, else the manifest's `default`)
// is what the Default row selects and what Finish saves. A manifest whose `default` is the remote hero, worked
// in Local with "Also use the app's workflows" and Define manually: the row and Finish both say the local hero.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('@craftorio/ui-kit/test/page-pieces');
const W = require('../project-wizard-helpers');

const { PID, clone, jobs, CLI_OK } = W;
const LOCAL_HERO = 'ai-development-local-hero';
const REMOTE_HERO = 'ai-development-remote-hero';
const task = { task: { type: 'string', required: true } };
const RECORD = { id: PID, name: W.NAME, repo: W.REPO, folder: 'C:/ws/repos/new', exists: true };
const entry = (name) => ({ file: `${name}.yaml`, name, origin: 'repository', projectId: PID, accepted: true, trusted: true, steps: [], inputs: task, category: 'build' });
const ENTRIES = [entry(LOCAL_HERO), entry(REMOTE_HERO)];
const MANIFEST = { default: REMOTE_HERO, workflows: ENTRIES.map((e) => ({ name: e.name, file: `workflows/${e.file}`, category: 'build' })), kinds: {} };
const profile = { mode: 'local', ci: 'release', tests: 'unit' };
const analyzed = {
  projectId: PID, status: 'analyzed', profile, cli: CLI_OK,
  jobs: jobs({ clone: { status: 'done' }, facts: { status: 'done' }, profile: { status: 'done', profile }, projectMap: { status: 'done' }, ranking: { status: 'done' } }),
};

const NOTICE = 'wizard-default-awaiting-acceptance';
// step 3 with the app's choice on (Also use the app's workflows, Define manually) for `entries`, the manifest's
// default the remote hero, the way of working Local
async function manualRows(entries) {
  const app = await W.atAnalysis({
    api: {
      listProjects: async () => [clone(RECORD)],
      listWorkflows: async (opts = {}) => clone(opts?.projectId === PID && opts.repositoryOnly ? entries : []),
      projectManifest: async () => clone(MANIFEST),
      onboardingStatus: async () => clone(analyzed),
      updateProject: async (id, patch) => ({ ...clone(RECORD), ...JSON.parse(JSON.stringify(patch)) }),
      getBacklog: async () => ({ issues: [] }),
      backlogProgress: async () => null,
    },
  });
  await app.settle(20);
  await W.emit(app, analyzed);
  await W.press(app, 'wizard-also-app-workflows');
  await W.press(app, 'wizard-workflows-choice-manual');
  await app.settle(10);
  return app;
}
const defaultRowOf = (app) => H.findEl(W.wizardMarkup(app), (e) => e.attrs['data-testid'] === 'wizard-workflow' && e.attrs['data-kind'] === 'default');
const selectedOf = (row) => (String(row?.inner || '').match(/<option value="([^"]*)" selected/) || [])[1];

test('#142 #40\'s notice speaks of the effective default: the local hero not accepted, the manifest\'s remote hero accepted', { timeout: 30000 }, async () => {
  const app = await manualRows([{ ...entry(LOCAL_HERO), accepted: false, trusted: false }, entry(REMOTE_HERO)]);
  const row = defaultRowOf(app);
  assert.equal(row === null, false, 'the Default row shows');
  assert.equal(selectedOf(row), LOCAL_HERO, 'the row selects the local hero');
  const notices = H.findAll(W.wizardMarkup(app), (e) => e.attrs['data-testid'] === NOTICE);
  assert.equal(notices.length, 1, 'the notice shows once: the effective default waits for acceptance');
  assert.equal(W.byTestId(row.outer, NOTICE) === null, false, 'inside the Default row, named by its select');
});

test('#142 no #40 notice when the effective default is accepted, even if the manifest\'s default is not', { timeout: 30000 }, async () => {
  const app = await manualRows([entry(LOCAL_HERO), { ...entry(REMOTE_HERO), accepted: false, trusted: false }]);
  assert.equal(selectedOf(defaultRowOf(app)), LOCAL_HERO, 'the row selects the local hero');
  assert.equal(W.byTestId(W.wizardMarkup(app), NOTICE), null, 'no notice about the remote hero');
});

test('#142 the Default row selects the default Finish saves (the way of working\'s hero before the manifest\'s default)', { timeout: 30000 }, async () => {
  const app = await W.atAnalysis({
    api: {
      listProjects: async () => [clone(RECORD)],
      listWorkflows: async (opts = {}) => clone(opts?.projectId === PID && opts.repositoryOnly ? ENTRIES : []),
      projectManifest: async () => clone(MANIFEST),
      onboardingStatus: async () => clone(analyzed),
      updateProject: async (id, patch) => ({ ...clone(RECORD), ...JSON.parse(JSON.stringify(patch)) }),
      getBacklog: async () => ({ issues: [] }),
      backlogProgress: async () => null,
    },
  });
  await app.settle(20);
  await W.emit(app, analyzed);
  await W.clickRendered(app, W.byTestId(W.wizardMarkup(app), 'wizard-also-app-workflows'), ['#project-wizard']);
  await app.settle(10);
  await W.press(app, 'wizard-workflows-choice-manual');
  await app.settle(10);
  const html = W.wizardMarkup(app);
  const select = H.findEl(html, (e) => e.attrs['data-testid'] === 'wizard-workflow-select' && e.attrs['data-workflow-kind'] === 'default');
  assert.ok(select, 'the Default row shows');
  const picked = (String(select.inner).match(/<option value="([^"]*)" selected/) || [])[1];
  assert.equal(picked, LOCAL_HERO, `the Default row selects the local hero: ${select.inner}`);
  await W.emit(app, analyzed);
  await W.press(app, 'wizard-next');
  await app.settle(20);
  await Promise.race([W.press(app, 'wizard-finish'), app.settle(60)]);
  await app.settle(30);
  const calls = app.callsTo('updateProject');
  assert.equal(calls.length, 1, 'one api.updateProject call at Finish');
  assert.equal(calls[0][1].defaultWorkflow, LOCAL_HERO, 'Finish saves the default the row shows');
});
