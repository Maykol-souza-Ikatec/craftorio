// #346 Mockups: freeze without forcing issues (the frozen frame craftorio-docs
// assets/issues/mockups-redesign/Cg.dc.html). The editor window's page in the renderer harness
// (packages/ui-kit/test/renderer-app-harness.js), a fake window.api, the interface in pt-BR. Written before the
// code (fronts/plan/views/mockups/mockups-freeze.js, loaded by the page like the other mockups-*.js). The contract:
// - the one next step after the review is "Congelar a vN" (N: the number of versions) with its icon; it needs the
//   project's UI kit (api.readMockupKit(projectId) not null): without one, the step never freezes
//   (api.freezeMockupVersion is not called) and says why, naming the kit, in its label or its title;
// - a freeze offers the issues drawer, never forces it: the drawer (data-testid mockups-issues-drawer) is drawn into
//   #mockups-issues-host while open (the host is emptied when it closes); it creates nothing by itself;
//   "Congelar sem criar issues agora" (data-mockups-freeze-skip, with its icon) closes it, the version stays frozen
//   and the next step is "Iniciar uma run de desenvolvimento"; its close (data-mockups-issues-close) leaves the next
//   step on "Preparar as issues desta tela";
// - the drawer lists one issue per selected region (data-testid mockups-issue-row, data-mid), each with the crop
//   of the frozen version (its short sha shown in the row), the project's repository and the Discovery card;
// - Mais keeps "Preparar as issues desta tela" (menu id 'prepare'), enabled once frozen; it opens the drawer.
// Values are compared as primitives.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const SLUG = 'resumo-do-mes';
const TITLE = 'Resumo do mês';
const COMMIT = 'c41e2a9aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const OLDER = 'b17f00dbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const FROZEN = '/ws/mockups/p1/frozen/resumo-do-mes@c41e2a9';
const KIT = { tokensCss: ':root { --primary: #7c9cff; }', componentsCss: '.btn { color: var(--primary); }', kit: { components: [{ name: 'btn', html: '<button class="btn">OK</button>' }] } };
const CARD = { id: 'card-1', title: 'Pedidos do mês', column: 'ready', clarity: { score: 90 }, attachments: [`${SLUG}@c41e2a9.mockup.json`] };

async function editor({ api = {} } = {}) {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1', interfaceLanguage: 'pt-BR' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1', language: { interface: 'pt-BR' } }),
      listMockupVersions: async () => [{ commit: COMMIT, message: 'Sem categoria' }, { commit: OLDER, message: 'First' }],
      readMockupChat: async () => [],
      listMockupVariants: async () => ({ current: 'main', variants: [{ name: 'main' }] }),
      listMockupFlows: async () => [],
      listMockups: async () => [{ slug: SLUG, title: TITLE, components: 'static-kit' }],
      readMockupKit: async () => JSON.parse(JSON.stringify(KIT)),
      freezeMockupVersion: async (projectId, slug, commit) => ({ ref: `${slug}@${commit}`, slug, commit, dir: FROZEN }),
      reviewMockupScreen: async () => ({ findings: [], costUsd: 0, model: 'simulated' }),
      saveMockupCrops: async (projectId, slug, commit, regions) => regions.map((r, i) => ({ mid: r.mid, file: `refs/crop${i}.png`, name: `${slug}@${String(commit).slice(0, 7)}-${r.mid}.png` })),
      ...api,
    },
  });
  app.sandbox.location.search = `?window=mockup&project=p1&slug=${SLUG}`;
  await app.boot();
  await app.settle(10);
  const frame = { name: 'canvas window', postMessage() {} };
  app.el('#mockup-canvas').contentWindow = frame;
  const post = async (data) => { app.sandbox.dispatchEvent({ type: 'message', source: frame, data }); await app.settle(); };
  const press = async (key, value = '') => {
    await app.click(`[data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`, { dataset: { [key]: value }, within: ['#mockup-editor-root'] });
    await app.settle(5);
  };
  return { app, post, press };
}

// reviewed (the estimate confirmed), the next step on the freeze
async function reviewed(opts) {
  const e = await editor(opts);
  await e.press('mockupsNextStep');
  await e.press('mockupReviewConfirm');
  return e;
}
// reviewed, then frozen by the next step
async function frozen(opts) {
  const e = await reviewed(opts);
  await e.press('mockupsNextStep');
  return e;
}

// ---- reading the page ---------------------------------------------------------------------------

const live = (app, id) => String(app.elements.get(`#${id}`)?.innerHTML || '');
const nextStep = (app) => text(app.el('#mockups-next-step').innerHTML);
const drawerOpen = (app) => live(app, 'mockups-issues-host').includes('data-testid="mockups-issues-drawer"');
const drawer = (app) => live(app, 'mockups-issues-host');
// the elements of `html` that carry data-testid="<testid>": { attrs, inner } (no nesting of the same tag)
function marked(html, testid) {
  return [...html.matchAll(/<(\w+)\b([^>]*)>([\s\S]*?)<\/\1>/g)]
    .filter(([, , attrs]) => attrs.includes(`data-testid="${testid}"`))
    .map(([whole, , attrs, inner]) => ({ html: whole, attrs, inner, text: text(inner) }));
}
const buttons = (html) => [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([whole, attrs, inner]) => ({ html: whole, attrs, text: text(inner), svg: /<svg\b/.test(inner) }));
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

