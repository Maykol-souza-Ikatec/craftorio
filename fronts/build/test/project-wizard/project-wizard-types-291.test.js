// #291 (spec R14, mockup wizard-workflows-by-type.png): the new-project wizard's step 3 shows the 11 issue types
// pre-filled with their default workflow, the analysis's adjustments badged with their reason, each editable, and
// Finish saves the choices on the project. Acceptance tests, written before the code, on the real page
// (packages/ui-kit/test/renderer-app-harness.js), driven as project-wizard-finish-workflows-729.test.js drives it
// (import, clone, Analyze the repository, the profile job's answer, review, Finish).
//
// The contract assumed here:
// - step 3 (analyzed) holds wizard-type-grid with one wizard-type-card-<type> per type (feat … revert), each with
//   its select wizard-type-workflow-<type> (value: the workflow name, pre-filled with the type's default), its badge
//   wizard-type-badge-<type> data-badge = default | analysis | soon | adjusted (soon: the default is not installed),
//   and wizard-type-reason-<type> (the analysis's reason on an adjusted type); wizard-type-restore puts the
//   defaults (and the analysis's adjustments) back.
// - the analysis's adjustments travel on the profile the profile job answers (jobs.profile.profile and the
//   onboarding's `profile`): profile.typeAdjustments = [{ type, name, inputs, reason }] (the engine's
//   project-onboarding.js typeAdjustments(facts)); a reason is a key, { key, params } or plain text (textOf).
// - a change of a type's select is a render (its badge reads adjusted at once).
// - Finish's one api.updateProject(projectId, patch) carries patch.workflowKinds.<kind> = { name, inputs } (kind:
//   DefaultWorkflow.kindOfType, feat → feature) for the type the owner changed, #278's resolution order that the
//   engine's kindEntry / kindWorkflow reads; never workflowTypes.
// - installed workflows: api.listWorkflows (state.workflows): feature, fix, refactor, write-doc, release.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('@craftorio/ui-kit/test/page-pieces');
const DefaultWorkflow = require('@craftorio/shared/default-workflow');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');
const { clickRendered, existing } = require('@craftorio/front-analyser/test/project-page-helpers');

const TYPES = ['feat', 'fix', 'perf', 'refactor', 'style', 'test', 'docs', 'build', 'ci', 'chore', 'revert'];
const PID = 'p-new';
const REPO = 'https://github.com/o/new.git';
const NAME = 'New one';
const PROJECT = { id: PID, name: NAME, repo: REPO, folder: 'C:/ws/repos/new', exists: true };
const REASON = 'Every fix in the history landed through a pull request';
const PROFILE = { mode: 'remote', ci: 'release', tests: 'unit+e2e', typeAdjustments: [{ type: 'fix', name: 'fix', inputs: { mode: 'remote' }, reason: REASON }] };
const MODE = { type: 'string', enum: ['local', 'remote', 'fork'], default: 'local', project: true };
const wf = (name, inputs = { task: {} }) => ({ file: `${name}.yaml`, name, category: 'build', origin: 'bundled', inputs });
const INSTALLED = [wf('feature', { task: {}, mode: MODE }), wf('fix', { task: {}, mode: MODE }), wf('refactor'), wf('write-doc'), wf('release', {})];

const jobs = (over = {}) => ({
  clone: { status: 'running' }, facts: { status: 'waiting' }, profile: { status: 'waiting' },
  projectMap: { status: 'waiting' }, ranking: { status: 'waiting' }, ...over,
});
const CLI_OK = { provider: 'github', status: 'ok' };
const CLONING = { projectId: PID, status: 'cloning', jobs: jobs(), cli: CLI_OK };
const READY = { projectId: PID, status: 'ready', jobs: jobs({ clone: { status: 'done' } }), cli: CLI_OK };
const PROFILED = {
  projectId: PID, status: 'analyzing', profile: PROFILE, cli: CLI_OK,
  jobs: jobs({ clone: { status: 'done' }, facts: { status: 'done' }, profile: { status: 'done', profile: PROFILE }, projectMap: { status: 'running' } }),
};
const ANALYZED = {
  projectId: PID, status: 'analyzed', profile: PROFILE, cli: CLI_OK,
  jobs: jobs({ clone: { status: 'done' }, facts: { status: 'done' }, profile: { status: 'done', profile: PROFILE }, projectMap: { status: 'done' }, ranking: { status: 'done' } }),
};
const clone = (x) => JSON.parse(JSON.stringify(x));

