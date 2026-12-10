// #364 Documents: starting a document opens it; a "Criar outro" checkbox keeps the composer open (owner's decision,
// 2026-12-06). Acceptance tests written before the code: the real page in the renderer harness
// (packages/ui-kit/test/renderer-app-harness.js) with a fake window.api, in pt-BR, as renderer-docs-redesign-319.test.js.
//
// The contract (read through the rendered page only):
// - the composer's moment 1 holds a checkbox `#docs-new-another` (data-testid="docs-new-another", an
//   `<input type="checkbox">`) labelled "Criar outro" (en "Create another") next to the start button; a click on it
//   (delegated from #docs-new-item like the composer's other controls) reads its `checked`;
// - unchecked (the default): after Escrever o intent / a spec / o plano the new item's editor opens at once
//   (#docs-list-area hidden, #docs-editor-area shown, #docs-editor's data-stage the document started, readDoc of
//   <item>/<doc> with the run), the writer's moments shown there while the draft forms (#328);
// - checked: the person stays on the list (no editor), the composer stays in moment 1 (data-moment="idea") with the
//   idea and the title cleared, the start choice kept and the checkbox still checked, so several items in a row keep it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');
const { localDay, itemName } = require('../../../../packages/shared/doc-model');

const RUN = 'r9';
const IDEAS = [
  'Quero ver para onde foi o meu dinheiro no mês, por categoria, com um gráfico.',
  'Quero importar o extrato do banco a partir de um arquivo OFX.',
];

// the Documents screen of p1 in pt-BR; startRun adds the new item (with its run) to docs:list
async function documents() {
  const ctx = { started: [] };
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', developerMode: true }),
      listDocItems: async () => ctx.started.map((it) => ({ ...it })),
      listDocIntents: async () => [],
      docsLocation: async () => null,
      readDoc: async () => { throw new Error('not written yet'); },
      listDocChanges: async () => ({ changes: [], unreviewed: [], base: 'abc123' }),
      listActiveRuns: async () => ctx.started.map((it) => ({ runId: it.runId, gates: [] })),
      startRun: async (req) => {
        const runId = `${RUN}-${ctx.started.length}`;
        ctx.started.push({ item: req.inputs.item, title: req.inputs.title, docs: [], runId, runDoc: req.inputs.document, runStatus: 'running', runStep: 'scope' });
        return { runId };
      },
      stopRun: async () => ({}),
    },
  });
  await app.boot();
  app.sandbox.I18n.setLanguage('pt-BR');
  app.run("showView('docs')");
  await app.settle(20);
  app.ctx = ctx;
  return app;
}

const COMPOSER_CHAIN = ['#docs-new-item', '[data-testid="docs-new-item"]', '#docs-list-area', '#view-docs'];
async function type(app, id, value) {
  const target = app.el(`#${id}`);
  target.value = value;
  target.dataset.testid = id;
  const ev = { type: 'input', target, currentTarget: target, preventDefault() {}, stopPropagation() { this.stopped = true; } };
  for (const node of [target, ...COMPOSER_CHAIN.map((s) => app.el(s))]) {
    if (ev.stopped) break;
    ev.currentTarget = node;
    await node.oninput?.(ev);
    for (const fn of node.listeners.input || []) await fn(ev);
  }
  await app.settle(10);
}
const press = async (app, sel, opts = {}) => { await app.click(sel, { within: COMPOSER_CHAIN, ...opts }); await app.settle(20); };
const startIt = (app) => press(app, '#docs-new-start', { dataset: { testid: 'docs-new-start' } });
const choose = (app, start) => press(app, `[data-docs-start="${start}"]`, { dataset: { docsStart: start } });
const another = (app, checked) => press(app, '#docs-new-another', { dataset: { testid: 'docs-new-another' }, attrs: { type: 'checkbox' }, checked });

const composerHtml = (app) => String(app.el('#docs-new-item').innerHTML || '');
const moment = (app) => app.el('#docs-new-item').dataset.moment || app.el('#docs-new-item').getAttribute('data-moment') || '';
// the opening tag of the element carrying `mark` in the composer's markup
function tagWith(html, mark) {
  const at = html.indexOf(mark);
  if (at < 0) return '';
  const start = html.lastIndexOf('<', at);
  return html.slice(start, html.indexOf('>', at) + 1);
}
const anotherChecked = (app) => app.el('#docs-new-another').checked === true || /\schecked(?=[\s>/=])/.test(tagWith(composerHtml(app), 'data-testid="docs-new-another"'));

test('#364 the composer has a "Criar outro" checkbox next to the start button', async () => {
  const app = await documents();
  const html = composerHtml(app);
  const tag = tagWith(html, 'data-testid="docs-new-another"');
  assert.notEqual(tag, '', 'no "Criar outro" checkbox (data-testid="docs-new-another") in the composer');
  assert.match(tag, /type="checkbox"/, `not a checkbox: ${tag}`);
  assert.match(html, /Criar outro/, 'no "Criar outro" label');
  assert.equal(anotherChecked(app), false, 'checked by default');
});

test('#364 unchecked: Escrever o intent opens the new item\'s editor at once', async () => {
  const app = await documents();
  await type(app, 'docs-new-idea', IDEAS[0]);
  await startIt(app);
  const [started] = app.ctx.started;
  assert.notEqual(started, undefined, 'Start did not start the writer (no startRun)');
  assert.equal(app.el('#docs-list-area').classList.contains('hidden'), true, 'the person stays on the list after starting the document');
  assert.equal(app.el('#docs-editor-area').classList.contains('hidden'), false, 'the editor did not open');
  assert.equal(app.el('#docs-editor').dataset.stage, 'intent');
  const reads = app.callsTo('readDoc').map(([, item, d, runId]) => `${item}/${d}@${runId}`);
  assert.equal(reads.includes(`${started.item}/intent@${started.runId}`), true, `the new item's intent was not opened: ${JSON.stringify(reads)}`);
});

test('#364 checked: the person stays on the list, the composer open and empty, the start choice and the box kept', async () => {
  const app = await documents();
  await another(app, true);
  await choose(app, 'spec');
  for (const idea of IDEAS) {
    await type(app, 'docs-new-idea', idea);
    const title = String(app.el('#docs-new-title').value || '');
    await startIt(app);
    const started = app.ctx.started.at(-1);
    assert.equal(started?.item, `${localDay()}-${itemName(title)}`, `"${idea}" did not start`);
    assert.equal(started.runDoc, 'spec');
    assert.equal(app.el('#docs-list-area').classList.contains('hidden'), false, 'the editor opened with "Criar outro" checked');
    assert.equal(moment(app), 'idea', 'the composer did not stay open for the next item');
    assert.equal(String(app.el('#docs-new-idea').value || ''), '', 'the idea was not cleared');
    assert.equal(String(app.el('#docs-new-title').value || ''), '', 'the title was not cleared');
    assert.equal(String(app.el('#docs-new-start').textContent || '').trim(), 'Escrever a spec', 'the start choice was not kept');
    assert.equal(anotherChecked(app), true, '"Criar outro" was not kept checked');
  }
  assert.equal(app.ctx.started.length, 2);
});