// ---- Congelar a vN, behind the UI kit --------------------------------------------------------------

test('#346 after the review the next step is "Congelar a v2", with its icon', async () => {
  const { app } = await reviewed();
  assert.deepEqual([nextStep(app), /<svg\b/.test(app.el('#mockups-next-step').innerHTML)], ['Congelar a v2', true]);
});

test('#346 without the project\'s UI kit the next step never freezes and says the kit is missing', async () => {
  const { app, press } = await reviewed({ api: { readMockupKit: async () => null } });
  const step = app.el('#mockups-next-step');
  const says = `${text(step.innerHTML)} ${step.title || ''} ${step.getAttribute('aria-label') || ''}`;
  await press('mockupsNextStep');
  assert.deepEqual([/kit/i.test(says), app.callsTo('freezeMockupVersion').length], [true, 0], says);
});

// ---- the issues drawer: offered, never forced --------------------------------------------------------

test('#346 a freeze opens the issues drawer with "Congelar sem criar issues agora" (with its icon), creating nothing', async () => {
  const { app } = await frozen();
  const skip = buttons(drawer(app)).find((b) => /data-mockups-freeze-skip\b/.test(b.attrs));
  const prepared = app.callsTo('navigateMainWindow').filter(([m]) => m?.name === 'mockups:prepare-issues').length;
  assert.deepEqual([app.callsTo('freezeMockupVersion').length, drawerOpen(app), skip?.text, skip?.svg, prepared, app.callsTo('commitDiscoveryCard').length],
    [1, true, 'Congelar sem criar issues agora', true, 0, 0], drawer(app) || '(no drawer)');
});

test('#346 "Congelar sem criar issues agora" closes the drawer, keeps the version frozen and moves on to "Iniciar uma run de desenvolvimento"', async () => {
  const { app, press } = await frozen();
  const openBefore = drawerOpen(app);
  await press('mockupsFreezeSkip');
  assert.deepEqual([openBefore, drawerOpen(app), app.callsTo('freezeMockupVersion').length, nextStep(app)], [true, false, 1, 'Iniciar uma run de desenvolvimento']);
});

test('#346 closing the drawer without skipping leaves the next step on "Preparar as issues desta tela"', async () => {
  const { app, press } = await frozen();
  const openBefore = drawerOpen(app);
  await press('mockupsIssuesClose');
  assert.deepEqual([openBefore, drawerOpen(app), nextStep(app)], [true, false, 'Preparar as issues desta tela']);
});

// ---- what the drawer lists -------------------------------------------------------------------------

test('#346 the drawer lists one issue per selected region, each with the crop of the frozen version', async () => {
  const e = await reviewed();
  await e.post({ type: 'mockup:select', mid: 'm2', selector: 'main > h1', text: 'Resumo do mês', box: [0, 0, 200, 40] });
  await e.post({ type: 'mockup:select', mid: 'm5', selector: 'main > ul', text: 'Sem categoria', box: [0, 50, 300, 120], add: true });
  await e.press('mockupsNextStep');
  const rows = marked(drawer(e.app), 'mockups-issue-row');
  assert.deepEqual(rows.map((r) => [(/\sdata-mid="([^"]*)"/.exec(r.attrs) || [])[1], r.html.includes('c41e2a9')]), [['m2', true], ['m5', true]], drawer(e.app) || '(no drawer)');
});

test('#346 the drawer names the project\'s repository and the Discovery card the mockup is attached to', async () => {
  const { app } = await frozen({ api: { listDiscoveryCards: async () => [JSON.parse(JSON.stringify(CARD))] } });
  const said = text(drawer(app));
  assert.deepEqual([said.includes('o/r'), said.includes('Pedidos do mês')], [true, true], said || '(no drawer)');
});

// ---- later, from Mais ---------------------------------------------------------------------------------

test('#346 frozen without issues, Mais offers "Preparar as issues desta tela" (enabled) and it opens the drawer', async () => {
  const { app, press } = await frozen();
  await press('mockupsFreezeSkip');
  await press('mockupsMore');
  const entry = buttons(live(app, 'mockups-more-host')).find((b) => /data-menu-id="prepare"/.test(b.attrs));
  await press('mockupsMore'); // closes it again
  await pickMore(app, press, 'prepare');
  assert.deepEqual([entry?.text, /aria-disabled="true"/.test(entry?.attrs || ''), drawerOpen(app)], ['Preparar as issues desta tela', false, true]);
});
