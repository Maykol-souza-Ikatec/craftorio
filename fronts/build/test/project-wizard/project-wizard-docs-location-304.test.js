// #304 (phase 3 of #259 / #302): the new-project wizard (fronts/build/views/projects/project-wizard.js) asks where
// the project's documents live: this repository (the default), another repository (an existing workspace project,
// or a new one, public or private), or local only (the workspace, never a repository). Finish saves the choice on
// the project (api.updateProject's patch `docs`), read back through the engine's own projects.updateProject
// (cleanDocs) and docs-location.js. Acceptance tests, written before the code, on the real page, driven as
// project-wizard-work-model-633.test.js drives it (import, clone, Define manually, review, Finish).
//
// The interface assumed here is the one the E2E scenarios of #304 use (onboarding-start.feature,
// 105-local-import-remote-and-backlog.feature, 850-851-852-project-wizard-step3-review.feature and the steps
// `the wizard asks {string} with {string} chosen` / `I answer {string} to {string} in the wizard`):
// - on step 1 (create and import alike, once the repository and the name are entered) a question group
//   data-testid="wizard-question" (data-question="docs" suggested) titled "Where the documents live", its answers
//   buttons whose accessible name (aria-label, else their text) is exactly "This repository", "Another repository",
//   "Local only" (#475: "Local only" pressed by default on an import, "This repository" on a create; each answer
//   shows one line saying what it commits where);
// - after "Another repository", its own question group "Which repository" (data-question="docs-repo"): "An existing
//   one" / "A new one";
// - with "An existing one", a select data-testid="wizard-docs-repo" offering the other workspace projects (value:
//   the id);
// - with "A new one", a name field id="wizard-docs-new-name" and a question group "Visibility"
//   (data-question="docs-visibility"): "Public" / "Private"; a new private one shows data-testid="wizard-docs-lockdown"
//   saying it is locked down as craftorio-docs is;
// - the review's project card data-testid="wizard-review-project" says "Local only" when it is picked;
// - Finish's api.updateProject patch: no `docs` (or { mode: 'project' }) by default; { mode: 'repo', project } for
//   an existing repository; { mode: 'local' } for local only; { mode: 'new', name, visibility: 'public' |
//   'private' } for a new repository (the engine creates it, the private one with craftorio-docs' lockdown);
// - an incomplete choice ("An existing one" with no repository, "A new one" with no name) keeps the wizard on step 1:
//   Next does not start the import, so nothing falls back to this repository silently;
// - the engine's side of a new repository (projects.updateProject): a simulated engine refuses it with an error
//   naming the simulation, the project's record left unchanged (the wizard's Finish toast shows the error).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const H = require('@craftorio/ui-kit/test/page-pieces');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');
const W = require('../project-wizard-helpers');

const loadProjects = () => require('@craftorio/engine/domains/project/projects');
const loadLocation = () => require('@craftorio/engine/domains/project/docs-location');

const NAME = 'Shop';
const PROJECT = { id: W.PID, name: NAME, repo: W.REPO, folder: '/ws/repos/shop', exists: true, isGit: true };
const DOCS = { id: 'shop-docs', name: 'Shop Docs', repo: 'https://github.com/o/shop-docs.git', folder: '/ws/repos/shop-docs', exists: true, isGit: true };
const DOCS_QUESTION = 'Where the documents live';
const atStep = (projectId, step, picks) => ({ ...W.clone(W.READY), projectId, wizard: { step, picks: W.clone(picks), finished: false } });

