// #343 the Mais menu's document line (#334's link): shown with its title only when the mockups:list item of the
// screen names a `document` ({ path, title? }), absent otherwise. The editor window's page in the renderer harness.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');

const SLUG = 'orders-dashboard';

async function moreMenuHtml(screen) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1', interfaceLanguage: 'pt-BR' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', language: { interface: 'pt-BR' } }),
      listMockupVersions: async () => [{ commit: 'c41e2a9aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', message: 'First' }],
      readMockupChat: async () => [],
      readMockupKit: async () => ({ kit: { tokens: [], components: [], checks: {} } }), // #345 a built kit: Freeze needs one
      listMockupVariants: async () => ({ current: 'main', variants: [{ name: 'main' }] }),
      listMockupFlows: async () => [],
      listMockups: async () => [{ slug: SLUG, title: 'Painel de pedidos', components: 'static-kit', ...screen }],
    },
  });
  app.sandbox.location.search = `?window=mockup&project=p1&slug=${SLUG}`;
  await app.boot();
  await app.settle(10);
  await app.click('[data-mockups-more]', { dataset: { mockupsMore: '' }, within: ['#mockup-editor-root'] });
  await app.settle(5);
  return String(app.el('#mockups-more-host').innerHTML || '');
}

test('#343 Mais shows the linked document line with its title when the screen is linked (#334)', async () => {
  const html = await moreMenuHtml({ document: { path: 'intents/orders/design.md', title: 'Design dos pedidos' } });
  assert.deepEqual([html.includes('data-testid="mockups-linked-document"'), html.includes('Documento: Design dos pedidos'), html.includes('intents/orders/design.md')], [true, true, true]);
});

test('#343 Mais names the linked document by its file when it has no title', async () => {
  const html = await moreMenuHtml({ document: { path: 'intents/orders/design.md' } });
  assert.equal(html.includes('Documento: design.md'), true);
});

test('#343 Mais has no document line for a screen that is not linked', async () => {
  const html = await moreMenuHtml({});
  assert.deepEqual([html.includes('mockups-more-menu'), html.includes('mockups-linked-document')], [true, false]);
});
