// #189 the Mockups screen (fronts/plan/views/mockups/mockups.js) while the kit's components are mapped: in the
// renderer harness (packages/ui-kit/test/renderer-app-harness.js) with a fake window.api. The live runs reach the
// page as they always do: api.listActiveRuns (runs:active, read when the window loads) and api.onEvent
// (workflow.finished). The contract:
// - the project's kit has tokens and no components and a ui-kit-map run of the project is live: the Gallery and
//   the Kit tab show a large loader (data-testid="mockups-kit-loader": "Loading the kit's components…", the
//   run's elapsed time, Open run) instead of the empty gallery / components list;
// - meanwhile the kit's badge reads "Mapping components" with the token count, not "Kit ready";
// - the run finishes (workflow.finished): the screen refreshes without a reload: no loader, the components,
//   "Kit ready";
// - a failed or cancelled ui-kit-map run: the tokens-only kit with a warning and Retry
//   (data-testid="mockups-kit-retry"), no loader;
// - unchanged: no kit → "Build the visual kit" with its estimate; a kit with components → "Kit ready" and no
//   loader; New mockup stays enabled while the components load.
// The texts are i18n keys of packages/shared/i18n/en.json and pt-BR.json.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadApp, text } = require('@craftorio/ui-kit/test/renderer-app-harness');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const COSTS = { 'build-kit': { model: 'opus', min: 1.5, max: 4 }, 'generate-screen': { model: 'opus', min: 0.4, max: 1.2 } };
const STARTED_MS_AGO = 185000; // 3 min 05 s

const TOKENS_ONLY = {
  tokensCss: ':root {\n  --night: #0b1220;\n  --paper: #f3efe6;\n  --amber: #f5b041;\n}\n',
  componentsCss: '',
  kit: {
    sources: ['src/ui.css'],
    tokens: [{ name: '--night', value: '#0b1220', file: 'src/ui.css' }, { name: '--paper', value: '#f3efe6', file: 'src/ui.css' }, { name: '--amber', value: '#f5b041', file: 'src/ui.css' }],
    components: [],
    inferences: [],
    builtAt: new Date().toISOString(),
  },
};
const MAPPED = {
  ...TOKENS_ONLY,
  componentsCss: '.btn { background: var(--amber); }\n.post-card { background: var(--paper); }\n',
  kit: {
    ...TOKENS_ONLY.kit,
    components: [
      { name: 'Button/primary', class: 'btn', source: 'src/ui.css:1', html: "<a class='btn' href='#'>Go</a>" },
      { name: 'Card/post', class: 'post-card', source: 'src/ui.css:2', html: "<a class='post-card' href='#'>T</a>" },
    ],
    mappedAt: new Date().toISOString(),
  },
};

// a ui-kit-map run of p1 as runs:active lists it (packages/engine/service/areas/runs.js activeRuns)
const kitRun = () => ({
  runId: 'r-kit-189', workflow: 'ui-kit-map', file: 'ui-kit-map.yaml', mock: false, projectId: 'p1',
  startedAt: new Date(Date.now() - STARTED_MS_AGO).toISOString(), status: 'running', waiting: 0, gates: [],
  inputs: { project_path: 'C:/repo', project_id: 'p1', mockup_dir: 'C:/ws/mockups/p1' },
});

// the page on the Mockups screen; `world` is what the fake api answers now (a test changes it, then fires an event)
// (`api`: more fake api methods; the page's timers are kept in `world.intervals` to tick by hand, as the
// harness's own setInterval does nothing)
async function mockups({ kit = TOKENS_ONLY, active = [kitRun()], screens = [], api = {} } = {}) {
  const world = { kit, active, screens, intervals: [] };
  const app = loadApp({
    storage: { 'craftorio.currentProject': 'p1' },
    api: {
      listProjects: async () => [{ id: 'p1', name: 'Project One', repo: 'https://github.com/o/r', folder: 'C:/repo' }],
      getSettings: async () => ({ lastProject: 'p1' }),
      listMockups: async () => JSON.parse(JSON.stringify(world.screens)),
      readMockupKit: async () => (world.kit ? JSON.parse(JSON.stringify(world.kit)) : null),
      listActiveRuns: async () => world.active,
      estimateMockupCost: async (action) => COSTS[action] || COSTS['build-kit'],
      ...api,
    },
  });
  app.sandbox.setInterval = (fn, ms) => { world.intervals.push({ fn, ms }); return world.intervals.length; };
  app.sandbox.clearInterval = () => {};
  await app.boot();
  app.run("showView('mockups')");
  await app.settle(10);
  const body = app.el('#mockups-body');
  const html = () => String(body.innerHTML || '');
  const fire = async (ev) => { for (const fn of app.apiHandlers.onEvent || []) fn(ev); await app.settle(20); };
  const tab = async (id) => { body.onclick({ target: { closest: (sel) => (sel === '[data-mockups-tab]' ? { dataset: { mockupsTab: id } } : null) } }); await app.settle(5); };
  return { app, world, html, fire, tab };
}