function page() {
  const projects = [W.clone(PROJECT), W.clone(DOCS)];
  return loadApp({
    api: {
      getSettings: async () => ({ setupDone: true }),
      listProjects: async () => W.clone(projects),
      listProjectRuns: async (id) => ({ runs: [], project: projects.find((p) => p.id === id) || null, local: null }),
      onboardingAccounts: async () => [],
      onboardingRepos: async () => [],
      architectureEstimate: async () => ({ estimate: null }),
      startOnboarding: async () => W.clone(W.CLONING),
      onboardingStatus: async (id) => ({ ...W.clone(W.CLONING), projectId: id }),
      analyzeOnboarding: async (id) => ({ ...W.clone(W.ANALYZING), projectId: id }),
      retryOnboarding: async (id) => ({ ...W.clone(W.CLONING), projectId: id }),
      saveOnboardingWizard: async (data) => atStep(data?.projectId, data?.step, data?.picks),
      finishOnboarding: async (id) => ({ ...W.clone(W.READY), projectId: id }),
      updateProject: async (id, patch) => ({ ...W.clone(PROJECT), ...JSON.parse(JSON.stringify(patch)) }),
      addRefactorToRoadmap: async () => ({}),
      createDiscoveryCard: async () => ({}),
    },
  });
}

const control = (app, testid) => W.byTestId(W.wizardMarkup(app), testid);
const textOf = (el) => (el ? H.visibleText(el.inner) : '');

// a question group as the E2E finds it: a wizard-question whose text holds its title (the innermost one)
function question(app, title) {
  const groups = H.findAll(W.wizardMarkup(app), (e) => e.attrs['data-testid'] === 'wizard-question' && textOf(e).includes(title));
  return groups.sort((a, b) => a.outer.length - b.outer.length)[0] || null;
}
// its answers: the buttons inside it, each with its accessible name (aria-label, else its text) and aria-pressed
function answersOf(app, title) {
  const group = question(app, title);
  return H.findAll(group?.outer || '', (e) => e.name === 'button' || e.attrs.role === 'button')
    .map((el) => ({ el, label: el.attrs['aria-label'] ?? textOf(el), pressed: el.attrs['aria-pressed'] === 'true' }));
}
const answerLabels = (app, title) => answersOf(app, title).map((a) => a.label);
const pressedLabels = (app, title) => answersOf(app, title).filter((a) => a.pressed).map((a) => a.label);

// `I answer {label} to {title} in the wizard`: a click on the answer named exactly `label`, then it is pressed
async function answer(app, title, label) {
  assert.ok(question(app, title), `the wizard asks "${title}" (data-testid="wizard-question")`);
  const found = answersOf(app, title).find((a) => a.label === label);
  assert.ok(found, `the answer "${label}" to "${title}" (${JSON.stringify(answerLabels(app, title))})`);
  await W.clickRendered(app, found.el, ['#project-wizard']);
  await app.settle(10);
  assert.deepEqual(pressedLabels(app, title), [label], `"${label}" chosen for "${title}"`);
}

// the import of Shop on step 1, its repository and name entered: where the question is asked
async function atStepOne() {
  const app = page();
  await app.boot();
  W.wizard(app).open();
  await app.settle(10);
  await W.toRepository(app);
  await W.typeInto(app, '#wizard-repo', W.REPO);
  await W.typeInto(app, '#wizard-name', NAME);
  assert.ok(question(app, DOCS_QUESTION), `the wizard asks "${DOCS_QUESTION}" on step 1 (data-testid="wizard-question")`);
  return app;
}

// from step 1 on: Next (the import), the clone ready, the workflows defined by hand
async function toAnalysis(app) {
  await W.press(app, 'wizard-next');
  await W.emit(app, W.CLONING);
  await W.emit(app, W.READY);
  if (W.currentStep(app) !== 'analysis') await W.press(app, 'wizard-next');
  assert.equal(W.currentStep(app), 'analysis', 'the wizard is on the analysis step');
  await W.defineWorkflows(app, 'manual');
}

async function toReview(app) {
  await toAnalysis(app);
  if (W.currentStep(app) !== 'review') await W.press(app, 'wizard-next');
  assert.equal(W.currentStep(app), 'review', 'the review');
}

async function finish(app) {
  await toReview(app);
  await Promise.race([W.press(app, 'wizard-finish'), app.settle(60)]);
  await app.settle(30);
}

