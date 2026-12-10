// #192 a screen being drawn by the designer, in the renderer harness (packages/ui-kit/test/renderer-app-harness.js)
// with a fake window.api: the editor window (fronts/plan/views/mockups/mockup-editor.js, index.html?window=mockup)
// and the gallery card (fronts/plan/views/mockups/mockups.js). The screen's drawing state is mockups:list's item
// `designer` ({ runId, startedAt } while drawn, { runId, failed: true } after a failed or cancelled run). The
// contract:
// - editor, a screen being drawn (no versions yet): a large loader (data-testid="mockup-designer-loader": "The
//   designer is drawing <title>…", the elapsed time, the generate-screen estimate $0.40–$1.20, Open run) instead
//   of the canvas; the chat's Send disabled with the reason (data-testid="mockup-chat-disabled-reason");
// - the run ends (workflow.finished) and the screen has its first version: no loader, the canvas on the screen;
// - a failed screen: no loader, Try again;
// - unchanged: a screen with versions shows the canvas (a chat turn's run keeps the current version shown);
// - gallery card: being drawn → spinner and "Drawing…" with the elapsed time (data-testid="mockup-card-drawing")
//   in place of the initial; failed → "Failed" with Try again (data-testid="mockup-card-failed"); others
//   unchanged (the initial).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const STARTED_MS_AGO = 185000; // 3 min 05 s
const drawing = () => ({ runId: 'r-192', startedAt: new Date(Date.now() - STARTED_MS_AGO).toISOString() });
const VERSION = { commit: 'c41e2a9aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', message: 'home: Generate Home', date: new Date().toISOString() };
const PROJECTS = async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }];
const elapsed = /\b3(:0\d|m ?0\ds?| ?min)/; // 3 min 05 s as 3:05, 3m05s or 3 min

// every fake element's markup and text, with whether it is hidden
const nodes = (app) => [...app.elements.values(), ...app.created];
const isHidden = (el) => !!el.hidden || el.classList?.contains?.('hidden');
const shownMarkup = (app) => nodes(app).filter((el) => !isHidden(el)).map((el) => `${String(el.innerHTML || '')}\n${String(el.textContent || '')}`).join('\n');
const loaderShown = (app) => /The designer is drawing Home/.test(text(shownMarkup(app)));
const loaderText = (app) => {
  const html = shownMarkup(app);
  const at = html.indexOf('data-testid="mockup-designer-loader"');
  return at < 0 ? '' : text(html.slice(html.lastIndexOf('<', at))).slice(0, 500);
};

// the editor window on screen `home`; `world` is what the fake api answers now
// (`api`: more fake api methods)
async function editor({ designer = drawing(), versions = [], api = {} } = {}) {
  const world = { designer, versions };
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: PROJECTS,
      getSettings: async () => ({ lastProject: 'p1' }),
      listMockups: async () => [{ slug: 'home', title: 'Home', source: { kind: 'prompt' }, components: 'static-kit', createdAt: new Date().toISOString(), ...(world.designer ? { designer: world.designer } : {}) }],
      listMockupVersions: async () => world.versions,
      readMockupChat: async () => [],
      estimateMockupCost: async () => ({ model: 'opus', min: 0.4, max: 1.2 }),
      ...api,
    },
  });
  app.sandbox.location.search = '?window=mockup&project=p1&slug=home';
  await app.boot();
  await app.settle(10);
  const fire = async (ev) => { for (const fn of app.apiHandlers.onEvent || []) fn(ev); await app.settle(20); };
  return { app, world, fire };
}

const sendDisabled = (app) => app.el('[data-testid="agent-chat-send"]').disabled === true;
const canvasSrc = (app) => String(app.el('#mockup-canvas').src || '');

// ---- the editor while the first version is drawn ---------------------------------------------------------

test('#192 the editor of a screen being drawn shows the large loader "The designer is drawing Home…"', async () => {
  const { app } = await editor();
  assert.deepEqual([loaderText(app) !== '', /The designer is drawing Home(…|\.\.\.)/.test(loaderText(app))], [true, true]);
});

test('#192 the loader shows the elapsed time, the estimate and a way to open the run', async () => {
  const { app } = await editor();
  const line = loaderText(app);
  assert.deepEqual([elapsed.test(line), line.includes('$0.40'), line.includes('$1.20'), line.includes('Open run')], [true, true, true, true]);
});

