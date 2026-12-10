// #136: the Roadmap stage's ⋮ menu starts with "Open run" ("Abrir execução"), the same action as the
// "Open run" chip of the item's open card: one entry per item of the stage with a run (the item's
// issue number and short title in the entry when there are several, the one waiting for the owner or
// running first), then a divider, then the menu as before. A stage with no run shows no such entry.
// Acceptance tests written before the code.
//
// Harness: the one of test/renderer-roadmap-stage-menu-748.test.js (backlog-roadmap.js whole in a vm
// sandbox on packages/ui-kit/test/mini-dom.js, wired as backlog.js wires the Roadmap), plus backlog.js's
// own click handler for any [data-run] in #bl-list (backlog.js ~1574 → openRun: window.showRun(run,
// { workflow })), the one the card's chip goes through. window.showRun is the boundary: it records
// the runs opened, whichever path (a [data-run] entry or BacklogRoadmap.onClick) opens them.
//
// Assumed (chosen here):
// - the new entries are role="menuitem" entries of the shared menu, with data-testid="roadmap-stage-open-run";
// - one run: the label is exactly "Open run" / "Abrir execução"; several: "Open run · #<n> <title>";
// - "waiting for the owner" is an item with `waiting: true` and its run at a gate (`run.gate`).
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');
const { createDom, textOf } = require('@craftorio/ui-kit/test/mini-dom');
const H = require('../roadmap-status-helpers');

const I18nOf = () => require('@craftorio/shared/i18n.js');
const view = { showAll: true, since: 'total' };
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async (n = 6) => { for (let i = 0; i < n; i++) await tick(); };

function loadPage(data) {
  const rl = H.loadRunList({ now: H.NOW });
  const calls = { render: 0, shown: [] };
  const sandbox = {
    console,
    esc: H.esc,
    state: { runs: new Map(), runMeta: new Map() },
    errMsg: (e) => String(e?.message || e),
    simulationMode: () => false,
    confirmDialog: async () => false,
    keptWorkDialog: async () => null,
    choiceDialog: async () => null,
    fmtDur: (ms) => (ms == null ? 'unknown' : `${Math.round(ms / 1000)}s`),
    robotAvatar: (...a) => rl.robotAvatar(...a),
    displayName: H.displayName,
    agentLabel: H.agentLabel,
    PERSON_SVG: rl.PERSON,
    ENGINE_SVG: rl.ENGINE,
    progressChip: (...a) => rl.progressChip(...a),
    ChainModel: { chainBadgesHtml: () => '' },
    scheduleRender: () => {},
    markdownHtml: (s) => H.esc(s),
    placePopover: () => {},
    requestAnimationFrame: (f) => setTimeout(f, 0),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    api: {
      listWorkflows: async () => [],
      saveRoadmap: async (projectId, stages) => ({ roadmap: { state: 'planned', stages }, issues: [] }),
      startRoadmap: async () => ({ roadmap: { state: 'running', stages: [] } }),
      roadmapItem: async () => ({ roadmap: { state: 'planned', stages: [] } }),
      setRoadmapLive: async () => ({ roadmap: { state: 'running', stages: [] } }),
      archiveIssues: async () => ({}),
      clearRoadmap: async () => ({}),
      pauseRoadmap: async () => ({ roadmap: { state: 'paused', stages: [] }, issues: [] }),
    },
  };
  sandbox.setTimeout = setTimeout;
  sandbox.clearTimeout = clearTimeout;
  sandbox.setInterval = () => 0;
  sandbox.clearInterval = () => {};
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  // the boundary: the Run screen (primitives only, copied into this realm)
  sandbox.showRun = (runId, opts) => { calls.shown.push({ runId: String(runId), workflow: opts?.workflow == null ? '' : String(opts.workflow) }); };
  vm.createContext(withI18n(sandbox));
  H.installClock(sandbox, H.NOW);
  H.evalStatusPill(sandbox);
  vm.runInContext(H.read('..', '..', '..', 'packages', 'shared', 'run-progress-model.js'), sandbox);
  vm.runInContext(H.read('..', '..', '..', 'packages', 'shared', 'default-workflow.js'), sandbox);
  vm.runInContext(H.read('..', '..', '..', 'packages', 'shared', 'roadmap-model.js'), sandbox);
  vm.runInContext(H.read('..', '..', '..', 'packages', 'shared', 'run-inputs.js'), sandbox);
  vm.runInContext(H.read('workflow-inputs.js'), sandbox);
  if (H.exists('estimates.js')) vm.runInContext(H.read('estimates.js'), sandbox);
  if (H.exists('menu.js')) vm.runInContext(H.read('menu.js'), sandbox, { filename: 'menu.js' });
  vm.runInContext(H.read('views', 'backlog', 'backlog-roadmap-meters.js'), sandbox);
  vm.runInContext(H.read('views', 'backlog', 'backlog-roadmap.js'), sandbox);
  const R = sandbox.BacklogRoadmap;
  const doc = dom.document;
  const ctx = {
    projectId: 'p1',
    setData: (d) => { if (d?.roadmap) data.roadmap = d.roadmap; },
    setError() {},
    setShowAll() {},
    setSince() {},
    render: () => { calls.render += 1; doc.querySelector('#bl-list').innerHTML = R.html(data, () => {}, view); },
  };
  doc.body.innerHTML = `<div id="elsewhere-box"><button type="button" id="elsewhere">elsewhere</button></div><div id="bl-list">${R.html(data, () => {}, view)}</div>`;
  // backlog.js's wiring of the Roadmap (~1486-1533) and its click on any [data-run] (~1574, openRun)
  let pending = Promise.resolve();
  const list = doc.querySelector('#bl-list');
  list.addEventListener('click', (e) => {
    const run = e.target.closest('[data-run]');
    if (run) sandbox.showRun(run.dataset.run, { workflow: run.dataset.workflow });
  });
  list.addEventListener('click', (e) => { pending = R.onClick(e, ctx, data); });
  doc.addEventListener('keydown', (e) => R.onKeyDown(e, ctx));
  doc.addEventListener('click', (e) => { if (e.target.isConnected && !e.target.closest('#bl-list') && R.closeMenu()) ctx.render(); });
  const done = async () => { await pending; await settle(); };
  return { R, sandbox, doc, dom, ctx, calls, data, done };
}

