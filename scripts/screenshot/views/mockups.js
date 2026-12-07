// Screenshot seed of the Mockups screen (--view mockups, #625): the demo project's mockups in
// <workspace>/mockups/<project id>/, written through the mockups domain (packages/engine/fronts/plan/domains/mockups.js,
// one local git commit each), so the gallery shows real cards:
// - a tokens kit (the app's own palette as the sample project's tokens);
// - four screens: Orders dashboard (two chat turns, so three versions), Customer detail, Checkout
//   from a Discovery card, and a long title that has to be cut with an ellipsis.
// - #835: the kit map's three components (with file:line sources and two inferred gaps), a flow
//   (order-follow-up: the dashboard → Customer detail) and a variant branch (compact-table).
// --mode gallery (default): the kit and the gallery; new: the same with the New mockup dialog open;
// empty: nothing seeded, the empty state with the kit's cost estimate; kit: the Kit tab (#191: the
// catalogue's tree and the overview of fitted samples by kind); kit-detail: one component open (stage and
// inspector); kit-colors: Foundations › Colours; mapping (#189): a tokens-only kit while a live ui-kit-map
// run maps its components (the large loader); drawing (#192): the gallery with one card the designer is
// drawing and one it failed to draw. Compare and variants live in the editor window:
// the @issue-835 scenarios of mockups.feature capture them. #346 editor, editor-linked: the editor window itself
// (Orders dashboard), captured instead of the main window (secondWindow), with the demo documents (EDITOR_MODES).

const path = require('path');

const LONG = 'Returns and refunds review queue for the support team with filters by reason and age';

const TOKENS = [
  { name: '--bg', value: '#0f1218', file: 'src/styles/theme.css', line: 2 },
  { name: '--panel', value: '#161a22', file: 'src/styles/theme.css', line: 3 },
  { name: '--line', value: '#262c38', file: 'src/styles/theme.css', line: 4 },
  { name: '--text', value: '#d7dce5', file: 'src/styles/theme.css', line: 5 },
  { name: '--muted', value: '#8a91a3', file: 'src/styles/theme.css', line: 6 },
  { name: '--accent', value: '#6aa9ff', file: 'src/styles/theme.css', line: 7 },
  { name: '--radius', value: '6px', file: 'src/styles/theme.css', line: 8 },
];

function demoMockups(appDir, root, projectId) {
  const mockups = require(path.join(appDir, 'packages', 'engine', 'fronts', 'plan', 'domains', 'mockups'));
  const MockupModel = require(path.join(appDir, 'packages', 'shared', 'mockup-model'));
  mockups.writeKit(root, projectId, {
    tokensCss: MockupModel.tokensCss(TOKENS),
    componentsCss: '',
    kit: { sources: ['src/styles/theme.css'], tokens: TOKENS, fonts: ['Inter'], components: [], inferences: [] },
  });
  const screen = (title, prompt, source) => mockups.createScreen(root, projectId, { title, html: MockupModel.draftScreen({ title, prompt }), source });
  const orders = screen('Orders dashboard', 'Open, shipped and late orders with an Export button', { kind: 'prompt' });
  for (const message of ['Make the Export button primary', 'Add a filter by status above the table']) {
    const html = mockups.screenHtml(root, projectId, orders.slug).replace('</body>', `<!-- designer: ${message} --></body>`);
    mockups.saveTurn(root, projectId, { slug: orders.slug, html, message });
  }
  const customer = screen('Customer detail', 'The customer header, their last orders and notes', { kind: 'prompt' });
  screen('Checkout', 'Cart summary, address and payment', { kind: 'discovery', card: 'checkout-in-one-page' });
  screen(LONG, 'A queue of return requests', { kind: 'prompt' });
  // #835 the kit map's components (the Kit tab), a flow from the dashboard to the customer, a variant
  mockups.applyKitMap(root, projectId, {
    components_css: COMPONENTS.map((c) => c.css).join('\n'),
    components: COMPONENTS.map(({ name, source, html, kind, description, background }) => ({ name, class: MockupModel.slugify(name), source, html, kind, description, background })),
    background: 'var(--bg)',
    inferences: ['No focus style declared: the kit uses --accent as the focus ring', 'No danger colour: a red token is still to be chosen'],
  });
  const mid = (mockups.screenHtml(root, projectId, orders.slug).match(/data-mid="([^"]+)"/g) || []).pop()?.slice(10, -1);
  if (mid) mockups.saveFlow(root, projectId, { name: 'order-follow-up', links: [{ from: { screen: orders.slug, mid }, to: customer.slug }] });
  mockups.createVariant(root, projectId, { name: 'compact-table' });
  mockups.switchVariant(root, projectId, { name: 'main' });
}