test('#192 while the first version is drawn the canvas is not loaded and the chat is disabled with its reason', async () => {
  const { app } = await editor();
  const canvas = app.el('#mockup-canvas');
  const off = isHidden(canvas) || !canvasSrc(app).includes('/screens/home/');
  assert.deepEqual([off, sendDisabled(app), shownMarkup(app).includes('data-testid="mockup-chat-disabled-reason"')], [true, true, true]);
});

test('#192 when the run\'s html arrives the loader goes and the canvas shows the first version', async () => {
  const { app, world, fire } = await editor();
  const before = loaderShown(app);
  Object.assign(world, { designer: null, versions: [VERSION] });
  await fire({ type: 'workflow.finished', run_id: 'r-192', status: 'success', ts: new Date().toISOString() });
  assert.deepEqual([before, loaderShown(app), isHidden(app.el('#mockup-canvas')), canvasSrc(app).startsWith('mockup://p1/screens/home/index.html'), sendDisabled(app)],
    [true, false, false, true, false]);
});

test('#192 a screen whose designer run failed shows Try again, not the loader nor a placeholder canvas', async () => {
  const { app } = await editor({ designer: { runId: 'r-192', failed: true } });
  const shown = text(shownMarkup(app));
  assert.deepEqual([loaderShown(app), shown.includes('Try again'), canvasSrc(app).includes('/screens/home/') && !isHidden(app.el('#mockup-canvas'))], [false, true, false]);
});

test('#192 unchanged: a screen with versions shows its canvas, no loader, the chat free', async () => {
  const { app } = await editor({ designer: null, versions: [VERSION] });
  assert.deepEqual([loaderShown(app), canvasSrc(app).startsWith('mockup://p1/screens/home/index.html'), sendDisabled(app)], [false, true, false]);
});

test('#192 two quick clicks on the editor\'s Try again ask for one designer run only', async () => {
  const calls = [];
  let release;
  const { app } = await editor({
    designer: { runId: 'r-192', failed: true, inputs: { title: 'Home' } },
    api: { retryMockupScreen: (...args) => { calls.push(args); return new Promise((r) => { release = r; }); } },
  });
  const click = () => app.click('[data-testid="mockup-designer-retry"]', { dataset: { mockupRetry: '' }, within: ['#mockup-editor-root'] });
  await Promise.all([click(), click()]);
  await app.settle(10);
  const during = calls.length;
  if (release) release({ runId: 'r-192-2' });
  await app.settle(10);
  assert.deepEqual([during, calls[0]?.[1] ?? null], [1, 'home']);
});

// ---- the gallery card ---------------------------------------------------------------------------------

async function gallery() {
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: PROJECTS,
      getSettings: async () => ({ lastProject: 'p1' }),
      listMockups: async () => [
        { slug: 'home', title: 'Home', designer: drawing() },
        { slug: 'orders', title: 'Orders' },
        { slug: 'settings', title: 'Settings', designer: { runId: 'r-9', failed: true } },
      ],
      readMockupKit: async () => null,
    },
  });
  await app.boot();
  app.run("showView('mockups')");
  await app.settle(10);
  const html = String(app.el('#mockups-body').innerHTML || '');
  // one card's markup by its slug
  const card = (slug) => html.split('data-testid="mockups-card"').slice(1).find((c) => c.includes(`data-slug="${slug}"`)) || '';
  return { card };
}

const initialOf = (cardHtml) => (/class="mockups-thumb"[^>]*>([^<]*)</.exec(cardHtml)?.[1] || '').trim();

test('#192 the gallery card of a screen being drawn shows "Drawing…" with the elapsed time instead of its initial', async () => {
  const { card } = await gallery();
  const home = card('home');
  assert.deepEqual([home.includes('data-testid="mockup-card-drawing"'), /Drawing(…|\.\.\.)/.test(text(home)), elapsed.test(text(home)), initialOf(home) === 'H'],
    [true, true, true, false]);
});

test('#192 the gallery card of a failed screen says "Failed" with Try again', async () => {
  const { card } = await gallery();
  const settings = card('settings');
  assert.deepEqual([settings.includes('data-testid="mockup-card-failed"'), text(settings).includes('Failed'), text(settings).includes('Try again')], [true, true, true]);
});

test('#192 unchanged: the card of a drawn screen keeps its initial', async () => {
  const { card } = await gallery();
  const orders = card('orders');
  assert.deepEqual([initialOf(orders), orders.includes('data-testid="mockup-card-drawing"')], ['O', false]);
});
