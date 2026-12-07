// #346 Mockups: link a mockup to a document (the frozen frame craftorio-docs assets/issues/mockups-redesign/Ch.dc.html).
// The editor window's page in the renderer harness (packages/ui-kit/test/renderer-app-harness.js), a fake window.api,
// the interface in pt-BR (fronts/plan/views/mockups/mockups-link.js through mockup-editor.js):
// - Mais › "Vincular a um documento" opens the picker with the first document already picked (its screens shown);
//   the next step "Vincular a esta tela" is disabled, saying why, until a screen is picked; a screen prefills its
//   requirement chips; an intent takes the mockup as a visual reference; an accepted spec warns that the link goes in
//   as a change to review;
// - linked: Mais starts with "Vinculado a: …" (data-mockups-linked-entry, its title the whole line), then
//   "Mudar o vínculo…" and "Desvincular"; the header's pill names the target; a newer version marks the link
//   outdated: the pill takes the kit's yellow badge (.badge.warn) and its title says "a ficha ainda mostra a v1".
// Values are compared as primitives.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const SLUG = 'orders-dashboard';
const COMMIT = 'c41e2a9aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const OLDER = 'b17f00dbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const SPEC = { item: 'intents/2026-12-07-orders', doc: 'spec', kind: 'Spec', title: 'Pedidos', status: 'draft', accepted: false, file: 'intents/2026-12-07-orders/spec.md', reqs: ['R1', 'R2', 'R3'], screens: [{ name: 'Painel de pedidos', reqs: ['R1', 'R2'] }, { name: 'Detalhe do cliente', reqs: [] }] };
const INTENT = { item: 'intents/2026-12-07-orders', doc: 'intent', kind: 'Intent', title: 'Pedidos (intent)', status: 'draft', accepted: false, file: 'intents/2026-12-07-orders/intent.md', reqs: [], screens: [] };
const ACCEPTED = { ...SPEC, item: 'intents/2026-12-01-billing', title: 'Cobrança', status: 'accepted', accepted: true, screens: [{ name: 'Faturas', reqs: ['R1'] }] };
const LINK = { item: SPEC.item, doc: 'spec', title: 'Pedidos', screen: 'Painel de pedidos', reqs: ['R1'], review: false };

async function editor({ link = null, docs = [SPEC, INTENT], api = {} } = {}) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1', interfaceLanguage: 'pt-BR' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', language: { interface: 'pt-BR' } }),
      listMockupVersions: async () => [{ commit: COMMIT, message: 'Second' }, { commit: OLDER, message: 'First' }],
      readMockupChat: async () => [],
      listMockupVariants: async () => ({ current: 'main', variants: [{ name: 'main' }] }),
      listMockupFlows: async () => [],
      listMockups: async () => [{ slug: SLUG, title: 'Painel de pedidos', components: 'static-kit', link: link ? JSON.parse(JSON.stringify(link)) : null }],
      readMockupKit: async () => ({ tokensCss: ':root{}', componentsCss: '', kit: { components: [] } }),
      listMockupDocuments: async () => JSON.parse(JSON.stringify(docs)),
      linkMockup: async (projectId, slug, value) => (value ? { ...value, title: docs.find((d) => d.item === value.item && d.doc === value.doc)?.title, review: docs.some((d) => d.item === value.item && d.accepted) } : null),
      ...api,
    },
  });
  app.sandbox.location.search = `?window=mockup&project=p1&slug=${SLUG}`;
  await app.boot();
  await app.settle(10);
  const press = async (key, value = '') => {
    await app.click(`[data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`, { dataset: { [key]: value }, within: ['#mockup-editor-root'] });
    await app.settle(5);
  };
  return { app, press };
}

const live = (app, id) => String(app.elements.get(`#${id}`)?.innerHTML || '');
const picker = (app) => live(app, 'mockups-link-host');
const step = (app) => {
  const btn = app.el('#mockups-next-step');
  return { label: text(btn.innerHTML), disabled: !!btn.disabled, title: String(btn.title || '') };
};
const buttons = (html) => [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, inner]) => ({ attrs, text: text(inner) }));
const attr = (attrs, name) => (new RegExp(`\\s${name}="([^"]*)"`).exec(attrs) || [])[1];
const pressed = (html, testid) => buttons(html).filter((b) => b.attrs.includes(`data-testid="${testid}"`) && /aria-pressed="true"/.test(b.attrs)).map((b) => b.text);

// picks the entry `id` of the open Mais menu (window.Menu's data-menu-id; the fake DOM has no real entry to click)
async function pickMore(app, press, id) {
  await press('mockupsMore');
  await app.settle(5);
  const menu = app.el('.ui-menu');
  menu.contains = () => true;
  const item = { getAttribute: (k) => (k === 'data-menu-id' ? id : null), closest() { return this; } };
  menu.dispatchEvent({ type: 'click', target: item, preventDefault() {}, stopPropagation() {} });
  await app.settle(10);
}
async function moreEntries(app, press) {
  await press('mockupsMore');
  const html = live(app, 'mockups-more-host');
  await press('mockupsMore');
  return buttons(html).map((b) => ({ id: attr(b.attrs, 'data-menu-id'), text: b.text, attrs: b.attrs }));
}

// ---- the picker ---------------------------------------------------------------------------------------

test('#346 Mais › "Vincular a um documento" opens the picker with the first document picked and its screens', async () => {
  const { app, press } = await editor();
  await pickMore(app, press, 'link');
  const html = picker(app);
  const screens = buttons(html).filter((b) => b.attrs.includes('data-testid="mockups-document-screen"')).map((b) => b.text);
  assert.deepEqual([html.includes('data-testid="mockups-document-picker"'), pressed(html, 'mockups-document-option'), screens.length],
    [true, ['Pedidos Spec · rascunho'], 3], html || '(no picker)');
  assert.deepEqual([screens.some((s) => s.includes('Painel de pedidos')), screens.some((s) => s.includes('Nova tela nesta spec'))], [true, true]);
});