// a select changed as the owner does it: its value, then its change / input events on it and the wizard's root
async function select(app, testid, value) {
  const now = control(app, testid);
  assert.ok(now, `the wizard shows data-testid="${testid}"`);
  const target = app.el(now.attrs.id ? `#${now.attrs.id}` : `[data-test-304-${testid}]`);
  target.tagName = 'SELECT';
  for (const [k, v] of Object.entries(now.attrs)) if (k.startsWith('data-')) target.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
  if (now.attrs.name) target.name = now.attrs.name;
  target.value = value;
  const root = app.el('#project-wizard');
  for (const type of ['change', 'input']) {
    for (const node of [target, root]) {
      const ev = { type, target, currentTarget: node, preventDefault() {}, stopPropagation() {} };
      if (node === target) await target[`on${type}`]?.(ev);
      for (const fn of node.listeners[type] || []) await fn(ev);
    }
  }
  await app.settle(10);
}

async function newRepository(app, visibility) {
  await answer(app, DOCS_QUESTION, 'Another repository');
  await answer(app, 'Which repository', 'A new one');
  await W.typeInto(app, '#wizard-docs-new-name', 'shop-docs-new');
  await answer(app, 'Visibility', visibility);
}

function savedDocs(app) {
  const calls = app.callsTo('updateProject');
  assert.equal(calls.length, 1, `one api.updateProject call at Finish (${calls.length})`);
  return JSON.parse(JSON.stringify(calls[0][1] || {})).docs ?? null;
}

// the patch's docs saved by the engine on a real record (cleanDocs), with the documents project beside it
function savedByEngine(t, docs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wizard-304-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const projectsDir = path.join(dir, 'projects');
  fs.mkdirSync(projectsDir);
  for (const p of [PROJECT, DOCS]) fs.writeFileSync(path.join(projectsDir, `${p.id}.json`), JSON.stringify(p, null, 2));
  loadProjects().updateProject(projectsDir, W.PID, { docs });
  return loadLocation().docsLocation(projectsDir, W.PID);
}

// #475 (owner, 2026-12-08): an import defaults to "Local only", so Craftorio never commits its documents into a
// repository that is not its own unless the person picks it; a project Craftorio creates keeps "This repository".
// Each answer carries one line (its visible text past the title) saying what it commits where; its accessible name
// (aria-label) stays the answer's title, so the order may change and the labels below hold.
test('#304 #475 an import asks where the documents live, local only chosen by default', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  assert.deepEqual([...answerLabels(app, DOCS_QUESTION)].sort(), ['Another repository', 'Local only', 'This repository']);
  assert.deepEqual(pressedLabels(app, DOCS_QUESTION), ['Local only']);
});

// an answer's visible line past its title
const lineOf = (app, label) => {
  const found = answersOf(app, DOCS_QUESTION).find((a) => a.label === label);
  assert.ok(found, `the answer "${label}"`);
  return textOf(found.el).replace(label, '').trim();
};

test('#475 "Local only" says its documents stay on this machine and are never committed', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  const line = lineOf(app, 'Local only');
  assert.equal(/never committed/i.test(line) && /this machine/i.test(line), true, `the line under "Local only" (${line})`);
});

test('#475 "This repository" says its documents are committed to docs/work in the repository', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  const line = lineOf(app, 'This repository');
  assert.equal(/commit/i.test(line) && line.includes('docs/work'), true, `the line under "This repository" (${line})`);
});

test('#475 "Another repository" says where its documents are committed', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  const line = lineOf(app, 'Another repository');
  assert.equal(/commit/i.test(line), true, `the line under "Another repository" (${line})`);
});

test('#475 a project Craftorio creates keeps "This repository" as the documents\' default', { timeout: 30000 }, async () => {
  const app = page();
  await app.boot();
  W.wizard(app).open();
  await app.settle(10);
  await W.press(app, 'wizard-source-new');
  await W.press(app, 'wizard-next');
  assert.ok(question(app, DOCS_QUESTION), `the create step asks "${DOCS_QUESTION}"`);
  assert.deepEqual(pressedLabels(app, DOCS_QUESTION), ['This repository']);
});