const it = (id, status, n, extra = {}) => H.item(id, status, n, `Issue ${n}`, { origin: H.iso(H.NOW - H.HOUR), runId: status === 'planned' ? null : `run-${id}`, runs: [], error: null, ...extra });
const waitingIt = (id, n) => it(id, 'running', n, { waiting: true, gate: 'review', run: H.run({ waiting: true, gate: 'review' }) });
const stage = (id, items, extra = {}) => ({ id, name: '', note: '', items, ...extra });
const roadmap = (state, stages) => ({ roadmap: { state, stages, updatedAt: null }, issues: [] });
const three = (middle, state = 'running') => roadmap(state, [
  stage('st1', [it('a', 'done', 1)]),
  middle,
  stage('st3', [it('z', 'planned', 9)]),
]);

const hiddenEl = (el) => { for (let e = el; e && e.getAttribute; e = e.parentNode) if (e.hidden || e.hasAttribute('hidden') || e.classList.contains('hidden') || e.style?.display === 'none') return true; return false; };
const openMenus = (doc) => [...doc.querySelectorAll('[role="menu"]')].filter((m) => m.isConnected && !hiddenEl(m));
const stageButton = (doc, s) => doc.querySelector(`#bl-list [data-testid="roadmap-stage"][data-stage="${s}"] [data-testid="roadmap-stage-menu"]`);
const labelOf = (el) => textOf(el.querySelector('.ui-menu-label') || el).replace(/^[^\p{L}]+/u, '').replace(/\s+/g, ' ').trim();
const rows = (menu) => [...menu.querySelectorAll('[role="menuitem"], [role="separator"]')].map((el) => (el.getAttribute('role') === 'separator' ? '|' : labelOf(el)));
const openRunEntries = (menu) => [...menu.querySelectorAll('[role="menuitem"]')].filter((el) => /^(Open run|Abrir execução)/.test(labelOf(el)));

async function openStageMenu(page, s) {
  stageButton(page.doc, s).click();
  await page.done();
  const menus = openMenus(page.doc);
  assert.equal(menus.length, 1, 'one menu open');
  return menus[0];
}
const opened = (page) => [...new Set(page.calls.shown.map((x) => x.runId))];

// ---------- one run ----------

test('#136 a stage with one run: its menu starts with "Open run", then a divider, then the menu as before (English)', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'running', 2), it('c', 'planned', 3)])));
  const menu = await openStageMenu(page, 1);
  const r = rows(menu);
  assert.deepEqual(r.slice(0, 3), ['Open run', '|', 'Disable'], r.join(', '));
  assert.equal(openRunEntries(menu).length, 1);
  assert.equal(menu.querySelectorAll('[data-testid="roadmap-stage-open-run"]').length, 1);
  const entry = menu.querySelector('[role="menuitem"]');
  assert.equal(entry.getAttribute('data-testid'), 'roadmap-stage-open-run');
  assert.notEqual(entry.getAttribute('aria-disabled'), 'true');
  assert.ok((entry.getAttribute('title') || '').trim().length > 0, 'the entry has a tooltip');
});