// #191 the kit map's catalogue: kinds from the name's prefix or `kind`, one without either (Other)
const COMPONENTS = [
  { name: 'Button/primary', kind: 'button', description: 'The screen\'s main action, one per screen.', source: 'src/components/Button.jsx:12', html: '<button class="button-primary">Export</button>', css: '.button-primary { background: var(--accent); color: var(--bg); border: 0; border-radius: var(--radius); padding: 6px 12px; font: 600 13px system-ui; }\n.button-primary:hover { filter: brightness(1.1); }\n.button-primary:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }' },
  { name: 'Button/ghost', description: 'A second action beside the main one.', source: 'src/components/Button.jsx:30', html: '<button class="button-ghost">Cancel</button>', css: '.button-ghost { background: transparent; color: var(--text); border: 1px solid var(--line); border-radius: var(--radius); padding: 6px 12px; font: 600 13px system-ui; }\n.button-ghost:hover { border-color: var(--muted); }' },
  { name: 'Badge/status', description: 'An order\'s status in a table or a card.', source: 'src/components/Badge.jsx:5', html: '<span class="badge-status">Shipped</span> <span class="badge-status">Late</span>', css: '.badge-status { border: 1px solid var(--line); color: var(--muted); border-radius: var(--radius); padding: 2px 6px; font: 12px system-ui; }' },
  { name: 'Card/order', description: 'One order in the dashboard\'s list.', source: 'src/components/OrderCard.jsx:8', html: '<article class="card-order"><b>#1042 · Ana Souza</b><span>3 items · R$ 412,90</span><span class="badge-status">Late</span></article>', css: '.card-order { display: grid; gap: 6px; padding: 14px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); color: var(--text); font: 13px system-ui; }\n.card-order span { color: var(--muted); }' },
  { name: 'Form/search', description: 'The search field above a list.', source: 'src/components/Search.jsx:4', html: '<label class="form-search">Search orders<input type="text" placeholder="Order, customer or e-mail"></label>', css: '.form-search { display: grid; gap: 6px; color: var(--text); font: 600 13px system-ui; }\n.form-search input { padding: 8px 10px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--bg); color: var(--text); }\n.form-search input:focus { outline: none; border-color: var(--accent); }\n.form-search input[aria-invalid="true"] { border-color: #e5484d; }' },
  { name: 'Layout/orders-page', description: 'The dashboard page: title, filters and the list.', source: 'src/pages/Orders.jsx:1', html: '<main class="layout-orders"><h1>Orders</h1><p>Open, shipped and late orders.</p><div class="layout-orders-list"><article class="card-order"><b>#1042 · Ana Souza</b><span>3 items</span></article><article class="card-order"><b>#1041 · Bruno Lima</b><span>1 item</span></article><article class="card-order"><b>#1040 · Carla Dias</b><span>5 items</span></article></div></main>', css: '.layout-orders { padding: 32px 48px; background: var(--bg); color: var(--text); font: 14px system-ui; }\n.layout-orders h1 { margin: 0 0 4px; font-size: 26px; }\n.layout-orders p { margin: 0 0 20px; color: var(--muted); }\n.layout-orders-list { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }' },
  { name: 'Data table', source: 'src/components/Table.jsx:21', html: '<table class="data-table"><tr><th>Order</th><th>Status</th></tr><tr><td>#1042</td><td>Late</td></tr></table>', css: '.data-table { border-collapse: collapse; color: var(--text); font: 13px system-ui; } .data-table td, .data-table th { border-bottom: 1px solid var(--line); padding: 4px 8px; }' },
];

// #189 #192 a live run of another machine (events.jsonl and a fresh owner.json heartbeat), as the
// @issue-189/@issue-192 scenarios seed it: simulated, the app starts no ui-kit-map or mockup-generate run
function seedLiveRun(ws, project, workflow, stepId, n) {
  const fs = require('fs');
  const os = require('os');
  const now = Date.now();
  const iso = (minutesAgo) => new Date(now - minutesAgo * 60e3).toISOString();
  const runId = `${iso(2).replace(/[-:]/g, '').replace('T', '-').slice(0, 15)}-5c0e18${n}0`;
  const dir = path.join(ws.runs, runId);
  fs.mkdirSync(dir, { recursive: true });
  const events = [
    { ts: iso(2), type: 'workflow.started', workflow, file: `${workflow}.yaml`, project_id: project.id, mock: false, inputs: { project_path: project.folder || '', project_id: project.id } },
    { ts: iso(2), type: 'step.started', step_id: stepId, step_type: 'agent' },
  ];
  fs.writeFileSync(path.join(dir, 'events.jsonl'), `${events.map((e, i) => JSON.stringify({ seq: i + 1, run_id: runId, ...e })).join('\n')}\n`);
  const owner = { pid: 4242, host: `${os.hostname()}-studio-pc`, role: 'run', started_at: iso(2) };
  const beat = () => { try { fs.writeFileSync(path.join(dir, 'owner.json'), JSON.stringify({ ...owner, heartbeat_at: new Date().toISOString() })); } catch { /* the scratch workspace is gone */ } };
  beat();
  setInterval(beat, 5000).unref?.();
  return { runId, startedAt: iso(2) };
}

// #346 the editor window's modes: editor (Orders dashboard, kit ready, not frozen, no link: the next step freezes
// it, Mais › Vincular a um documento opens the picker, frames Cg and Ch); editor-linked: the same screen linked to
// write-doc's spec at its Orders dashboard screen, at v1 while the screen has three versions (outdated)
const EDITOR_MODES = ['editor', 'editor-linked'];
const EDITOR_SLUG = 'orders-dashboard';