function page(over = {}) {
  return loadApp({
    api: {
      listProjects: async () => [clone(over.project || PROJECT)],
      ...(over.manifest ? { projectManifest: async () => clone(over.manifest) } : {}),
      listWorkflows: async (opts) => (opts?.repositoryOnly ? [] : clone(INSTALLED)),
      startOnboarding: async () => clone(CLONING),
      onboardingStatus: async () => clone(ANALYZED),
      analyzeOnboarding: async (id) => ({ ...clone(PROFILED), projectId: id }),
      retryOnboarding: async (id) => ({ ...clone(CLONING), projectId: id }),
      architectureEstimate: async () => ({ estimate: null }),
      updateProject: async (id, patch) => ({ ...clone(PROJECT), ...JSON.parse(JSON.stringify(patch)) }),
      addRefactorToRoadmap: async () => ({}),
      createDiscoveryCard: async () => ({}),
    },
  });
}

function markupOf(app, id) {
  const parts = [];
  const seen = new Set([id]);
  const follow = (el, depth) => {
    const html = String(el?.innerHTML || '');
    parts.push(html || String(el?.textContent || ''));
    if (depth > 3) return;
    for (const m of html.matchAll(/\bid="([\w-]+)"/g)) {
      if (seen.has(m[1])) continue;
      seen.add(m[1]);
      const inner = existing(app, m[1]);
      if (inner && (inner.innerHTML || inner.textContent)) follow(inner, depth + 1);
    }
  };
  follow(existing(app, id), 0);
  return parts.join('\n');
}
const wizardMarkup = (app) => markupOf(app, 'project-wizard');
const byTestId = (app, id) => H.findEl(wizardMarkup(app), (e) => e.attrs['data-testid'] === id);
const badge = (app, type) => byTestId(app, `wizard-type-badge-${type}`)?.attrs['data-badge'] ?? null;
// the select's value: its selected option (else a value attribute on the select)
function workflowOf(app, type) {
  const sel = byTestId(app, `wizard-type-workflow-${type}`);
  if (!sel) return null;
  const picked = H.findAll(sel.inner || '', (e) => e.name === 'option').find((o) => 'selected' in o.attrs);
  return picked ? String(picked.attrs.value) : sel.attrs.value ?? null;
}

function currentStep(app) {
  const el = H.findEl(wizardMarkup(app), (e) => e.attrs['data-step'] && e.attrs['aria-current'] === 'step');
  return el ? el.attrs['data-step'] : null;
}

async function press(app, testid) {
  const el = byTestId(app, testid);
  assert.ok(el, `the wizard shows data-testid="${testid}"`);
  await clickRendered(app, el, ['#project-wizard']);
  await app.settle(10);
}

// Fires `types` on a fake element (its own handlers, then the wizard root's delegated ones)
async function fire(app, el, types) {
  const root = app.el('#project-wizard');
  for (const type of types) {
    for (const node of [el, root]) {
      const ev = { type, target: el, currentTarget: node, preventDefault() {}, stopPropagation() {} };
      if (node === el) await el[`on${type}`]?.(ev);
      for (const fn of node.listeners[type] || []) await fn(ev);
    }
  }
  await app.settle(10);
}

async function typeInto(app, sel, value) {
  const el = app.el(sel);
  el.value = value;
  el.tagName = 'INPUT';
  el.dataset.testid = sel.slice(1);
  await fire(app, el, ['input', 'change', 'blur']);
}

const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
// Picks `name` in the select of `type`: a fake element carrying the select's attributes, its value set
let picks = 0;
async function pickType(app, type, name) {
  const sel = byTestId(app, `wizard-type-workflow-${type}`);
  assert.ok(sel, `step 3 has the ${type} select`);
  const options = H.findAll(sel.inner || '', (e) => e.name === 'option').map((o) => String(o.attrs.value));
  assert.equal(options.includes(name), true, `${name} is one of the ${type} select's options (${options.join(', ')})`);
  const el = app.el(sel.attrs.id ? `#${sel.attrs.id}` : `[data-test-291-pick-${(picks += 1)}]`);
  for (const [k, v] of Object.entries(sel.attrs)) {
    if (k.startsWith('data-')) el.dataset[camel(k.slice(5))] = v;
    else if (k !== 'id') el.attrs[k] = v;
  }
  el.tagName = 'SELECT';
  el.value = name;
  await fire(app, el, ['change', 'input']);
}