// #475 a project saved before this change has no `docs` setting: it keeps resolving to its own repository (no
// migration, nothing moves)
test('#475 an existing project with no documents setting keeps its documents in its own repository', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wizard-475-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const projectsDir = path.join(dir, 'projects');
  fs.mkdirSync(projectsDir);
  fs.writeFileSync(path.join(projectsDir, `${W.PID}.json`), JSON.stringify(PROJECT, null, 2));
  const loc = loadLocation().docsLocation(projectsDir, W.PID);
  assert.equal(loc.mode, 'project');
  assert.equal(JSON.parse(fs.readFileSync(path.join(projectsDir, `${W.PID}.json`), 'utf8')).docs === undefined, true, 'the record is not migrated');
});

test('#304 the wizard offers the workspace\'s other projects as the documents repository', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  await answer(app, DOCS_QUESTION, 'Another repository');
  assert.deepEqual(answerLabels(app, 'Which repository'), ['An existing one', 'A new one']);
  await answer(app, 'Which repository', 'An existing one');
  const values = H.findAll(control(app, 'wizard-docs-repo')?.outer || '', (e) => e.name === 'option').map((o) => o.attrs.value).filter(Boolean);
  assert.deepEqual(values, ['shop-docs']);
});

test('#475 Finish of an import with the choice untouched saves the local mode', { timeout: 30000 }, async (t) => {
  const app = await atStepOne();
  await finish(app);
  const docs = savedDocs(app);
  assert.deepEqual([docs, savedByEngine(t, docs).mode], [{ mode: 'local' }, 'local']);
});

test('#475 the review\'s project card of an import says local only by default', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  await toReview(app);
  const card = control(app, 'wizard-review-project');
  assert.ok(card, 'the review shows data-testid="wizard-review-project"');
  assert.equal(textOf(card).includes('Local only'), true, `the project card says "Local only" (${textOf(card)})`);
});

test('#304 #475 choosing this repository on an import keeps the documents in the project\'s own repository', { timeout: 30000 }, async (t) => {
  const app = await atStepOne();
  await answer(app, DOCS_QUESTION, 'This repository');
  await finish(app);
  const docs = savedDocs(app);
  assert.deepEqual([docs?.mode ?? 'project', savedByEngine(t, docs).mode], ['project', 'project']);
});

test('#304 choosing local only saves the local mode on the project', { timeout: 30000 }, async (t) => {
  const app = await atStepOne();
  await answer(app, DOCS_QUESTION, 'Local only');
  await finish(app);
  const docs = savedDocs(app);
  assert.deepEqual([docs?.mode, savedByEngine(t, docs).mode], ['local', 'local']);
});

test('#304 the review\'s project card says local only when it is picked', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  await answer(app, DOCS_QUESTION, 'Local only');
  await toReview(app);
  const card = control(app, 'wizard-review-project');
  assert.ok(card, 'the review shows data-testid="wizard-review-project"');
  assert.equal(textOf(card).includes('Local only'), true, `the project card says "Local only" (${textOf(card)})`);
});

test('#304 choosing another existing repository saves that project as the documents repository', { timeout: 30000 }, async (t) => {
  const app = await atStepOne();
  await answer(app, DOCS_QUESTION, 'Another repository');
  await answer(app, 'Which repository', 'An existing one');
  await select(app, 'wizard-docs-repo', 'shop-docs');
  await finish(app);
  const loc = savedByEngine(t, savedDocs(app));
  assert.deepEqual([loc.mode, loc.docsProjectId], ['repo', 'shop-docs']);
});

test('#304 a new private documents repository says it is locked down like craftorio-docs', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  await newRepository(app, 'Private');
  const note = control(app, 'wizard-docs-lockdown');
  assert.ok(note, 'the wizard shows data-testid="wizard-docs-lockdown"');
  assert.equal(textOf(note).includes('craftorio-docs'), true, `the note names craftorio-docs (${textOf(note)})`);
});

