// #142 acceptance, written before the code: a project whose repository has its own workflows
// (.craftorio/workflows/*.yaml: ai-development-local-hero, ai-development-remote-hero) uses them; the new-project
// wizard (fronts/build/views/projects/project-wizard*.js) does not ask which of the app's workflows to use. On the
// real page (packages/ui-kit/test/renderer-app-harness.js), driven as project-wizard-default-awaiting-acceptance-40
// and project-wizard-finish-workflows-729 drive it.
//
// The contract assumed here:
// - the repository's workflows reach the wizard as today (#40): api.listWorkflows({ projectId, repositoryOnly: true })
//   lists entries { file, name, origin: 'repository', accepted, ... } (accepted === false: refused until accepted,
//   packages/ui-kit/workflows-acceptance.js); the manifest (api.projectManifest) lists them too, with no `default`;
// - step 3 then shows data-testid="wizard-repo-workflows" headed "Repository workflows" (pt-BR "Workflows do
//   repositório"), one data-testid="wizard-repo-workflow" per entry with data-file="<entry.file>" and
//   data-accepted="true|false"; a not accepted one holds a button data-act="review-accept" data-file="<entry.file>"
//   "Review and accept" (pt-BR "Revisar e aceitar"), an accepted one none;
// - nothing about the app's workflows is asked: no Define manually (wizard-workflows-choice-manual), no app rows
//   (wizard-workflow data-kind feature / fix / release / ci), no wizard-workflow-tile; step 3's Next goes on to the
//   review at once;
// - data-testid="wizard-also-app-workflows" is the "Also use the app's workflows" toggle (pt-BR "Usar também os do
//   app"), a checkbox or a button, OFF by default (no `checked`, aria-checked / aria-pressed not "true"); turned on,
//   the app's choice shows again (its two ways in or its rows);
// - the review's project card (wizard-review-project) lists them in its Workflows well: one
//   data-testid="wizard-review-workflow" per entry with data-file and data-accepted, its text naming the workflow
//   and saying accepted or that it needs review / acceptance; no feature / fix / release chips;
// - Finish's api.updateProject patch: defaultWorkflow the repository's local hero when the way of working is local,
//   its remote hero in Remote PR (the profile's mode); its workflows the repository's (origin 'repository'), not
//   the app's feature / fix / release;
// - a repository with no workflow of its own: the wizard asks as today (the two ways in, the app's rows, the review's
//   feature / fix / release chips, defaultWorkflow 'feature').
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('@craftorio/ui-kit/test/page-pieces');
const W = require('../project-wizard-helpers');

const { PID, clone, jobs, CLI_OK } = W;
const LOCAL_HERO = 'ai-development-local-hero';
const REMOTE_HERO = 'ai-development-remote-hero';
const SHA = 'c0ffee1234567890';
const task = { task: { type: 'string', required: true } };
const RECORD = { id: PID, name: W.NAME, repo: W.REPO, folder: 'C:/ws/repos/new', exists: true };
const WORKSPACE = [
  { file: 'feature.yaml', name: 'feature', category: 'build', origin: 'bundled', steps: [], inputs: task },
  { file: 'fix.yaml', name: 'fix', category: 'build', origin: 'bundled', steps: [], inputs: task },
  { file: 'release.yaml', name: 'release', category: 'build', origin: 'bundled', steps: [], inputs: {} },
];
const repoEntry = (name, accepted) => ({
  file: `${name}.yaml`, name, origin: 'repository', projectId: PID, commit: SHA,
  changedCommit: accepted ? null : SHA, accepted, acceptedCommit: accepted ? SHA : null,
  trusted: accepted, steps: [], inputs: task, category: 'build',
});
// the local hero accepted, the remote hero waiting for acceptance
const TWO = [repoEntry(LOCAL_HERO, true), repoEntry(REMOTE_HERO, false)];
const manifestOf = (entries) => (entries.length
  ? { workflows: entries.map((e) => ({ name: e.name, file: `workflows/${e.file}`, category: 'build' })), kinds: {} }
  : null);