async function emit(app, state) {
  for (const fn of app.apiHandlers.onOnboardingChanged || []) fn(clone(state));
  await app.settle(10);
}

// The wizard at step 3 with the profile (and its adjustments) known
async function atWorkflows(over) {
  const app = page(over);
  await app.boot();
  assert.equal(typeof app.sandbox.ProjectWizard?.open, 'function', 'window.ProjectWizard.open()');
  app.sandbox.ProjectWizard.open();
  await app.settle(10);
  await press(app, 'wizard-source-import');
  await press(app, 'wizard-next');
  await typeInto(app, '#wizard-repo', REPO);
  await typeInto(app, '#wizard-name', NAME);
  await press(app, 'wizard-next');
  await emit(app, CLONING);
  await emit(app, READY);
  assert.equal(currentStep(app), 'analysis', 'the wizard went on to step 3 once the clone was ready');
  await press(app, 'wizard-workflows-choice-analyze');
  await emit(app, PROFILED);
  return app;
}

async function finish(app) {
  await emit(app, ANALYZED);
  await press(app, 'wizard-next');
  assert.equal(currentStep(app), 'review', 'the review');
  await app.settle(10);
  await Promise.race([press(app, 'wizard-finish'), app.settle(60)]);
  await app.settle(30);
}

function savedPatch(app) {
  const calls = app.callsTo('updateProject');
  assert.equal(calls.length, 1, `one api.updateProject call at Finish (${calls.length})`);
  assert.equal(String(calls[0][0]), PID, 'on the new project');
  return JSON.parse(JSON.stringify(calls[0][1]));
}

test('#291 step 3 shows a grid of the 11 issue types, each pre-filled with its default workflow', { timeout: 30000 }, async () => {
  const app = await atWorkflows();
  assert.ok(byTestId(app, 'wizard-type-grid'), 'the wizard-type-grid');
  const cards = H.findAll(wizardMarkup(app), (e) => /^wizard-type-card-/.test(e.attrs['data-testid'] || '')).map((e) => e.attrs['data-testid'].slice('wizard-type-card-'.length));
  assert.deepEqual(cards, TYPES);
  assert.deepEqual(TYPES.map((type) => workflowOf(app, type)), ['feature', 'fix', 'perf', 'refactor', 'style', 'test', 'write-doc', 'deps', 'ci', 'chore', 'revert']);
});

test('#291 the badges: an installed default, a default not installed yet ("soon"), and the analysis\'s adjustment with its reason', { timeout: 30000 }, async () => {
  const app = await atWorkflows();
  assert.deepEqual(TYPES.map((type) => badge(app, type)), ['default', 'analysis', 'soon', 'default', 'soon', 'soon', 'default', 'soon', 'soon', 'soon', 'soon']);
  const reason = H.visibleText(byTestId(app, 'wizard-type-reason-fix')?.inner || '');
  assert.equal(reason.includes(REASON), true, `the fix card says why: ${reason}`);
});

test('#291 changing a type\'s workflow badges it "adjusted"', { timeout: 30000 }, async () => {
  const app = await atWorkflows();
  await pickType(app, 'perf', 'refactor');
  assert.deepEqual([workflowOf(app, 'perf'), badge(app, 'perf'), badge(app, 'feat')], ['refactor', 'adjusted', 'default']);
});

test('#291 Restore defaults puts a changed type back on its default', { timeout: 30000 }, async () => {
  const app = await atWorkflows();
  await pickType(app, 'perf', 'refactor');
  await pickType(app, 'docs', 'feature');
  await press(app, 'wizard-type-restore');
  assert.deepEqual([workflowOf(app, 'perf'), badge(app, 'perf'), workflowOf(app, 'docs'), badge(app, 'docs')], ['perf', 'soon', 'write-doc', 'default']);
});

