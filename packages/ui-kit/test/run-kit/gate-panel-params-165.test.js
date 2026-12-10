// #165 on the gate surfaces (packages/ui-kit/gate-panel.js): a choice whose catalog text names the run's values
// (label_params, help_params, rendered by the engine) reads them in the interface language: the buttons
// (gateAnswers, gateChoices), an answer's label (gateAnswerText) and the supervisor's answer on the step card
// (supervisorAnswerHtml). Evaluated in a vm sandbox with app.js's esc and the real gate-panel.js, as
// gate-panel-supervisor-124.test.js does; results come back as JSON strings, only primitives are compared.
const test = require('node:test');
const assert = require('node:assert/strict');
const { withRegistries } = require('../page-registries');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');

const renderer = path.join(__dirname, '..', '..');
const appSrc = ['dom.js', 'page-state.js', 'view-registry.js', 'app.js'].map((f) => fs.readFileSync(path.join(renderer, f), 'utf8')).join('\n');
const gateSrc = fs.readFileSync(path.join(renderer, 'gate-panel.js'), 'utf8');

function sandboxOf(t, lang) {
  const esc = /const esc = \(s\) => [^\n]+/.exec(appSrc)?.[0];
  assert.ok(esc, 'esc not found in app.js: the source moved');
  const sandbox = {
    state: { runs: new Map() },
    document: { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null },
    api: {},
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  withI18n(sandbox);
  const before = sandbox.I18n.getLanguage();
  sandbox.I18n.setLanguage(lang);
  t.after(() => sandbox.I18n.setLanguage(before));
  withRegistries(sandbox); // scripts register into PageBoot and Actions at load (#245)
  vm.createContext(sandbox);
  vm.runInContext(esc, sandbox);
  vm.runInContext(gateSrc, sandbox);
  return sandbox;
}

// calls `fn(...args)` inside the sandbox and brings back plain data
const call = (s, fn, ...args) => {
  const out = vm.runInContext(`JSON.stringify(${fn}(...${JSON.stringify(args)}))`, s);
  return out === undefined ? undefined : JSON.parse(out);
};

// the gate as the engine records it (issue's review with 3 issues, release's ship on main)
const GATE = {
  stepId: 'review',
  choices: [
    { id: 'create', label: 'Create the 3 issues', label_key: 'engine.issue_review_create_many', label_params: { count: '3' } },
    { id: 'create_assign', label: 'Create and plan feature (Roadmap)', label_key: 'engine.issue_review_create_assign', label_params: { workflow: 'feature' } },
    { id: 'ship', label: 'Ship', label_key: 'engine.release_ship_ship', help: 'Pushes the local main to origin and tags it; the release\'s issues become Released.', help_key: 'engine.release_ship_ship_help', help_params: { base: 'main' } },
  ],
};

test('#165 gateAnswers: in pt-BR the choices read their catalog text with the run\'s values', (t) => {
  const s = sandboxOf(t, 'pt-BR');
  const [create, assign, ship] = call(s, 'gateAnswers', GATE);
  assert.equal(create.label, 'Criar as 3 issues');
  assert.equal(assign.label, 'Criar e planejar feature (Roadmap)');
  assert.equal(ship.label, 'Publicar');
  assert.equal(ship.help, 'Envia o main local para a origin e cria a tag; as issues da release passam a Released.');
  for (const c of [create, assign, ship]) assert.equal(/\{[a-z_]+\}/.test(`${c.label} ${c.help}`), false, `no unfilled placeholder: ${c.label} / ${c.help}`);
});

test('#165 gateAnswers: in English the choices show the values too, not the key\'s placeholders', (t) => {
  const s = sandboxOf(t, 'en');
  const [create, assign, ship] = call(s, 'gateAnswers', GATE);
  assert.equal(create.label, 'Create the 3 issues');
  assert.equal(assign.label, 'Create and plan feature (Roadmap)');
  assert.equal(ship.help, 'Pushes the local main to origin and tags it; the release\'s issues become Released.');
});

test('#165 gateChoices: the gate\'s buttons read the label with its label_params in pt-BR', (t) => {
  const s = sandboxOf(t, 'pt-BR');
  const labels = call(s, 'gateChoices', GATE).map((c) => c.label);
  assert.deepEqual(labels, ['Criar as 3 issues', 'Criar e planejar feature (Roadmap)', 'Publicar']);
});

test('#165 a choice without label_params keeps today\'s translation', (t) => {
  const s = sandboxOf(t, 'pt-BR');
  const [revise] = call(s, 'gateAnswers', { choices: [{ id: 'revise', label: 'Revise: send my note to the writer', label_key: 'engine.issue_review_revise' }] });
  assert.equal(revise.label, 'Revisar: enviar a minha nota ao redator');
});

test('#165 gateAnswerText: an answer recorded with label_params reads with the values in pt-BR', (t) => {
  const s = sandboxOf(t, 'pt-BR');
  const label = call(s, 'gateAnswerText', 'review', 'create', { label: 'Create the 3 issues', label_key: 'engine.issue_review_create_many', label_params: { count: '3' } });
  assert.equal(label, 'Criar as 3 issues');
});

test('#165 supervisorAnswerHtml: the supervisor\'s answer with label_params names the values in pt-BR', (t) => {
  const s = sandboxOf(t, 'pt-BR');
  const html = call(s, 'supervisorAnswerHtml', { id: 'review', supervisor: { choice: 'create', by: 'supervisor', reason: 'r', label: 'Create the 3 issues', label_key: 'engine.issue_review_create_many', label_params: { count: '3' } } });
  assert.equal(html.includes('Criar as 3 issues'), true, html);
  assert.equal(html.includes('{count}'), false, html);
});