const profiledOf = (mode) => {
  const profile = { mode, ci: 'release', tests: 'unit' };
  return {
    projectId: PID, status: 'analyzing', profile, cli: CLI_OK,
    jobs: jobs({ clone: { status: 'done' }, facts: { status: 'done' }, profile: { status: 'done', profile }, projectMap: { status: 'running' } }),
  };
};
const analyzedOf = (mode) => {
  const profile = { mode, ci: 'release', tests: 'unit' };
  return {
    projectId: PID, status: 'analyzed', profile, cli: CLI_OK,
    jobs: jobs({ clone: { status: 'done' }, facts: { status: 'done' }, profile: { status: 'done', profile }, projectMap: { status: 'done' }, ranking: { status: 'done' } }),
  };
};

// The wizard on step 3 for a repository whose own workflows are `entries`, the interface in `lang`
async function atStep3({ entries = TWO, lang = 'en', mode = 'local', manifest = manifestOf(entries.filter((e) => !e.error)), api = {} } = {}) {
  const app = await W.atAnalysis({
    api: {
      ...api,
      listProjects: async () => [clone(RECORD)],
      listWorkflows: async (opts = {}) => {
        if (opts?.projectId !== PID) return clone(WORKSPACE);
        return clone(opts.repositoryOnly ? entries : [...WORKSPACE, ...entries]);
      },
      projectManifest: async () => clone(manifest),
      onboardingStatus: async () => clone(analyzedOf(mode)),
      analyzeOnboarding: async (id) => ({ ...clone(profiledOf(mode)), projectId: id }),
      updateProject: async (id, patch) => ({ ...clone(RECORD), ...JSON.parse(JSON.stringify(patch)) }),
      getBacklog: async () => ({ issues: [] }),
      backlogProgress: async () => null,
      addRefactorToRoadmap: async () => ({}),
      createDiscoveryCard: async () => ({}),
    },
    record: (a) => { if (lang !== 'en') a.sandbox.I18n.setLanguage(lang); },
  });
  await app.settle(20);
  return app;
}

const markup = (app) => W.wizardMarkup(app);
const all = (html, testid) => H.findAll(html, (e) => e.attrs['data-testid'] === testid);
const textOf = (el) => (el ? H.visibleText(el.inner) : '');
const repoRows = (app) => all(markup(app), 'wizard-repo-workflow');
const rowOf = (app, name) => repoRows(app).find((r) => r.attrs['data-file'] === `${name}.yaml`) || null;
const reviewAcceptOf = (row) => H.findEl(row?.inner || '', (e) => e.attrs['data-act'] === 'review-accept');
const APP_KINDS = ['feature', 'fix', 'release', 'ci'];
const appRows = (app) => all(markup(app), 'wizard-workflow').filter((r) => APP_KINDS.includes(r.attrs['data-kind'])).length;
const toggleOf = (app) => W.byTestId(markup(app), 'wizard-also-app-workflows');
const isOn = (el) => 'checked' in el.attrs || el.attrs['aria-checked'] === 'true' || el.attrs['aria-pressed'] === 'true';

// Turns the "Also use the app's workflows" toggle on: a click (a button), then a change with checked (a checkbox)
async function turnOn(app) {
  const el = toggleOf(app);
  assert.ok(el, 'step 3 shows data-testid="wizard-also-app-workflows"');
  await W.clickRendered(app, el, ['#project-wizard']);
  await app.settle(10);
  const now = toggleOf(app);
  if (now && isOn(now)) return;
  const node = app.el(now?.attrs.id ? `#${now.attrs.id}` : '[data-test-142-toggle]');
  node.tagName = 'INPUT';
  node.type = 'checkbox';
  node.checked = true;
  node.dataset.testid = 'wizard-also-app-workflows';
  const root = app.el('#project-wizard');
  for (const type of ['change', 'input']) {
    for (const target of [node, root]) {
      const ev = { type, target: node, currentTarget: target, preventDefault() {}, stopPropagation() {} };
      if (target === node) await node[`on${type}`]?.(ev);
      for (const fn of target.listeners[type] || []) await fn(ev);
    }
  }
  await app.settle(10);
}