// #304 (review): Craftorio does not create the new repository yet; "A new one" says so before Finish
// (data-testid="wizard-docs-new-manual"), whatever its visibility, and an existing repository never shows it
test('#304 a new documents repository says, before Finish, that Craftorio does not create it yet', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  await newRepository(app, 'Public');
  const note = control(app, 'wizard-docs-new-manual');
  assert.ok(note, 'the wizard shows data-testid="wizard-docs-new-manual"');
  assert.equal(/does not create/i.test(textOf(note)), true, `the note says the repository is not created (${textOf(note)})`);
  assert.equal(textOf(note).includes('Project Settings'), true, `the note says where to pick it later (${textOf(note)})`);
});

test('#304 an existing documents repository shows no note about creating it by hand', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  await answer(app, DOCS_QUESTION, 'Another repository');
  await answer(app, 'Which repository', 'An existing one');
  assert.equal(control(app, 'wizard-docs-new-manual') == null, true);
});

test('#304 choosing a new private repository saves its name and private visibility', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  await newRepository(app, 'Private');
  await finish(app);
  const docs = savedDocs(app);
  assert.deepEqual([docs?.mode, docs?.name, docs?.visibility], ['new', 'shop-docs-new', 'private']);
});

test('#304 choosing a new public repository saves its public visibility', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  await newRepository(app, 'Public');
  await finish(app);
  const docs = savedDocs(app);
  assert.deepEqual([docs?.mode, docs?.visibility], ['new', 'public']);
});

// ---- an incomplete choice never falls back to this repository (review of #304) ------------------------------

// Next on step 1 with the documents' choice incomplete: the import does not start and the wizard stays on step 1
async function nextRefused(app) {
  const before = W.currentStep(app);
  await W.press(app, 'wizard-next');
  await app.settle(10);
  return [W.currentStep(app) === before, app.callsTo('startOnboarding').length];
}

test('#304 "An existing one" with no repository picked keeps the wizard on step 1', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  await answer(app, DOCS_QUESTION, 'Another repository');
  await answer(app, 'Which repository', 'An existing one');
  assert.deepEqual(await nextRefused(app), [true, 0]);
});

test('#304 "A new one" with no name keeps the wizard on step 1', { timeout: 30000 }, async () => {
  const app = await atStepOne();
  await answer(app, DOCS_QUESTION, 'Another repository');
  await answer(app, 'Which repository', 'A new one');
  await answer(app, 'Visibility', 'Private');
  assert.deepEqual(await nextRefused(app), [true, 0]);
});

// ---- a new documents repository on the engine's side (review of #304) ----------------------------------------
// The wizard's patch { mode: 'new', name, visibility } reaches projects.updateProject, which creates the repository
// (the private one locked down as craftorio-docs). A simulated engine (CRAFTORIO_SIMULATION_ONLY=1, set for every
// check) creates nothing: it refuses with an error that names the simulation (the wizard's Finish shows it in its
// toast) and the project's record is left as it was, never quietly moved to the product's docs/work.

function engineRecord(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wizard-304-new-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const projectsDir = path.join(dir, 'projects');
  fs.mkdirSync(projectsDir);
  for (const p of [PROJECT, DOCS]) fs.writeFileSync(path.join(projectsDir, `${p.id}.json`), JSON.stringify(p, null, 2));
  const file = path.join(projectsDir, `${W.PID}.json`);
  return { projectsDir, file, before: fs.readFileSync(file, 'utf8') };
}

for (const visibility of ['private', 'public']) {
  test(`#304 a new ${visibility} documents repository is refused by a simulated engine, with the simulation named`, (t) => {
    assert.equal(process.env.CRAFTORIO_SIMULATION_ONLY, '1', 'the checks run simulation-only');
    const { projectsDir } = engineRecord(t);
    assert.throws(() => loadProjects().updateProject(projectsDir, W.PID, { docs: { mode: 'new', name: 'shop-docs-new', visibility } }), /simulat/i);
  });
}

test('#304 a refused new documents repository leaves the project\'s record unchanged', (t) => {
  const { projectsDir, file, before } = engineRecord(t);
  try { loadProjects().updateProject(projectsDir, W.PID, { docs: { mode: 'new', name: 'shop-docs-new', visibility: 'private' } }); } catch { /* the refusal is the previous test's */ }
  assert.equal(fs.readFileSync(file, 'utf8') === before, true);
});