test('#346 "Vincular a esta tela" stays disabled, saying why, until a screen is picked', async () => {
  const { app, press } = await editor();
  await pickMore(app, press, 'link');
  const before = step(app);
  await press('mockupsLinkScreen', 'Painel de pedidos');
  const after = step(app);
  assert.deepEqual([before.label, before.disabled, before.title, after.label, after.disabled], ['Vincular a esta tela', true, 'Escolha uma tela primeiro', 'Vincular a esta tela', false]);
});

test('#346 picking a spec\'s screen prefills the requirement chips that screen names', async () => {
  const { app, press } = await editor();
  await pickMore(app, press, 'link');
  await press('mockupsLinkScreen', 'Painel de pedidos');
  assert.deepEqual(pressed(picker(app), 'mockups-requirement-chip'), ['R1', 'R2']);
});

test('#346 an intent takes the mockup as a visual reference: "Vincular a este intent", enabled without a screen', async () => {
  const { app, press } = await editor();
  await pickMore(app, press, 'link');
  await press('mockupsLinkDoc', '1');
  const s = step(app);
  assert.deepEqual([s.label, s.disabled, /referência visual/.test(picker(app))], ['Vincular a este intent', false, true]);
});

test('#346 an accepted spec warns first and the link goes in as a change to review', async () => {
  const { app, press } = await editor({ docs: [ACCEPTED] });
  await pickMore(app, press, 'link');
  const warned = text(picker(app)).includes('Esta spec já foi aceita: o vínculo entra como mudança para revisar.');
  await press('mockupsLinkScreen', 'Faturas');
  await press('mockupsNextStep');
  const pill = app.el('#mockups-link-pill');
  assert.deepEqual([warned, app.callsTo('linkMockup').length, /\bwarn\b/.test(String(pill.className)), text(pill.innerHTML).includes('mudança para revisar')], [true, 1, true, true]);
});

// ---- linked: the menu and the pill ----------------------------------------------------------------------

test('#346 linked, Mais starts with the whole "Vinculado a" line (data-mockups-linked-entry), then change and unlink', async () => {
  const { app, press } = await editor({ link: { ...LINK, commit: COMMIT, version: 2 } });
  const entries = await moreEntries(app, press);
  const first = entries[0];
  assert.deepEqual(entries.slice(0, 3).map((e) => e.id), ['linked', 'relink', 'unlink']);
  assert.deepEqual([first.text, /data-testid="mockups-linked-to"/.test(first.attrs), /\sdata-mockups-linked-entry\b/.test(first.attrs), String(attr(first.attrs, 'title')).startsWith('Spec Pedidos · tela Painel de pedidos')],
    ['Vinculado a: Spec Pedidos · tela Painel de pedidos', true, true, true]);
  assert.deepEqual([entries[1].text, entries[2].text, entries.some((e) => e.id === 'link')], ['Mudar o vínculo…', 'Desvincular', false]);
});

test('#346 a link at the latest version shows a neutral pill naming the spec and the screen', async () => {
  const { app } = await editor({ link: { ...LINK, commit: COMMIT, version: 2 } });
  const pill = app.el('#mockups-link-pill');
  const cls = String(pill.className);
  assert.deepEqual([/\bhidden\b/.test(cls), /\bwarn\b/.test(cls), /\bneutral\b/.test(cls), text(pill.innerHTML)], [false, false, true, 'Na spec: Pedidos · tela Painel de pedidos']);
});

test('#346 a newer version than the linked one marks the link outdated: yellow pill, whole text in its title and the menu line', async () => {
  const { app, press } = await editor({ link: { ...LINK, commit: OLDER, version: 1 } });
  const pill = app.el('#mockups-link-pill');
  const entries = await moreEntries(app, press);
  assert.deepEqual([/\bwarn\b/.test(String(pill.className)), String(pill.title).startsWith('Na spec: Pedidos · tela Painel de pedidos · a ficha ainda mostra a v1')], [true, true]);
  assert.equal(entries[0].text, 'Vinculado a: Spec Pedidos · tela Painel de pedidos · a ficha ainda mostra a v1');
  assert.equal(String(attr(entries[0].attrs, 'title')).includes('a ficha ainda mostra a v1'), true);
});

test('#346 "Desvincular" removes the link (linkMockup with null), hides the pill and Mais offers "Vincular a um documento" again', async () => {
  const { app, press } = await editor({ link: { ...LINK, commit: COMMIT, version: 2 } });
  await pickMore(app, press, 'unlink');
  const entries = await moreEntries(app, press);
  const calls = app.callsTo('linkMockup');
  assert.deepEqual([calls.length, calls[0]?.[2] ?? null, /\bhidden\b/.test(String(app.el('#mockups-link-pill').className))], [1, null, true]);
  assert.deepEqual([entries.some((e) => e.id === 'linked'), entries.find((e) => e.id === 'link')?.text], [false, 'Vincular a um documento']);
});

test('#346 "Mudar o vínculo…" opens the picker on the current document and screen, its step "Trocar para esta tela"', async () => {
  const { app, press } = await editor({ link: { ...LINK, commit: COMMIT, version: 2 } });
  await pickMore(app, press, 'relink');
  const html = picker(app);
  assert.deepEqual([pressed(html, 'mockups-document-option'), pressed(html, 'mockups-document-screen').length, step(app).label, step(app).disabled],
    [['Pedidos Spec · rascunho'], 1, 'Trocar para esta tela', false], html || '(no picker)');
});