test('#136 a stage with one run in Brazilian Portuguese: its first entry is "Abrir execução"', async (t) => {
  t.after(() => I18nOf().setLanguage('en'));
  I18nOf().setLanguage('pt-BR');
  const page = loadPage(three(stage('st2', [it('b', 'running', 2)])));
  const menu = await openStageMenu(page, 1);
  const r = rows(menu);
  assert.deepEqual(r.slice(0, 3), ['Abrir execução', '|', 'Desativar'], r.join(', '));
});

test('#136 a click on "Open run" opens that item\'s run, as the card\'s chip does, and closes the menu', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'running', 2), it('c', 'planned', 3)])));
  const menu = await openStageMenu(page, 1);
  openRunEntries(menu)[0].click();
  await page.done();
  assert.deepEqual(opened(page), ['run-b']);
  assert.equal(page.calls.shown.at(-1).workflow, 'Software development, local hero', 'the same workflow the chip passes (its data-workflow)');
  assert.equal(openMenus(page.doc).length, 0, 'the menu is closed');
});

test('#136 the menu\'s "Open run" opens the same run as the row\'s "Open run" chip', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'running', 2)])));
  // the chip of the menu's own stage (stage 1 also has a run: its chip comes first in the page)
  const chip = page.doc.querySelector('#bl-list [data-testid="roadmap-stage"][data-stage="1"] [data-testid="run-chip"]');
  assert.equal(chip === null, false, 'the harness: the stage\'s row draws its chip');
  const chipRun = String(chip.getAttribute('data-run'));
  const chipWorkflow = String(chip.getAttribute('data-workflow') || '');
  const menu = await openStageMenu(page, 1);
  openRunEntries(menu)[0].click();
  await page.done();
  assert.deepEqual(page.calls.shown.map((x) => [x.runId, x.workflow]).at(-1), [chipRun, chipWorkflow]);
});

// ---------- keyboard and focus ----------

test('#136 the "Open run" entry takes the focus when the menu opens; Escape gives it back to the ⋮', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'running', 2)])));
  const menu = await openStageMenu(page, 1);
  assert.equal(menu.contains(page.doc.activeElement), true, 'the focus is in the menu');
  assert.equal(page.doc.activeElement.getAttribute('data-testid'), 'roadmap-stage-open-run');
  page.dom.keydown(page.doc.activeElement, 'Escape');
  await page.done();
  assert.equal(openMenus(page.doc).length, 0);
  assert.equal(page.doc.activeElement.getAttribute('data-testid'), 'roadmap-stage-menu');
  assert.equal(page.calls.shown.length, 0, 'Escape opens nothing');
});

// ---------- several runs ----------

test('#136 two runs: one entry each, named with the issue number and title, the one waiting for the owner first', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'failed', 2), waitingIt('c', 3), it('d', 'planned', 4)])));
  const menu = await openStageMenu(page, 1);
  const labels = openRunEntries(menu).map(labelOf);
  assert.equal(labels.length, 2, labels.join(', '));
  assert.match(labels[0], /^Open run · #3 Issue 3$/);
  assert.match(labels[1], /^Open run · #2 Issue 2$/);
  const r = rows(menu);
  assert.deepEqual(r.slice(2, 4), ['|', 'Disable'], 'the divider after the Open run entries, then the menu as before');
  assert.equal(menu.querySelectorAll('[data-testid="roadmap-stage-open-run"]').length, 2);
});

test('#136 two runs: the running one comes before a finished one', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'done', 2), it('c', 'running', 3)])));
  const menu = await openStageMenu(page, 1);
  const labels = openRunEntries(menu).map(labelOf);
  assert.deepEqual(labels.map((l) => (l.match(/#(\d+)/) || [])[1]), ['3', '2'], labels.join(', '));
});

test('#136 two runs in Brazilian Portuguese: "Abrir execução · #3 Issue 3"', async (t) => {
  t.after(() => I18nOf().setLanguage('en'));
  I18nOf().setLanguage('pt-BR');
  const page = loadPage(three(stage('st2', [it('b', 'failed', 2), waitingIt('c', 3)])));
  const menu = await openStageMenu(page, 1);
  const labels = openRunEntries(menu).map(labelOf);
  assert.deepEqual(labels, ['Abrir execução · #3 Issue 3', 'Abrir execução · #2 Issue 2']);
});

test('#136 two runs: each entry opens its own run, and the menu closes', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'failed', 2), waitingIt('c', 3)])));
  let menu = await openStageMenu(page, 1);
  openRunEntries(menu)[1].click();
  await page.done();
  assert.deepEqual(opened(page), ['run-b']);
  assert.equal(openMenus(page.doc).length, 0);
  page.calls.shown.length = 0;
  menu = await openStageMenu(page, 1);
  openRunEntries(menu)[0].click();
  await page.done();
  assert.deepEqual(opened(page), ['run-c']);
});

