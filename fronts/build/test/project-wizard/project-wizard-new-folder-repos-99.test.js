// #99: the wizard's create step (fronts/build/views/projects/project-wizard.js) says the new project goes to
// <workspace>/repos/<slug>, where the engine now makes its repository (like an import), never …/projects/<slug>.
// Acceptance tests, written before the code, on the real page (packages/ui-kit/test/renderer-app-harness.js), driven
// as project-wizard-project-name-108.test.js: the folder line data-testid="wizard-new-folder", updated in place
// (its #id's textContent) or drawn again: both are read.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('@craftorio/ui-kit/test/page-pieces');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');
const { clickRendered, existing } = require('@craftorio/front-analyser/test/project-page-helpers');

const GH_IN = { provider: 'github', cli: 'gh', installed: true, signedIn: true, account: 'eduardo' };
const EXISTING = { id: 'lista-tarefas', name: 'Lista Tarefas', folder: '/ws/repos/lista-tarefas', repo: null, status: 'ready', exists: true };
const clone = (x) => JSON.parse(JSON.stringify(x));

// the markup of an element by id, with what was written into the ids inside it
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
const byTestId = (html, id) => H.findEl(html, (e) => e.attrs['data-testid'] === id);

// a line the wizard may update in place (its #id's live element), else its markup's text
function liveText(app, testid) {
  const el = byTestId(wizardMarkup(app), testid);
  const live = el?.attrs.id ? existing(app, el.attrs.id) : null;
  return String(live?.textContent || '').trim() || (el ? H.visibleText(el.inner) : '');
}

async function press(app, testid) {
  const el = byTestId(wizardMarkup(app), testid);
  assert.ok(el, `the wizard shows data-testid="${testid}"`);
  await clickRendered(app, el, ['#project-wizard']);
  await app.settle(10);
}

const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

async function typeName(app, value) {
  const el = byTestId(wizardMarkup(app), 'wizard-new-name');
  assert.ok(el, 'the name field data-testid="wizard-new-name"');
  const target = app.el(`#${el.attrs.id}`);
  for (const [k, v] of Object.entries(el.attrs)) if (k.startsWith('data-')) target.dataset[camel(k.slice(5))] = v;
  target.tagName = 'INPUT';
  target.type = 'text';
  target.value = value;
  const root = app.el('#project-wizard');
  for (const type of ['input', 'change', 'blur']) {
    for (const node of [target, root]) {
      const ev = { type, target, currentTarget: node, preventDefault() {}, stopPropagation() {} };
      if (node === target) await target[`on${type}`]?.(ev);
      for (const fn of node.listeners[type] || []) await fn(ev);
    }
  }
  await app.settle(10);
}

async function atCreate({ projects = [] } = {}) {
  const app = loadApp({
    api: {
      listProjects: async () => clone(projects),
      onboardingAccounts: async () => clone([GH_IN]),
      onboardingRepos: async () => [],
      createOnboarding: async () => ({ projectId: 'x', status: 'ready', jobs: {}, cli: null }),
      onboardingStatus: async () => null,
      architectureEstimate: async () => ({ estimate: null }),
    },
  });
  await app.boot();
  app.sandbox.ProjectWizard.open();
  await app.settle(20);
  await press(app, 'wizard-source-new');
  await press(app, 'wizard-next');
  assert.ok(byTestId(wizardMarkup(app), 'wizard-new-name'), 'the create step with its name field');
  return app;
}

test('#99 create step: "The project goes to" reads <workspace>/repos/<slug>', { timeout: 20000 }, async () => {
  const app = await atCreate();
  await typeName(app, 'My App');
  const shown = liveText(app, 'wizard-new-folder');
  assert.match(shown, /<workspace>[\\/]repos[\\/]my-app$/, `the folder line: ${shown}`);
});

test('#99 create step: the folder line no longer names projects/', { timeout: 20000 }, async () => {
  const app = await atCreate();
  await typeName(app, 'My App');
  const shown = liveText(app, 'wizard-new-folder');
  assert.equal(/projects[\\/]/.test(shown), false, `the folder line: ${shown}`);
});

test('#99 create step: a repeated name reads its free folder in repos/, …/repos/lista-tarefas-2', { timeout: 20000 }, async () => {
  const app = await atCreate({ projects: [EXISTING] });
  await typeName(app, 'Lista Tarefas');
  const shown = liveText(app, 'wizard-new-folder');
  assert.match(shown, /repos[\\/]lista-tarefas-2$/, `the folder line: ${shown}`);
});