const hasLoader = (html) => html.includes('data-testid="mockups-kit-loader"');
// the text of the loader (from its marker on), and of the kit's line
const loaderText = (html) => { const at = html.indexOf('data-testid="mockups-kit-loader"'); return at < 0 ? '' : text(html.slice(html.lastIndexOf('<', at))).slice(0, 400); };
const kitLine = (html) => { const at = html.indexOf('data-testid="mockups-kit"'); return at < 0 ? '' : text(html.slice(html.lastIndexOf('<', at), html.indexOf('</div>', at))); };
const elapsed = /\b3(:0\d|m ?0\ds?| ?min)/; // 3 min 05 s as 3:05, 3m05s or 3 min
const finished = (status) => ({ type: 'workflow.finished', run_id: 'r-kit-189', status, ts: new Date().toISOString() });

// ---- while the components are mapped ------------------------------------------------------------------

test('#189 while the ui-kit-map run maps the components, the Gallery shows the large loader, not the empty gallery', async () => {
  const { html } = await mockups();
  assert.deepEqual([hasLoader(html()), html().includes('No screens yet')], [true, false]);
});

test('#189 the loader says "Loading the kit\'s components…" with the run\'s elapsed time and Open run', async () => {
  const { html } = await mockups();
  const line = loaderText(html());
  assert.deepEqual([/Loading the kit['’]s components(…|\.\.\.)/.test(line), elapsed.test(line), line.includes('Open run')], [true, true, true]);
});

test('#189 the Kit tab shows the same loader instead of the empty components list', async () => {
  const { html, tab } = await mockups();
  await tab('kit');
  assert.deepEqual([hasLoader(html()), /Loading the kit['’]s components/.test(loaderText(html()))], [true, true]);
});

test('#189 while the components are mapped the badge reads "Mapping components" with the token count, not "Kit ready"', async () => {
  const { html } = await mockups();
  const line = kitLine(html());
  assert.deepEqual([line.includes('Mapping components'), line.includes('3 tokens'), line.includes('Kit ready')], [true, true, false]);
});

test('#189 New mockup stays usable while the components load', async () => {
  const { app } = await mockups();
  const btn = app.el('#btn-mockups-new');
  assert.deepEqual([btn.disabled === true, btn.getAttribute('disabled') !== null], [false, false]);
});

// ---- the run ends -------------------------------------------------------------------------------------

test('#189 when the run finishes the screen refreshes without a reload: no loader, the components, "Kit ready"', async () => {
  const { html, world, fire } = await mockups();
  const before = hasLoader(html());
  Object.assign(world, { kit: MAPPED, active: [] });
  await fire(finished('success'));
  const line = kitLine(html());
  assert.deepEqual([before, hasLoader(html()), line.includes('Kit ready'), line.includes('2 components')], [true, false, true, true]);
});

for (const status of ['failed', 'cancelled']) {
  test(`#189 a ${status} ui-kit-map run shows the tokens-only kit with a warning and Retry, not the loader`, async () => {
    const { html, world, fire } = await mockups();
    const before = hasLoader(html());
    world.active = [];
    await fire(finished(status));
    const line = kitLine(html());
    assert.deepEqual([before, hasLoader(html()), html().includes('data-testid="mockups-kit-retry"'), line.includes('Kit ready'), line.includes('3 tokens')], [true, false, true, false, true]);
  });
}

// ---- unchanged ----------------------------------------------------------------------------------------

test('#189 unchanged: without a kit the screen still offers "Build the project\'s UI kit" (#345) with its estimate, no loader', async () => {
  const { html } = await mockups({ kit: null, active: [] });
  const out = text(html());
  assert.deepEqual([hasLoader(html()), out.includes('Build the project\'s UI kit'), out.includes('$1.50'), out.includes('$4.00')], [false, true, true, true]);
});

test('#189 unchanged: a kit with components and no run loads as today, "Kit ready" and no loader', async () => {
  const { html } = await mockups({ kit: MAPPED, active: [] });
  const line = kitLine(html());
  assert.deepEqual([hasLoader(html()), line.includes('Kit ready'), line.includes('2 components')], [false, true, true]);
});

// ---- review round 2: the poll, Tokens only, Try again -------------------------------------------------

// the screen's 1 s timer ticked `n` times (every fourth tick asks the channels again)
async function tick(app, world, n = 4) {
  const timers = world.intervals.filter((x) => x.ms === 1000);
  assert.ok(timers.length, 'the screen keeps a 1 s timer while it waits');
  const fn = timers[timers.length - 1].fn;
  for (let i = 0; i < n; i += 1) fn();
  await app.settle(20);
}
const MARK = '<!--kept-189-->';

test('#189 a poll that finds the same state does not redraw the screen nor clear its error line', async () => {
  const { app, world, html } = await mockups();
  const body = app.el('#mockups-body');
  body.innerHTML = html() + MARK;
  app.el('#mockups-error').textContent = 'Kept error 189';
  await tick(app, world);
  assert.deepEqual([html().includes(MARK), String(app.el('#mockups-error').textContent)], [true, 'Kept error 189']);
});

test('#189 a poll that finds the components mapped redraws the screen: no loader, "Kit ready"', async () => {
  const { app, world, html } = await mockups();
  app.el('#mockups-body').innerHTML = html() + MARK;
  Object.assign(world, { kit: MAPPED, active: [] });
  await tick(app, world);
  assert.deepEqual([html().includes(MARK), hasLoader(html()), kitLine(html()).includes('Kit ready')], [false, false, true]);
});

// the kit's badge: its class and its text
const badgeOf = (html) => {
  const at = html.indexOf('data-testid="mockups-kit-badge"');
  if (at < 0) return { cls: '', label: '' };
  const open = html.lastIndexOf('<', at);
  const tag = html.slice(open, html.indexOf('>', at) + 1);
  return { cls: (tag.match(/class="([^"]*)"/) || [])[1] || '', label: text(html.slice(open, html.indexOf('</span>', at))) };
};

test('#189 a kit with tokens only, no live and no failed run, shows the neutral badge "Tokens only", not "Kit ready"', async () => {
  const { html } = await mockups({ kit: TOKENS_ONLY, active: [] });
  const b = badgeOf(html());
  const line = kitLine(html());
  assert.deepEqual([
    b.label, /\bneutral\b/.test(b.cls), line.includes('Kit ready'), hasLoader(html()),
    html().includes('data-testid="mockups-kit-warning"'), html().includes('data-testid="mockups-kit-retry"'),
  ], ['Tokens only', true, false, false, false, false]);
});

test('#192 two quick clicks on a failed card\'s Try again ask for one designer run only', async () => {
  const calls = [];
  let release;
  const { app, world } = await mockups({
    kit: MAPPED,
    active: [],
    screens: [{ slug: 'home', title: 'Home', designer: { runId: 'r-old', startedAt: new Date().toISOString(), failed: true, inputs: { title: 'Home' } } }],
    api: { retryMockupScreen: (...args) => { calls.push(args); return new Promise((r) => { release = r; }); } },
  });
  assert.ok(world.screens.length);
  const body = app.el('#mockups-body');
  const click = () => body.onclick({ target: { closest: (sel) => (sel === '[data-mockups-retry]' ? { dataset: { mockupsRetry: 'home' } } : null) } });
  click();
  click();
  await app.settle(10);
  const during = calls.length;
  if (release) release({ runId: 'r-new' });
  await app.settle(10);
  assert.deepEqual([during, calls[0]?.[1] ?? null], [1, 'home']);
});

// ---- the texts ----------------------------------------------------------------------------------------

test('#189 the loader and badge texts exist in English and Brazilian Portuguese', () => {
  const values = (lang) => Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'i18n', `${lang}.json`), 'utf8'))).map(String);
  const en = values('en');
  const pt = values('pt-BR');
  assert.deepEqual([
    en.some((v) => /^Loading the kit['’]s components(…|\.\.\.)$/.test(v)),
    en.some((v) => /^Mapping components/.test(v)),
    pt.some((v) => /^Carregando os componentes do kit(…|\.\.\.)$/.test(v)),
  ], [true, true, true]);
});