// From step 3 to the review: Analyze when the wizard still offers it, the profile of `mode`, then Next
async function toReview(app, mode = 'local') {
  if (W.byTestId(markup(app), 'wizard-workflows-choice-analyze') && !repoRows(app).length) await W.press(app, 'wizard-workflows-choice-analyze');
  await W.emit(app, profiledOf(mode));
  await W.emit(app, analyzedOf(mode));
  await W.press(app, 'wizard-next');
  await app.settle(20);
  assert.equal(W.currentStep(app), 'review', 'the review');
}

async function finish(app) {
  await Promise.race([W.press(app, 'wizard-finish'), app.settle(60)]);
  await app.settle(30);
  const calls = app.callsTo('updateProject');
  assert.equal(calls.length, 1, `one api.updateProject call at Finish (${calls.length})`);
  return JSON.parse(JSON.stringify(calls[0][1]));
}

// ---- a repository with two workflows of its own ---------------------------------------------------------------

test('#142 step 3: the repository\'s two workflows show under "Repository workflows", each with its file and acceptance', { timeout: 30000 }, async () => {
  const app = await atStep3();
  assert.equal(W.currentStep(app), 'analysis', 'step 3');
  const section = W.byTestId(markup(app), 'wizard-repo-workflows');
  assert.equal(section === null, false, 'step 3 shows data-testid="wizard-repo-workflows" without any choice made');
  assert.match(textOf(section), /Repository workflows/);
  assert.deepEqual(repoRows(app).map((r) => String(r.attrs['data-file'])).sort(), [`${LOCAL_HERO}.yaml`, `${REMOTE_HERO}.yaml`]);
  assert.equal(textOf(rowOf(app, LOCAL_HERO)).includes(LOCAL_HERO), true, textOf(rowOf(app, LOCAL_HERO)));
  assert.equal(textOf(rowOf(app, REMOTE_HERO)).includes(REMOTE_HERO), true, textOf(rowOf(app, REMOTE_HERO)));
  assert.equal(String(rowOf(app, LOCAL_HERO).attrs['data-accepted']), 'true', 'the local hero is accepted');
  assert.equal(String(rowOf(app, REMOTE_HERO).attrs['data-accepted']), 'false', 'the remote hero is not');
});

test('#142 step 3: the not accepted workflow shows "Review and accept" right there, the accepted one does not', { timeout: 30000 }, async () => {
  const app = await atStep3();
  const button = reviewAcceptOf(rowOf(app, REMOTE_HERO));
  assert.equal(button === null, false, 'the remote hero\'s row has data-act="review-accept"');
  assert.match(textOf(button), /review and accept/i);
  assert.equal(String(button.attrs['data-file']), `${REMOTE_HERO}.yaml`, 'on its own file');
  assert.equal(reviewAcceptOf(rowOf(app, LOCAL_HERO)), null, 'the accepted local hero has no Review and accept');
});

test('#142 step 3: nothing about the app\'s workflows is asked, and Next goes on to the review', { timeout: 30000 }, async () => {
  const app = await atStep3();
  assert.equal(repoRows(app).length, 2, 'fixture: the repository workflows show');
  assert.equal(W.byTestId(markup(app), 'wizard-workflows-choice-manual'), null, 'no Define manually');
  assert.equal(appRows(app), 0, 'no row of the app\'s feature / fix / release / CI');
  assert.equal(all(markup(app), 'wizard-workflow-tile').length, 0, 'no app workflow tile');
  await W.press(app, 'wizard-next');
  await app.settle(20);
  assert.equal(W.currentStep(app), 'review', 'Next goes on to the review without any choice made');
});

