// #363 the New item composer's suggested title sums the idea up: a few words naming the outcome (at most six),
// cut at a word boundary, never ending in a preposition, an article or a conjunction, without the idea's
// "Quero…" / "I want to…" opening; the person can still edit it. The real page in the renderer harness
// (packages/ui-kit/test/renderer-app-harness.js) with a fake window.api, as renderer-docs-redesign-319.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');

// the words a summary never ends with (pt-BR and English)
const DANGLING = new Set(['a', 'à', 'ao', 'as', 'com', 'da', 'das', 'de', 'do', 'dos', 'e', 'em', 'meu', 'minha', 'na', 'nas', 'no', 'nos', 'o', 'os', 'ou', 'para', 'pela', 'pelo', 'por', 'sua', 'seu', 'um', 'uma',
  'an', 'and', 'at', 'by', 'for', 'from', 'in', 'my', 'of', 'on', 'or', 'the', 'to', 'with', 'your']);

const IDEAS = [
  'Quero ver para onde foi o meu dinheiro no mês: quanto gastei em cada categoria, comparado com o mês anterior, com um gráfico.',
  'Quero unificar o craftorio com o blog da empresa, para que as novidades saiam nos dois lugares ao mesmo tempo.',
  'I want to see where my money went each month: how much I spent in each category, with a chart.',
];

async function documents() {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', developerMode: true }),
      listDocItems: async () => [],
      listDocIntents: async () => [],
      docsLocation: async () => null,
      listDocChanges: async () => ({ changes: [], unreviewed: [], base: 'abc123' }),
    },
  });
  await app.boot();
  app.sandbox.I18n.setLanguage('pt-BR');
  app.run("showView('docs')");
  await app.settle(20);
  return app;
}

async function type(app, id, value) {
  const target = app.el(`#${id}`);
  target.value = value;
  target.dataset.testid = id;
  const ev = { type: 'input', target, currentTarget: target, preventDefault() {}, stopPropagation() { this.stopped = true; } };
  for (const node of [target, app.el('#docs-new-item'), app.el('#docs-list-area'), app.el('#view-docs')]) {
    if (ev.stopped) break;
    ev.currentTarget = node;
    await node.oninput?.(ev);
    for (const fn of node.listeners.input || []) await fn(ev);
  }
  await app.settle(10);
}

for (const idea of IDEAS) {
  test(`#363 a long idea gets a short summary as its title: "${idea.slice(0, 40)}…"`, async () => {
    const app = await documents();
    await type(app, 'docs-new-idea', idea);
    const title = String(app.el('#docs-new-title').value || '').trim();
    const words = title.split(/\s+/).filter(Boolean);
    assert.ok(words.length >= 2 && words.length <= 6, `"${title}": ${words.length} words`);
    assert.equal(DANGLING.has(words.at(-1).toLowerCase().replace(/[^\p{L}]/gu, '')), false, `"${title}" ends mid-phrase`);
    assert.doesNotMatch(title, /^(quero|eu quero|i want)\b/i, `"${title}" keeps the idea's opening instead of naming the outcome`);
    assert.equal(title[0], title[0].toUpperCase(), `"${title}" is not capitalised`);
  });
}

test('#363 the suggested title stays editable: what the person types is kept', async () => {
  const app = await documents();
  await type(app, 'docs-new-idea', IDEAS[0]);
  await type(app, 'docs-new-title', 'Resumo do mês por categoria');
  await type(app, 'docs-new-idea', `${IDEAS[0]} E metas.`);
  assert.equal(app.el('#docs-new-title').value, 'Resumo do mês por categoria');
});