test('#291 Finish with the feat and fix cards changed also saves the Feature and Fix entries the engine reads', { timeout: 30000 }, async () => {
  const app = await atWorkflows();
  await pickType(app, 'feat', 'refactor');
  await pickType(app, 'fix', 'feature');
  await finish(app);
  const project = { ...clone(PROJECT), ...savedPatch(app) };
  // the engine's projects.workflowForKind reads them through kindEntry (no manifest in this repository)
  assert.deepEqual([DefaultWorkflow.kindEntry(project, null, 'feature').name, DefaultWorkflow.kindEntry(project, null, 'fix').name], ['refactor', 'feature']);
});

test('#291 Finish saves the changed types\' workflows on the project (workflowKinds), which the engine then runs, with step 3\'s other picks', { timeout: 30000 }, async () => {
  const app = await atWorkflows();
  await pickType(app, 'perf', 'refactor');
  await pickType(app, 'docs', 'feature');
  await finish(app);
  const patch = savedPatch(app);
  assert.deepEqual([patch.workflowKinds?.perf?.name ?? null, patch.workflowKinds?.docs?.name ?? null, patch.workflowTypes ?? null], ['refactor', 'feature', null], `workflowKinds: ${JSON.stringify(patch.workflowKinds)}`);
  // the round trip: what Finish saved is what the engine's resolution runs (no manifest in this repository)
  const project = { ...clone(PROJECT), ...patch };
  const files = INSTALLED.map((w) => w.file);
  assert.deepEqual(['perf', 'docs'].map((t) => DefaultWorkflow.kindWorkflow(project, null, DefaultWorkflow.kindOfType(t), files).name), ['refactor', 'feature']);
  assert.deepEqual((patch.workflows || []).map((w) => w?.name), ['feature', 'fix', 'release'], 'step 3\'s workflows still saved (#729)');
});

test('#291 picking a type\'s own default back keeps it "default", and Finish saves no choice for it', { timeout: 30000 }, async () => {
  const app = await atWorkflows();
  await pickType(app, 'docs', 'feature');
  await pickType(app, 'docs', 'write-doc');
  assert.deepEqual([workflowOf(app, 'docs'), badge(app, 'docs')], ['write-doc', 'default']);
  await finish(app);
  const patch = savedPatch(app);
  assert.deepEqual([patch.workflowKinds?.docs ?? null, patch.workflowTypes ?? null], [null, null], `no docs choice saved: ${JSON.stringify(patch.workflowKinds)}`);
});

test('#291 with the manifest choosing docs, picking docs\'s default back is the owner\'s choice: Finish saves it and the engine runs it', { timeout: 30000 }, async () => {
  // a clone of a repository whose .craftorio/project.yaml declares kinds.docs: feature (copied to workflowKinds)
  const manifest = { kinds: { docs: { name: 'feature', inputs: {} } } };
  const project = { ...PROJECT, workflowKinds: { docs: { name: 'feature', inputs: {} } } };
  const app = await atWorkflows({ manifest, project });
  assert.equal(workflowOf(app, 'docs'), 'feature', 'the docs card shows the manifest\'s choice');
  await pickType(app, 'docs', 'write-doc');
  assert.equal(workflowOf(app, 'docs'), 'write-doc');
  await finish(app);
  const patch = savedPatch(app);
  assert.equal(patch.workflowKinds?.docs?.name ?? null, 'write-doc', `the docs choice saved: ${JSON.stringify(patch.workflowKinds)}`);
  const saved = { ...clone(project), ...patch };
  assert.equal(DefaultWorkflow.kindWorkflow(saved, manifest, DefaultWorkflow.kindOfType('docs'), INSTALLED.map((w) => w.file)).name, 'write-doc');
});

test('#291 Finish with no card changed saves no type choice and no Feature / Fix entry (the defaults and step 3\'s picks)', { timeout: 30000 }, async () => {
  const app = await atWorkflows();
  await finish(app);
  const patch = savedPatch(app);
  assert.equal(patch.workflowTypes ?? null, null, `no workflowTypes: ${JSON.stringify(patch.workflowTypes)}`);
  assert.equal(patch.workflowKinds ?? null, null, `no workflowKinds: ${JSON.stringify(patch.workflowKinds)}`);
  assert.deepEqual((patch.workflows || []).map((w) => w?.name), ['feature', 'fix', 'release'], 'step 3\'s workflows still saved (#729)');
});