// #346 the project's documents (the Documents seed's items, views/docs.js) in its folder, write-doc's spec with a
// "Screens and mockups" section (two screens naming R1/R2) for the picker; editor-linked links the screen to it
function seedDocuments({ appDir, args, mockups, project, projects, ws }) {
  const fs = require('fs');
  const { execFileSync } = require('child_process');
  const dir = path.join(path.dirname(ws.projects), 'repos', 'demo-app');
  fs.mkdirSync(dir, { recursive: true });
  projects.updateProject(ws.projects, project.id, { folder: dir });
  require('./docs').demoDocs(appDir, dir);
  // a base before #346 (--ref main) has no links domain: its editor shows as it was, without the link's documents
  let links;
  try { links = require(path.join(appDir, 'packages', 'engine', 'fronts', 'plan', 'domains', 'mockup-links')); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; return; }
  // the item's folder carries the day it was made (2026-12-07-write-doc)
  const spec = links.listDocuments(dir).find((d) => d.item.endsWith('write-doc') && d.doc === 'spec');
  if (!spec) return;
  fs.appendFileSync(path.join(dir, spec.file), '\n## Screens and mockups\n\n### Orders dashboard\nThe open, shipped and late orders (R1).\n\n### Customer detail\nOne customer and their orders (R1, R2).\n');
  // HOME is an empty folder here (scripts/screenshot.js): the identity goes with the command
  execFileSync('git', ['-C', dir, '-c', 'user.name=Demo', '-c', 'user.email=demo@example.com', 'commit', '-qam', 'Screens of the spec']);
  if (args.mode !== 'editor-linked') return;
  const link = links.cleanLink({ item: spec.item, doc: 'spec', screen: 'Orders dashboard', reqs: ['R1'], commit: 'seed-v1', version: 1 }, links.listDocuments(dir));
  mockups.setLink(ws.root, project.id, EDITOR_SLUG, link);
}

function seed({ args = {}, appDir, project, projects, ws }) {
  if (args.mode === 'empty') return;
  const mockups = require(path.join(appDir, 'packages', 'engine', 'fronts', 'plan', 'domains', 'mockups'));
  const MockupModel = require(path.join(appDir, 'packages', 'shared', 'mockup-model'));
  if (args.mode === 'mapping') {
    // #189 the machine step's tokens, the components still being mapped by a live ui-kit-map run
    mockups.writeKit(ws.root, project.id, {
      tokensCss: MockupModel.tokensCss(TOKENS),
      componentsCss: '',
      kit: { sources: ['src/styles/theme.css'], tokens: TOKENS, fonts: ['Inter'], components: [], inferences: [] },
    });
    seedLiveRun(ws, project, 'ui-kit-map', 'components', 1);
    return;
  }
  demoMockups(appDir, ws.root, project.id);
  if (EDITOR_MODES.includes(args.mode)) seedDocuments({ appDir, args, mockups, project, projects, ws });
  if (args.mode === 'drawing') {
    // #192 one screen the designer is drawing (a live mockup-generate run) and one it failed to draw
    const run = seedLiveRun(ws, project, 'mockup-generate', 'design', 2);
    const inputs = { prompt: 'Weekly revenue by channel with a date range' };
    mockups.createScreen(ws.root, project.id, { title: 'Revenue report', html: null, source: { kind: 'prompt' }, designer: { ...run, inputs } });
    mockups.createScreen(ws.root, project.id, { title: 'Shipping settings', html: null, source: { kind: 'prompt' }, designer: { runId: '20261130-090000-5c0e1899', startedAt: new Date(Date.now() - 30 * 60e3).toISOString(), inputs, failed: true, error: 'The designer stopped: the model answered no html' } });
  }
}

async function open({ args, click, js, pause, project }) {
  await click('.nav-item[data-view="mockups"]');
  await pause(800);
  // #346 the editor window, captured instead of the main one (secondWindow; --click applies inside it)
  if (EDITOR_MODES.includes(args.mode)) {
    await js(`await api.openMockupEditor(${JSON.stringify(project.id)}, ${JSON.stringify(EDITOR_SLUG)})`);
    return;
  }
  if (args.mode === 'new') {
    await click('[data-testid="mockups-new"]');
    await pause(300);
  }
  if (['kit', 'kit-detail', 'kit-colors'].includes(args.mode)) {
    await click('[data-testid="mockups-kit-tab"]');
    await pause(1200);
  }
  if (args.mode === 'kit-detail') {
    await click('[data-kit-sel="comp:Card/order"].mk-card-open');
    await pause(1200);
  }
  if (args.mode === 'kit-colors') {
    await click('[data-kit-sel="tok:colors"]');
    await pause(500);
  }
}

module.exports = {
  modes: ['gallery', 'new', 'empty', 'kit', 'kit-detail', 'kit-colors', 'mapping', 'drawing', ...EDITOR_MODES],
  open,
  secondWindow: (args) => EDITOR_MODES.includes(args.mode),
  seed,
};