test('#142 step 3: "Also use the app\'s workflows" is offered, off by default', { timeout: 30000 }, async () => {
  const app = await atStep3();
  const el = toggleOf(app);
  assert.equal(el === null, false, 'step 3 shows data-testid="wizard-also-app-workflows"');
  assert.equal(isOn(el), false, 'off by default');
  assert.match(H.visibleText(markup(app)), /Also use the app's workflows/);
});

test('#142 step 3: turned on, the toggle brings the app\'s choice back beside the repository\'s workflows', { timeout: 30000 }, async () => {
  const app = await atStep3();
  await turnOn(app);
  const asked = W.byTestId(markup(app), 'wizard-workflows-choice-manual') !== null || appRows(app) > 0;
  assert.equal(asked, true, 'the app\'s two ways in or its rows show');
  assert.equal(repoRows(app).length, 2, 'the repository workflows still show');
});

test('#142 step 3 in pt-BR: "Workflows do repositório", "Usar também os do app" and "Revisar e aceitar"', { timeout: 30000 }, async () => {
  const app = await atStep3({ lang: 'pt-BR' });
  assert.match(textOf(W.byTestId(markup(app), 'wizard-repo-workflows')), /Workflows do repositório/);
  assert.match(H.visibleText(markup(app)), /Usar também os do app/);
  assert.match(textOf(reviewAcceptOf(rowOf(app, REMOTE_HERO))), /Revisar e aceitar/);
});

test('#142 review: the Workflows card lists the repository\'s workflows, which are accepted and which still need it', { timeout: 30000 }, async () => {
  const app = await atStep3();
  await toReview(app);
  const card = W.byTestId(markup(app), 'wizard-review-project');
  assert.equal(card === null, false, 'the review\'s project card');
  const entries = all(card.outer, 'wizard-review-workflow');
  assert.deepEqual(entries.map((e) => String(e.attrs['data-file'])).sort(), [`${LOCAL_HERO}.yaml`, `${REMOTE_HERO}.yaml`]);
  const local = entries.find((e) => e.attrs['data-file'] === `${LOCAL_HERO}.yaml`);
  const remote = entries.find((e) => e.attrs['data-file'] === `${REMOTE_HERO}.yaml`);
  assert.equal(String(local.attrs['data-accepted']), 'true');
  assert.equal(String(remote.attrs['data-accepted']), 'false');
  assert.equal(textOf(local).includes(LOCAL_HERO), true, textOf(local));
  assert.equal(textOf(remote).includes(REMOTE_HERO), true, textOf(remote));
  assert.match(textOf(local), /accepted/i);
  assert.match(textOf(remote), /review|accept/i);
  assert.notEqual(textOf(remote), textOf(local).replace(LOCAL_HERO, REMOTE_HERO), 'the two say different things');
  const chips = H.findAll(card.outer, (e) => String(e.attrs.class || '').split(/\s+/).includes('wizard-chip')).map((e) => textOf(e));
  assert.deepEqual(chips.filter((c) => ['feature', 'fix', 'release'].includes(c)), [], 'not "feature · fix · release"');
});

test('#142 Finish in the local way of working: the repository\'s local hero is the default, its workflows the project\'s', { timeout: 30000 }, async () => {
  const app = await atStep3({ mode: 'local' });
  await toReview(app, 'local');
  const patch = await finish(app);
  assert.equal(patch.defaultWorkflow, LOCAL_HERO);
  const names = (patch.workflows || []).map((w) => String(w?.name || '').replace(/\.ya?ml$/, '')).sort();
  assert.deepEqual(names, [LOCAL_HERO, REMOTE_HERO], `the repository's workflows: ${JSON.stringify(patch.workflows)}`);
  assert.equal((patch.workflows || []).every((w) => w?.origin === 'repository'), true, 'each from the repository');
});

test('#142 Finish in Remote PR: the repository\'s remote hero is the default', { timeout: 30000 }, async () => {
  const app = await atStep3({ mode: 'remote' });
  await toReview(app, 'remote');
  const patch = await finish(app);
  assert.equal(patch.defaultWorkflow, REMOTE_HERO);
});

// ---- review round 2: the listing's odd entries, the names, the resumed checkbox ---------------------------------

// the listing (api.listWorkflows({ repositoryOnly })) also carries the manifest's error entry (packages/engine/
// service/areas/workflows.js: file 'project.yaml', origin 'repository', no `accepted`, an `error`): no workflow
const MANIFEST_ERROR = { file: 'project.yaml', name: '.craftorio/project.yaml', origin: 'repository', projectId: PID, error: 'bad yaml', steps: [] };

test('#142 the manifest\'s error entry is no workflow: not on step 3, not on the review, not saved, not the default', { timeout: 30000 }, async () => {
  const app = await atStep3({ entries: [MANIFEST_ERROR, ...TWO] });
  assert.deepEqual(repoRows(app).map((r) => String(r.attrs['data-file'])).sort(), [`${LOCAL_HERO}.yaml`, `${REMOTE_HERO}.yaml`], 'step 3');
  await toReview(app);
  const card = W.byTestId(markup(app), 'wizard-review-project');
  assert.deepEqual(all(card?.outer || '', 'wizard-review-workflow').map((e) => String(e.attrs['data-file'])).sort(), [`${LOCAL_HERO}.yaml`, `${REMOTE_HERO}.yaml`], 'the review');
  const patch = await finish(app);
  const names = (patch.workflows || []).map((w) => String(w?.name || '')).sort();
  assert.deepEqual(names, [LOCAL_HERO, REMOTE_HERO], 'saved: the two workflows only');
  assert.equal(patch.defaultWorkflow, LOCAL_HERO);
});

test('#142 a repository with only the manifest\'s error entry: the wizard asks the app\'s choice as today', { timeout: 30000 }, async () => {
  const app = await atStep3({ entries: [MANIFEST_ERROR], manifest: null });
  assert.equal(W.byTestId(markup(app), 'wizard-repo-workflows'), null, 'no Repository workflows');
  assert.equal(W.byTestId(markup(app), 'wizard-workflows-choice-manual') === null, false, 'Define manually');
});

test('#142 a workflow whose metadata.name differs from its file shows and is saved by its file\'s name', { timeout: 30000 }, async () => {
  const odd = [{ ...repoEntry(LOCAL_HERO, true), name: 'AI Development (local hero)' }, { ...repoEntry(REMOTE_HERO, false), name: 'AI Development (remote hero)' }];
  const app = await atStep3({ entries: odd, manifest: manifestOf(TWO) });
  assert.equal(textOf(rowOf(app, LOCAL_HERO)).includes(LOCAL_HERO), true, textOf(rowOf(app, LOCAL_HERO)));
  await toReview(app);
  const card = W.byTestId(markup(app), 'wizard-review-project');
  const local = all(card?.outer || '', 'wizard-review-workflow').find((e) => e.attrs['data-file'] === `${LOCAL_HERO}.yaml`);
  assert.equal(textOf(local).includes(LOCAL_HERO), true, textOf(local));
  const patch = await finish(app);
  assert.deepEqual((patch.workflows || []).map((w) => w?.name).sort(), [LOCAL_HERO, REMOTE_HERO]);
  assert.equal(patch.defaultWorkflow, LOCAL_HERO);
});

test('#142 "Also use the app\'s workflows" turned on is saved with the wizard before Review and accept closes it', { timeout: 30000 }, async () => {
  const app = await atStep3({ api: { saveOnboardingWizard: async () => ({}) } });
  await W.press(app, 'wizard-also-app-workflows');
  assert.equal(isOn(toggleOf(app)), true, 'checked');
  await W.clickRendered(app, reviewAcceptOf(rowOf(app, REMOTE_HERO)), ['#project-wizard']);
  await app.settle(20);
  const last = JSON.parse(JSON.stringify(app.callsTo('saveOnboardingWizard').at(-1)?.[0] || {}));
  assert.equal(last.picks?.alsoApp, true, `the last saved picks: ${JSON.stringify(last.picks)}`);
});

test('#142 a resumed onboarding brings "Also use the app\'s workflows" back on, with the app\'s choice under the repository\'s', { timeout: 30000 }, async () => {
  const record = { ...RECORD, onboarding: { finished: false, step: 'analysis' } };
  const status = { ...analyzedOf('local'), wizard: { step: 'analysis', picks: { source: 'import', repository: W.REPO, name: W.NAME, alsoApp: true }, finished: false } };
  const app = W.page({
    api: {
      getSettings: async () => ({ setupDone: true }),
      listProjects: async () => [clone(record)],
      listProjectRuns: async () => ({ runs: [], project: clone(record), local: null }),
      listWorkflows: async (opts = {}) => clone(opts?.projectId === PID && opts.repositoryOnly ? TWO : WORKSPACE),
      projectManifest: async () => clone(manifestOf(TWO)),
      onboardingStatus: async () => clone(status),
      saveOnboardingWizard: async (data) => ({ ...clone(status), wizard: { step: data?.step, picks: clone(data?.picks), finished: false } }),
      getBacklog: async () => ({ issues: [] }),
      backlogProgress: async () => null,
    },
  });
  await app.boot();
  W.wizard(app).open({ projectId: PID });
  await app.settle(30);
  assert.equal(W.currentStep(app), 'analysis', 'resumed on step 3');
  assert.equal(repoRows(app).length, 2, 'the repository workflows');
  const el = toggleOf(app);
  assert.equal(el === null, false, 'the checkbox');
  assert.equal(isOn(el), true, 'back on');
  const asked = W.byTestId(markup(app), 'wizard-workflows-choice-manual') !== null || appRows(app) > 0;
  assert.equal(asked, true, 'the app\'s choice shows');
});

// ---- a repository with no workflow of its own: as today ------------------------------------------------------

test('#142 unchanged: a repository without workflows of its own gets the app\'s choice on step 3', { timeout: 30000 }, async () => {
  const app = await atStep3({ entries: [] });
  assert.equal(W.byTestId(markup(app), 'wizard-repo-workflows'), null, 'no Repository workflows');
  assert.equal(toggleOf(app), null, 'no "Also use the app\'s workflows"');
  assert.equal(W.byTestId(markup(app), 'wizard-workflows-choice-analyze') === null, false, 'Analyze the repository');
  assert.equal(W.byTestId(markup(app), 'wizard-workflows-choice-manual') === null, false, 'Define manually');
  await W.press(app, 'wizard-workflows-choice-manual');
  assert.equal(appRows(app), 4, 'the app\'s feature, fix, release and CI rows');
});

test('#142 unchanged: without repository workflows the review lists feature, fix and release and Finish saves feature', { timeout: 30000 }, async () => {
  const app = await atStep3({ entries: [], mode: 'remote' });
  await toReview(app, 'remote');
  const card = W.byTestId(markup(app), 'wizard-review-project');
  assert.equal(all(card?.outer || '', 'wizard-review-workflow').length, 0, 'no repository workflow entry');
  const chips = H.findAll(card?.outer || '', (e) => String(e.attrs.class || '').split(/\s+/).includes('wizard-chip')).map((e) => textOf(e));
  assert.deepEqual(chips.filter((c) => ['feature', 'fix', 'release'].includes(c)), ['feature', 'fix', 'release']);
  const patch = await finish(app);
  assert.equal(patch.defaultWorkflow, 'feature');
});
