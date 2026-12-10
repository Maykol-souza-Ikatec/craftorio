// #182 dated work items on the Documents screen (fronts/plan/views/docs, #647/#671). A work item's id,
// its folder under docs/work/, is `YYYY-MM-DD-<name>` with its creation day. Acceptance tests written
// before the code: the real page in the renderer harness (packages/ui-kit/test/renderer-app-harness.js)
// with a fake window.api. The contract assumed here:
// - each item card ([data-testid="docs-item-card"] since #319, data-item = the dated id) shows the item's name without
//   the date (the title when the item has one, else the name: 'modular-monolith', never
//   '2026-11-29-modular-monolith' as text) and its date formatted in the interface language
//   (pt-BR: 29/11/2026). The screen derives both from the dated id: the fake list gives only `item`;
// - a sort control, NEW: a button id="docs-sort-date" data-testid="docs-sort-date" data-docs-sort="date";
//   clicking it (its own onclick, or a click delegated from #docs-list-area, #docs-list or the document)
//   orders the items by date, NEWEST FIRST (the list comes from docs:list sorted by id, oldest first);
// - New item (#319 the composer: the idea, its suggested title): the write-doc run starts with inputs.item = '<today, local>-<name from the title>'.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const entry = (item, extra = {}) => ({
  item, stage: 'intent', ...extra,
  docs: [{ doc: 'intent', file: `docs/work/${item}/intent.md`, status: 'draft', translation: 'intent.pt-BR.md' }],
});
// as docs:list gives them: sorted by id, so oldest first
const ITEMS = [
  entry('2026-10-31-write-doc', { title: 'Write doc' }),
  entry('2026-11-29-modular-monolith'),
  entry('2026-12-01-offline-mode', { title: 'Offline mode' }),
];

async function documents({ lang = 'en', items = ITEMS, api = {} } = {}) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', developerMode: true }),
      listDocItems: async () => items,
      readDoc: async (projectId, item, doc) => ({ item, doc, status: 'draft', source: { file: `docs/work/${item}/${doc}.md`, markdown: '# Doc\n' }, translation: null }),
      listDocChanges: async () => ({ changes: [], unreviewed: [], base: 'abc123' }),
      startRun: async () => ({ runId: 'r9' }),
      ...api,
    },
  });
  await app.boot();
  if (lang !== 'en') app.sandbox.I18n.setLanguage(lang);
  app.run("showView('docs')");
  await app.settle(10);
  return app;
}
const listHtml = (app) => String(app.el('#docs-list').innerHTML || '');
// the list's rows, each its id and its text, in the order drawn
function rows(app) {
  return listHtml(app).split('data-testid="docs-item-card"').slice(1).map((chunk) => ({
    item: (/data-item="([^"]*)"/.exec(chunk) || [])[1] || '',
    text: text(`<x ${chunk}`).replace(/<[^>]*$/, '').trim(), // the next row's opening tag cut off
  }));
}
const row = (app, item) => rows(app).find((r) => r.item === item) || { item: '', text: '' };
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test('#182 an item row shows the name without the date', async () => {
  const app = await documents();
  const r = row(app, '2026-11-29-modular-monolith');
  assert.equal(r.item, '2026-11-29-modular-monolith', 'the row keeps the dated id as data-item');
  assert.equal(r.text.includes('modular-monolith'), true, r.text);
  assert.equal(r.text.includes('2026-11-29-modular-monolith'), false, `the dated id is shown: ${r.text}`);
});

test('#182 in pt-BR an item row shows its date as 29/11/2026', async () => {
  const app = await documents({ lang: 'pt-BR' });
  const r = row(app, '2026-11-29-modular-monolith');
  assert.equal(r.text.includes('29/11/2026'), true, r.text);
});

test('#182 an item with a title shows the title and its date (pt-BR 31/10/2026)', async () => {
  const app = await documents({ lang: 'pt-BR' });
  const r = row(app, '2026-10-31-write-doc');
  assert.equal(r.text.includes('Write doc'), true, r.text);
  assert.equal(r.text.includes('31/10/2026'), true, r.text);
});

test('#182 in English an item row shows its date in the interface language', async () => {
  const app = await documents();
  const r = row(app, '2026-11-29-modular-monolith');
  assert.match(r.text, /11\/29\/2026|Nov(ember)?\.? 29,? 2026|29 Nov(ember)?\.? 2026/);
});

test('#182 the Documents screen offers sorting by date (docs-sort-date)', async () => {
  const app = await documents();
  const markup = [...app.elements.values(), ...app.created].map((e) => e.innerHTML || '')
    .concat(app.defs.get('docs')?.markup || '').join('\n');
  assert.equal(markup.includes('data-testid="docs-sort-date"'), true);
});

test('#182 sorting by date puts the newest item first', async () => {
  const app = await documents();
  await app.click('#docs-sort-date', { dataset: { docsSort: 'date' }, attrs: { 'data-testid': 'docs-sort-date' }, within: ['#docs-list-area', '#docs-list'] });
  await app.settle(10);
  assert.deepEqual(rows(app).map((r) => r.item), ['2026-12-01-offline-mode', '2026-11-29-modular-monolith', '2026-10-31-write-doc']);
});

test('#182 a new item starts its write-doc run with a dated item: today (local) and the title\'s name', async () => {
  const app = await documents({ items: [] });
  const before = localDay();
  // #319 the New item composer: the idea typed (the title is suggested from it), then its start button
  const idea = app.el('#docs-new-idea');
  idea.value = 'Export runs as CSV';
  idea.dataset.testid = 'docs-new-idea';
  for (const fn of app.el('#docs-new-item').listeners.input || []) await fn({ type: 'input', target: idea });
  await app.click('#docs-new-start', { dataset: { testid: 'docs-new-start' }, within: ['#docs-new-item'] });
  await app.settle(20);
  const after = localDay();
  const starts = app.callsTo('startRun');
  assert.equal(starts.length, 1);
  const item = String(starts[0][0].inputs.item);
  assert.equal([`${before}-export-runs-as-csv`, `${after}-export-runs-as-csv`].includes(item), true, `inputs.item ${item}`);
});
