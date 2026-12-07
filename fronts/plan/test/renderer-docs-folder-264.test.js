// #264 the Documents editor (fronts/plan/views/docs/docs.js) names the item's real folder: under the
// title, the folder comes from the document's own path (readDoc's source.file, or the item's
// docs[].file from docs:list), `intents/<item>/` when the documents live in intents/ (#259), else
// `docs/work/<item>/`. The Product Owner's request ("Create the epic and one issue per phase from the
// signed-off spec <path>") names that same spec path. Acceptance tests written before the code: the real
// page in the renderer harness (packages/ui-kit/test/renderer-app-harness.js) with a fake window.api and
// a fake window.BacklogPO whose ask() records the request. The folder is read from the item head
// (.docs-itemhead-name), its text and its title attribute (the text may be cut by CSS).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const ITEM = '2026-12-01-offline-mode';
const entry = (base) => ({
  item: ITEM, stage: 'design', title: 'Offline mode',
  docs: [
    { doc: 'intent', file: `${base}/${ITEM}/intent.md`, status: 'accepted', translation: null },
    { doc: 'spec', file: `${base}/${ITEM}/spec.md`, status: 'signed off', translation: null },
  ],
});
const specDoc = (base) => ({ item: ITEM, doc: 'spec', status: 'signed off', source: { file: `${base}/${ITEM}/spec.md`, markdown: '# Spec: Offline mode\n' }, translation: null });

// the Documents screen whose documents live under `base`; window.BacklogPO.ask records into `asks`
async function documents(base) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', developerMode: true }),
      listDocItems: async () => [entry(base)],
      readDoc: async () => specDoc(base),
      listDocChanges: async () => ({ changes: [], unreviewed: [], base: 'abc123' }),
      startRun: async () => ({ runId: 'r9' }),
    },
  });
  await app.boot();
  app.asks = [];
  // the real drawer, but its ask() only records the request
  app.sandbox.BacklogPO = { ...(app.sandbox.BacklogPO || {}), ask: async (msg) => { app.asks.push(String(msg)); } };
  app.run("showView('docs')");
  await app.settle(10);
  return app;
}
async function openSpec(app) {
  await app.run(`DocsActions.openDoc(${JSON.stringify(ITEM)}, 'spec')`);
  await app.settle(10);
}
// the item head under the title: its markup (name and folder), up to the stepper
function itemHead(app) {
  const html = String(app.el('#docs-editor-head').innerHTML || '');
  const at = html.indexOf('docs-itemhead-name');
  if (at < 0) return { text: '', titles: '' };
  const end = html.indexOf('docs-stepper', at);
  const chunk = html.slice(at, end < 0 ? html.length : end).replace(/<[^>]*$/, ''); // the stepper's opening tag cut off
  const titles = [...chunk.matchAll(/title="([^"]*)"/g)].map((m) => m[1]).join(' | ');
  return { text: text(`<x class="${chunk}`), titles };
}

test('#264 the editor head shows intents/<item>/ when the documents live in intents/', async () => {
  const app = await documents('intents');
  await openSpec(app);
  const head = itemHead(app);
  assert.equal(head.text.includes(`intents/${ITEM}/`), true, `head text: ${head.text}`);
  assert.equal(head.text.includes('docs/work/'), false, `head text: ${head.text}`);
});

test('#264 the editor head\'s folder title is intents/<item>/, not docs/work/', async () => {
  const app = await documents('intents');
  await openSpec(app);
  const head = itemHead(app);
  assert.equal(head.titles.includes(`intents/${ITEM}/`), true, `head titles: ${head.titles}`);
  assert.equal(head.titles.includes('docs/work/'), false, `head titles: ${head.titles}`);
});

test('#264 the editor head shows docs/work/<item>/ when the documents live there', async () => {
  const app = await documents('docs/work');
  await openSpec(app);
  const head = itemHead(app);
  assert.equal(head.text.includes(`docs/work/${ITEM}/`), true, `head text: ${head.text}`);
});

test('#264 Create epic and phase issues from the editor names the spec under intents/', async () => {
  const app = await documents('intents');
  await openSpec(app);
  await app.click('#docs-editor', { dataset: { docsNext: 'backlog' } });
  await app.settle(10);
  assert.equal(app.asks.length, 1, `asks: ${JSON.stringify(app.asks)}`);
  assert.equal(app.asks[0].includes(`intents/${ITEM}/spec.md`), true, app.asks[0]);
  assert.equal(app.asks[0].includes('docs/work/'), false, app.asks[0]);
});

// #369 the card's filled button opens the document (it asks nothing itself); the request made inside it names the
// spec read from intents/
test('#264 the card opens the spec under intents/ and the request made inside it names that spec', async () => {
  const app = await documents('intents');
  const card = String(app.el('#docs-list').innerHTML || '');
  const area = card.slice(card.indexOf('docs-item-actions'));
  const primary = /<button\b[^>]*\bclass="[^"]*\bprimary\b[^"]*"[^>]*>/.exec(area)?.[0] || '';
  assert.notEqual(primary, '', 'the card has no filled button');
  const dataset = {};
  for (const m of primary.matchAll(/\bdata-([\w-]+)="([^"]*)"/g)) dataset[m[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = m[2];
  await app.click('#docs-list', { dataset });
  await app.settle(10);
  assert.deepEqual(app.asks, [], 'the card asked the Product Owner itself');
  const reads = app.callsTo('readDoc').map(([, item, d]) => `${item}/${d}`);
  assert.equal(reads.includes(`${ITEM}/spec`), true, `readDoc calls: ${reads.join(', ')}`);
  await app.click('#docs-editor', { dataset: { docsNext: 'backlog' } });
  await app.settle(10);
  assert.equal(app.asks.length, 1, `asks: ${JSON.stringify(app.asks)}`);
  assert.equal(app.asks[0].includes(`intents/${ITEM}/spec.md`), true, app.asks[0]);
  assert.equal(app.asks[0].includes('docs/work/'), false, app.asks[0]);
});

test('#264 the request names docs/work/<item>/spec.md when the documents live there', async () => {
  const app = await documents('docs/work');
  await openSpec(app);
  await app.click('#docs-editor', { dataset: { docsNext: 'backlog' } });
  await app.settle(10);
  assert.equal(app.asks.length, 1, `asks: ${JSON.stringify(app.asks)}`);
  assert.equal(app.asks[0].includes(`docs/work/${ITEM}/spec.md`), true, app.asks[0]);
});
