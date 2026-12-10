// #356 New mockup › Create refused by the concurrent run limit (packages/engine/service/areas/runs.js
// slotProblem, an English message ending in "Settings › Execution") says, in the interface language, which
// run is in the way (runs:active: a write-doc run writing the spec of "Resumo do mês") and links to
// Settings › Execution (fronts/plan/views/mockups/mockups.js showNewError; test ids mockups-run-limit,
// mockups-run-limit-settings). Another error is still shown as it is.
// The real page in the renderer harness (packages/ui-kit/test/renderer-app-harness.js) with a fake window.api.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const SPEC_RUN = {
  runId: '20261206-171923-c5b0cc1e', workflow: 'write-doc', file: 'write-doc.yaml', mock: false, projectId: 'p1',
  inputs: { item: '2026-12-06-resumo-do-mes', document: 'spec', title: 'Resumo do mês' }, title: 'Resumo do mês',
};
const REFUSAL_OFF = 'A workflow is already running (write-doc "Resumo do mês"): wait for it to finish, or allow several workflows at once in Settings › Execution.';
const REFUSAL_MAX = '2 of 2 runs in progress (write-doc "Resumo do mês", feature "Login"): wait for one to finish, or raise the limit in Settings › Execution.';

async function mockups({ lang = 'en', refusal = REFUSAL_OFF, active = [SPEC_RUN] } = {}) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'craftorio-demo', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1' }),
      listMockups: async () => [],
      readMockupKit: async () => null,
      listActiveRuns: async () => JSON.parse(JSON.stringify(active)),
      createMockupScreen: async () => { throw new Error(`Error invoking remote method 'mockups:create-screen': Error: ${refusal}`); },
    },
  });
  app.sandbox.setInterval = () => 1;
  app.sandbox.clearInterval = () => {};
  await app.boot();
  if (lang !== 'en') app.sandbox.I18n.setLanguage(lang);
  app.run("showView('mockups')");
  await app.settle(10);
  await app.click('#btn-mockups-new');
  await app.settle(10);
  app.el('#mockups-new-title').value = 'Resumo do mês';
  await app.el('#mockups-new-form').onsubmit?.({ preventDefault() {}, stopPropagation() {} });
  await app.settle(10);
  return app;
}
const errorHtml = (app) => String(app.el('#mockups-new-error').innerHTML || '');
const errorText = (app) => text(errorHtml(app)) || String(app.el('#mockups-new-error').textContent || '');

test('#356 pt-BR: the refusal names the spec being written and links to Configurações › Execução', async () => {
  const app = await mockups({ lang: 'pt-BR' });
  const said = errorText(app);
  assert.match(said, /A spec de Resumo do mês está sendo escrita/);
  assert.match(said, /permita vários workflows ao mesmo tempo em Configurações › Execução/);
  assert.doesNotMatch(said, /already running|Settings/);
  assert.match(errorHtml(app), /data-testid="mockups-run-limit-settings"/);
});

test('#356 en: the refusal names the spec being written and links to Settings › Execution', async () => {
  const app = await mockups({ lang: 'en' });
  const said = errorText(app);
  assert.match(said, /The spec of Resumo do mês is being written/);
  assert.match(said, /allow several workflows at once in Settings › Execution/);
  assert.match(errorHtml(app), /data-testid="mockups-run-limit-settings"/);
});

test('#356 the limit reached: each real run in the way, and raising the limit', async () => {
  const login = { runId: 'r-login', workflow: 'feature', mock: false, inputs: { task: 'x' }, title: 'Login' };
  const sim = { runId: 'r-sim', workflow: 'write-doc', mock: true, inputs: { document: 'plan', title: 'Simulated' } };
  const app = await mockups({ lang: 'pt-BR', refusal: REFUSAL_MAX, active: [SPEC_RUN, login, sim] });
  const said = errorText(app);
  assert.match(said, /A spec de Resumo do mês está sendo escrita · O workflow feature está em execução \(Login\)/);
  assert.match(said, /aumente o limite em Configurações › Execução/);
  assert.doesNotMatch(said, /Simulated/);
});

test('#356 the settings link opens Settings › Execution', async () => {
  const app = await mockups({ lang: 'en' });
  app.run("window.__tabs = []; window.showSettingsTab = (id) => window.__tabs.push(id);");
  await app.click('#mockups-run-limit-settings');
  await app.settle(10);
  assert.equal(app.run('state.view'), 'settings');
  assert.deepEqual(JSON.parse(app.run('JSON.stringify(window.__tabs)')), ['execution']);
});

test('#356 another error is shown as it is, without the settings link', async () => {
  const app = await mockups({ refusal: 'Unknown project: p1' });
  assert.equal(String(app.el('#mockups-new-error').textContent || ''), 'Unknown project: p1');
  assert.doesNotMatch(errorHtml(app), /mockups-run-limit/);
});
