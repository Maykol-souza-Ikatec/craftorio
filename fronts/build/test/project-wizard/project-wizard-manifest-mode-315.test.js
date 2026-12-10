// #315: the new-project wizard's step 3 (fronts/build/views/projects/project-wizard-workflows.js) suggests the way
// of working from the mode the repository declares in .craftorio/project.yaml (`kinds.feature` / `kinds.fix`
// `mode`, read by api.projectManifest as kinds.<kind>.inputs.mode) before the one the git history suggests
// (the profile's mode, landingOf in packages/engine/service/areas/workflow-interview.js); the fork choice of a
// repository the owner can't push to still wins; a manifest voided by its errors says so in step 3 (the
// Workflows screen's projects.workflows_manifest_errors text). Driven as
// project-wizard-default-kinds-790-791.test.js drives step 3, on the real page.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('@craftorio/ui-kit/test/page-pieces');
const W = require('../project-wizard-helpers');

const { PID, clone, jobs, CLI_OK } = W;
// the history the heuristic reads as `local` (the craftorio-demo import of 2026-12-06)
const PROFILE = { mode: 'local', ci: 'release', tests: 'unit' };
const profiled = (extra = {}) => ({
  projectId: PID, status: 'analyzing', profile: PROFILE, cli: CLI_OK, ...extra,
  jobs: jobs({ clone: { status: 'done' }, facts: { status: 'done' }, profile: { status: 'done', profile: PROFILE }, projectMap: { status: 'running' } }),
});
const RECORD = { id: PID, name: W.NAME, repo: W.REPO, folder: 'C:/ws/repos/new', exists: true };
const SET = [{ name: 'feature', category: 'solo' }, { name: 'fix', category: 'fix' }];
const REMOTE = {
  workflows: SET, default: 'feature',
  kinds: { feature: { name: 'feature', inputs: { mode: 'remote' } }, fix: { name: 'fix', inputs: { mode: 'remote' } } },
};
const VOIDED = {
  workflows: [], default: null, kinds: {},
  errors: [
    '.craftorio/project.yaml: default "feature" is not one of the manifest\'s workflows.',
    '.craftorio/project.yaml: kinds.feature names "feature", not one of the manifest\'s workflows.',
  ],
};

async function atWorkflows({ manifest = null, state = profiled() } = {}) {
  const app = await W.atAnalysis({
    api: {
      listProjects: async () => [clone(RECORD)],
      projectManifest: async () => clone(manifest),
      listWorkflows: async () => [],
      onboardingStatus: async () => clone(state),
      analyzeOnboarding: async (id) => ({ ...clone(state), projectId: id }),
    },
  });
  await W.press(app, 'wizard-workflows-choice-analyze');
  await W.emit(app, state);
  await app.settle(20);
  return app;
}

const way = (app) => W.byTestId(W.wizardMarkup(app), 'wizard-way-of-working');
const wayLine = (app) => H.findEl(W.wizardMarkup(app), (e) => String(e.attrs.class || '').split(/\s+/).includes('wizard-way-of-working'));
const lineText = (el) => (el ? H.visibleText(el.inner).replace(/\s+/g, ' ').trim() : '');
const selectOf = (app, kind) => H.findEl(W.wizardMarkup(app), (e) => e.attrs['data-testid'] === 'wizard-workflow-select' && e.attrs['data-workflow-kind'] === kind);
const pickedOf = (app, kind) => String(selectOf(app, kind)?.outer ?? '').match(/<option value="([^"]+)"[^>]*\bselected\b/)?.[1] || null;

test('#315 a manifest with mode remote wins over a history read as local: Remote preselected, the line names the manifest', { timeout: 30000 }, async () => {
  const app = await atWorkflows({ manifest: REMOTE });
  assert.ok(selectOf(app, 'default'), 'the manifest reached step 3 (its Default row, #790)');
  assert.equal(way(app)?.attrs['data-mode'], 'remote', 'the way of working follows the manifest\'s mode');
  assert.match(String(pickedOf(app, 'feature')), /^remote-/, 'the feature row starts on a remote variant');
  assert.match(String(pickedOf(app, 'fix')), /^remote-/, 'the fix row starts on a remote variant');
  assert.match(lineText(wayLine(app)), /\.craftorio\/project\.yaml/, 'the line says the mode came from .craftorio/project.yaml');
});

test('#315 with no manifest the git history\'s mode is suggested, as before', { timeout: 30000 }, async () => {
  const app = await atWorkflows({ manifest: null });
  assert.equal(way(app)?.attrs['data-mode'], 'local');
  assert.match(String(pickedOf(app, 'feature')), /^local-/);
  assert.doesNotMatch(lineText(wayLine(app)), /project\.yaml/);
});

test('#315 without push access the fork choice wins over a manifest with mode remote', { timeout: 30000 }, async () => {
  const declined = await atWorkflows({ manifest: REMOTE, state: profiled({ access: { push: false }, fork: { status: 'declined', repo: 'o/new' } }) });
  assert.equal(way(declined)?.attrs['data-mode'], 'local', 'fork declined: Local');
  const made = await atWorkflows({ manifest: REMOTE, state: profiled({ access: { push: false }, fork: { status: 'created', repo: 'o/new', url: 'https://github.com/me/new' } }) });
  assert.equal(way(made)?.attrs['data-mode'], 'fork', 'fork made: Fork + PR');
});

test('#315 a manifest voided by its errors shows them in step 3', { timeout: 30000 }, async () => {
  const app = await atWorkflows({ manifest: VOIDED });
  const text = H.visibleText(W.wizardMarkup(app)).replace(/\s+/g, ' ');
  assert.match(text, /The repository's workflows manifest has errors:/, 'step 3 says the manifest has errors');
  assert.match(text, /default "feature" is not one of the manifest's workflows/, 'step 3 names each error');
});