// ---------- no run ----------

test('#136 a stage whose items have no run: no "Open run" entry, not even disabled; the menu starts as today', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'planned', 2), it('c', 'planned', 3)]), 'planned'));
  const menu = await openStageMenu(page, 1);
  assert.equal(openRunEntries(menu).length, 0);
  assert.equal(menu.querySelectorAll('[data-testid="roadmap-stage-open-run"]').length, 0);
  assert.equal(rows(menu)[0], 'Disable');
  assert.equal(page.doc.activeElement.getAttribute('data-testid'), 'roadmap-stage-toggle', 'the first entry (Disable) has the focus');
});

test('#136 a disabled stage with no run: its menu starts with Enable, no "Abrir execução" in Brazilian Portuguese', async (t) => {
  t.after(() => I18nOf().setLanguage('en'));
  I18nOf().setLanguage('pt-BR');
  const page = loadPage(three(stage('st2', [it('b', 'planned', 2)], { disabled: true }), 'planned'));
  const menu = await openStageMenu(page, 1);
  assert.equal(openRunEntries(menu).length, 0);
  assert.equal(rows(menu)[0], 'Ativar');
});

// ---------- several runs: secondary cases (review round) ----------

test('#136 several runs: an item with several issues is named by its numbers ("Open run · #2, #3")', async () => {
  const multi = it('b', 'failed', 2, { issues: [H.ref(2, 'First part'), H.ref(3, 'Second part')] });
  const page = loadPage(three(stage('st2', [waitingIt('c', 4), multi])));
  const menu = await openStageMenu(page, 1);
  assert.deepEqual(openRunEntries(menu).map(labelOf), ['Open run · #4 Issue 4', 'Open run · #2, #3']);
});

test('#136 several runs: a long issue title is shortened with an ellipsis', async () => {
  const title = 'A very long issue title that goes well past what a menu entry can show';
  const long = it('b', 'failed', 2, { issues: [H.ref(2, title)] });
  const page = loadPage(three(stage('st2', [long, it('c', 'done', 3)])));
  const menu = await openStageMenu(page, 1);
  const label = openRunEntries(menu).map(labelOf).find((l) => l.includes('#2')) || '';
  assert.match(label, /^Open run · #2 A very long issue title/);
  assert.equal(label.endsWith('…'), true, label);
  assert.equal(label.includes(title), false, 'not the whole title');
});

test('#136 several runs: the waiting one first, then the others in the stage\'s order', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'failed', 2), it('c', 'done', 3), waitingIt('d', 4), it('e', 'planned', 5)])));
  const menu = await openStageMenu(page, 1);
  const order = openRunEntries(menu).map((el) => (labelOf(el).match(/#(\d+)/) || [])[1]);
  assert.deepEqual(order, ['4', '2', '3']);
});

test('#136 several runs: an item waiting for its merge (waiting_merge, waiting) comes first', async () => {
  const merge = it('c', 'waiting_merge', 3, { waiting: true });
  const page = loadPage(three(stage('st2', [it('b', 'running', 2), merge])));
  const menu = await openStageMenu(page, 1);
  const order = openRunEntries(menu).map((el) => (labelOf(el).match(/#(\d+)/) || [])[1]);
  assert.deepEqual(order, ['3', '2']);
});

test('#136 a redraw with the menu open keeps its "Open run" entries first', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'failed', 2), waitingIt('c', 3)])));
  await openStageMenu(page, 1);
  page.ctx.render();
  await page.done();
  const menus = openMenus(page.doc);
  assert.equal(menus.length, 1, 'the menu is still open after the redraw');
  const r = rows(menus[0]);
  assert.deepEqual(r.slice(0, 4), ['Open run · #3 Issue 3', 'Open run · #2 Issue 2', '|', 'Disable'], r.join(', '));
});
