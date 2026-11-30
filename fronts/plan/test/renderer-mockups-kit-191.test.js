// #191 the Mockups screen's Kit tab as a component catalogue (fronts/plan/views/mockups/mockups-kit.js) in the
// renderer harness (packages/ui-kit/test/renderer-app-harness.js, a fake DOM: the test reads the markup and
// drives the delegated click handler with fake targets). The contract:
// - the tree: Overview, Foundations (Colours, Typography, Spacing), Components by kind (Buttons, Cards, …,
//   Other last), the variants as leaves;
// - the gallery: one fitted frame per component on the gallery's single-sample page
//   (kit/components.html?only=<slug>&size=<s|m|l>&bg=project), no name or source inside the frame, the
//   layouts drawn at 1280 (data-rw), Other explained;
// - a component: the stage (data-rw = the width, 375 by default; Background and Width change the frame's src
//   and width; State only with the states its CSS has) and the inspector (description, tokens used, source,
//   HTML | CSS with Copy through api.clipboardWrite).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('@craftorio/ui-kit/test/renderer-app-harness');

const KIT = {
  tokensCss: ':root {\n  --night: #0b1220;\n  --paper: #f3efe6;\n  --amber: #f5b041;\n  --space-1: 16px;\n}\n',
  componentsCss: '.btn { background: var(--amber); padding: var(--space-1); }\n.btn:hover { opacity: .9; }\n.post-card { background: var(--paper); }\n.top { background: var(--night); }\n',
  kit: {
    tokens: [],
    components: [
      { name: 'Button/primary', class: 'btn', source: 'src/ui.css:1', html: "<a class='btn' href='#'>Assinar</a>", description: 'The main action.' },
      { name: 'Card/post', class: 'post-card', source: 'src/ui.css:3', html: "<a class='post-card' href='#'><h3>T</h3></a>" },
      { name: 'Layout/page', class: 'top', html: "<header class='top'>x</header>" },
      { name: 'Kicker', class: 'kicker', html: "<p class='kicker'>Capítulo 7</p>" },
    ],
    inferences: ['One gap'],
  },
};

async function kitTab() {
  const copied = [];
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1' }),
      listMockups: async () => [],
      readMockupKit: async () => JSON.parse(JSON.stringify(KIT)),
      clipboardWrite: async (text) => { copied.push(text); },
    },
  });
  await app.boot();
  app.run("showView('mockups')");
  await app.settle(10);
  const body = app.el('#mockups-body');
  // a fake click target: closest(sel) answers the element given for that selector, the panel for '#mockups-kit-panel'
  const click = async (map) => {
    const panel = { id: 'mockups-kit-panel' };
    const target = { closest: (sel) => (sel === '#mockups-kit-panel' ? panel : map[sel] || null) };
    body.onclick({ target });
    await app.settle(5);
  };
  const el = (attrs) => ({ dataset: attrs.dataset || {}, getAttribute: (k) => attrs[k] ?? null });
  await click({ '[data-mockups-tab]': { dataset: { mockupsTab: 'kit' } } });
  return { app, body, click, el, copied, html: () => String(body.innerHTML) };
}

test('#191 the Kit tab\'s tree has Overview, Foundations and the components by kind, Other last', async () => {
  const { html } = await kitTab();
  const labels = [...html().matchAll(/<span class="mk-tree-label">([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(labels, ['Overview', 'Colours', 'Typography', 'Spacing', 'Buttons', 'primary', 'Cards', 'post', 'Layouts', 'page', 'Other', 'Kicker']);
});

test('#191 the overview shows one fitted frame per component on the gallery\'s single-sample page', async () => {
  const { html } = await kitTab();
  const srcs = [...html().matchAll(/src="(mockup:[^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  assert.deepEqual(srcs, [
    'mockup://p1/kit/components.html?only=button-primary&size=s&bg=project',
    'mockup://p1/kit/components.html?only=card-post&size=m&bg=project',
    'mockup://p1/kit/components.html?only=layout-page&size=l&bg=project',
    'mockup://p1/kit/components.html?only=kicker&size=m&bg=project',
  ]);
});

test('#191 a layout is drawn at 1280 px and capped; a small component takes the frame\'s width', async () => {
  const { html } = await kitTab();
  const rw = [...html().matchAll(/data-rw="(\d*)" data-cap="(\d*)"/g)].map((m) => `${m[1]}/${m[2]}`);
  assert.deepEqual(rw, ['/', '460/520', '1280/380', '460/520']);
});

test('#191 Other says why a component landed there', async () => {
  const { html } = await kitTab();
  assert.equal(/data-testid="mockups-kit-other-hint">1 without a kind/.test(html()), true);
});

test('#191 opening a component shows the stage at 375 px and the inspector with its description and tokens', async () => {
  const { click, el, html } = await kitTab();
  await click({ '[data-kit-sel]': el({ dataset: { kitSel: 'comp:Button/primary' } }) });
  const out = html();
  assert.deepEqual([
    out.includes('data-testid="mockups-kit-detail"'),
    /data-testid="mockups-kit-stage">[\s\S]*?data-rw="375"/.test(out),
    out.includes('The main action.'),
    (out.match(/class="mk-tok"/g) || []).length,
    out.includes('data-testid="mockups-kit-state"'),
  ], [true, true, true, 2, true]);
});

test('#191 the stage\'s Background and Width change the frame', async () => {
  const { click, el, html } = await kitTab();
  await click({ '[data-kit-sel]': el({ dataset: { kitSel: 'comp:Card/post' } }) });
  await click({ '[data-kit-bg]': el({ 'data-kit-bg': 'light' }) });
  await click({ '[data-kit-width]': el({ 'data-kit-width': '768' }) });
  const stage = html().slice(html().indexOf('data-testid="mockups-kit-stage"'));
  assert.deepEqual([/data-rw="768"/.test(stage), /bg=light/.test(stage), html().includes('data-testid="mockups-kit-state"')], [true, true, false]);
});

test('#191 Copy puts the component\'s formatted HTML, or its CSS, on the clipboard', async () => {
  const { click, el, copied } = await kitTab();
  await click({ '[data-kit-sel]': el({ dataset: { kitSel: 'comp:Button/primary' } }) });
  await click({ '[data-kit-copy]': {} });
  await click({ '[data-kit-code]': el({ 'data-kit-code': 'css' }) });
  await click({ '[data-kit-copy]': {} });
  assert.deepEqual(copied, ["<a class='btn' href='#'>Assinar</a>", '.btn {\n  background: var(--amber);\n  padding: var(--space-1);\n}\n\n.btn:hover {\n  opacity: .9;\n}']);
});

test('#191 the head as the proposal: tabs with their counts, the kit\'s line with its components and tokens, Map again', async () => {
  const { html, app } = await kitTab();
  const counts = [...html().matchAll(/<span class="mockups-tab-count" aria-hidden="true">(\d+)<\/span>/g)].map((m) => Number(m[1]));
  assert.deepEqual([counts, html().includes('4 components · 0 tokens'), html().includes('data-testid="mockups-map-again"'), String(app.el('#mockups-project').textContent)],
    [[0, 4], true, true, 'Project One']);
});
