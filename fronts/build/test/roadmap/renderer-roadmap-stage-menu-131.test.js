// #131: the Roadmap's ⋮ menus are placed in the window (position: fixed): below their button, above it when there is
// no room, never under the app's header (index.html's <header class="topbar">) nor past the window's bottom; when
// neither side fits, the larger side with the menu's own scroll (an inline max-height), its first entry visible. The
// keyboard, the outside click and the close without a redraw (#748) stay; a scroll of the page closes the open stage
// menu (a fixed menu would no longer follow its button). The "Disabled" badge of a stage becomes a button that turns
// the stage on (the menu's Enable: saved at once, Undo in its toast). pt-BR: "Release após esta etapa".
// Acceptance tests written before the code.
//
// Harness: the one of test/renderer-roadmap-stage-menu-748.test.js (backlog-roadmap.js whole in a vm sandbox on
// packages/ui-kit/test/mini-dom.js, packages/ui-kit/menu.js loaded before it, wired as backlog.js wires the Roadmap,
// ctx.render redrawing #bl-list then calling BacklogRoadmap.mounted as backlog.js's render does), plus a fake layout:
// mini-dom has none, so getBoundingClientRect / getClientRects answer from a small table: the window is 1000x600
// (window.innerWidth/innerHeight and documentElement.clientWidth/clientHeight), the app's header (header.topbar)
// spans 0-48, a ⋮ button (and its wrap) is where the test puts it, a menu (role="menu") is 28px per entry and 9px
// per divider tall, 220px wide, at the place its inline style says (top, or bottom from the window's bottom), shrunk
// to its inline max-height. run-list.js's placePopover is the real one (cut from its source) when it is there.
// Only the IPC boundary (window.api), the toast (window.showToast) and the dialogs are fakes.
//
// Assumed (chosen here):
// - the placed menu's inline style says `position: fixed` and its `top` (or `bottom`) and, when it does not fit,
//   its `max-height` in px (style properties, setProperty, cssText or the style attribute: all read);
// - the app's header is found as `header.topbar` (its getBoundingClientRect().bottom);
// - the badge keeps data-testid="roadmap-stage-disabled"; its accessible name is "Ativar a etapa N" (pt-BR, the
//   issue's words) / "Enable stage N" (English, after "Enabled stage {stage}"); its tooltip is its `title`, as today.
// Not testable here: the badge's look on hover / focus ("Desativada · Ativar" and the power icon: CSS), real scroll
// containers and real layout.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox.js');
const { createDom, textOf } = require('@craftorio/ui-kit/test/mini-dom');
const H = require('../roadmap-status-helpers');

const view = { showAll: true, since: 'total' };
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async (n = 8) => { for (let i = 0; i < n; i++) await tick(); };

const WIN = { width: 1000, height: 600 };
const HEADER_BOTTOM = 48;
const ENTRY_H = 28;
const SEP_H = 9;
const MENU_W = 220;

// ---------- reading an inline style, however it was written ----------
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
function styleDecl(text) {
  const out = {};
  for (const part of String(text || '').split(';')) {
    const i = part.indexOf(':');
    if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
  }
  return out;
}
function styleOf(el, camel) {
  const k = kebab(camel);
  const s = el.style || {};
  for (const v of [s[camel], s[k], styleDecl(s.cssText)[k], styleDecl(el.getAttribute('style'))[k]]) {
    if (v != null && String(v) !== '') return String(v);
  }
  return '';
}
const px = (v) => { const m = /^(-?\d+(?:\.\d+)?)px$/.exec(String(v).trim()); return m ? Number(m[1]) : null; };

// ---------- the fake layout ----------
function naturalHeight(menu) {
  return menu.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"]').length * ENTRY_H + menu.querySelectorAll('[role="separator"]').length * SEP_H;
}
function menuBox(menu, layout) {
  const nat = naturalHeight(menu);
  const max = px(styleOf(menu, 'maxHeight'));
  const height = max == null ? nat : Math.min(nat, max);
  const top = px(styleOf(menu, 'top'));
  const bottom = px(styleOf(menu, 'bottom'));
  const fixed = styleOf(menu, 'position') === 'fixed';
  let y;
  if (fixed && top != null) y = top;
  else if (fixed && bottom != null) y = WIN.height - bottom - height;
  else y = menu.classList.contains('up') ? layout.button.top - height : layout.button.bottom; // absolute, next to its button
  const left = fixed && px(styleOf(menu, 'left')) != null ? px(styleOf(menu, 'left')) : layout.button.left;
  return { top: y, bottom: y + height, left, right: left + MENU_W, width: MENU_W, height, x: left, y };
}
const rect = (top, bottom, left = 500, right = 524) => ({ top, bottom, left, right, width: right - left, height: bottom - top, x: left, y: top });

function installLayout(dom, sandbox, layout) {
  const E = dom.classes.Element.prototype;
  const shown = (el) => { for (let e = el; e && e.getAttribute; e = e.parentNode) if (e.hidden || e.hasAttribute('hidden')) return false; return el.isConnected !== false; };
  E.getBoundingClientRect = function () {
    if (this.matches('[role="menu"]')) return menuBox(this, layout);
    if (this.matches('header.topbar')) return rect(0, HEADER_BOTTOM, 0, WIN.width);
    if (this.matches('[data-rm-stage-menu], [data-rm-menu], .rm-stage-menu-wrap, .rm-menu-wrap')) {
      const b = layout.button;
      return rect(b.top, b.bottom, b.left, b.left + 24);
    }
    if (this.matches('#bl-list, #view-backlog')) return rect(HEADER_BOTTOM, WIN.height, 0, WIN.width);
    return rect(0, 0, 0, 0);
  };
  E.getClientRects = function () { return shown(this) ? [this.getBoundingClientRect()] : []; };
  // a menu's own metrics: its content's height and what it shows of it
  for (const [prop, of] of [['scrollHeight', (el) => naturalHeight(el)], ['offsetHeight', (el) => menuBox(el, layout).height], ['clientHeight', (el) => menuBox(el, layout).height], ['offsetWidth', () => MENU_W], ['clientWidth', () => MENU_W]]) {
    const base = Object.getOwnPropertyDescriptor(E, prop);
    Object.defineProperty(E, prop, {
      get() {
        if (this === dom.document.documentElement) return prop === 'clientHeight' ? WIN.height : prop === 'clientWidth' ? WIN.width : base.get.call(this);
        if (this.matches?.('[role="menu"]')) return of(this);
        return base.get.call(this);
      },
      set(v) { base.set.call(this, v); },
      configurable: true,
    });
  }
  Object.assign(sandbox, { innerWidth: WIN.width, innerHeight: WIN.height, outerWidth: WIN.width, outerHeight: WIN.height, scrollX: 0, scrollY: 0 });
}

// run-list.js's placePopover, the real one, when its source still has it (the page's global in the app)
function realPlacePopover(sandbox) {
  let src = '';
  try { src = H.read('run-list.js'); } catch { return; }
  const m = /const POP_EDGE[^\n]*\n(function placePopover[\s\S]*?\n\}\n)/.exec(src);
  if (m) vm.runInContext(`const POP_EDGE = 6;\n${m[1]}\nthis.placePopover = placePopover;`, sandbox);
}

function loadPage(data, { button = { top: 100, bottom: 124, left: 500 } } = {}) {
  const rl = H.loadRunList({ now: H.NOW });
  const calls = { render: 0, confirm: [], save: [], toast: [], undo: [], errors: [] };
  const original = JSON.parse(JSON.stringify(data.roadmap));
  const sandbox = {
    console,
    esc: H.esc,
    state: { runs: new Map(), runMeta: new Map() },
    errMsg: (e) => String(e?.message || e),
    simulationMode: () => false,
    confirmDialog: async (...a) => { calls.confirm.push(a.map((x) => String(x ?? '')).join(' ‖ ')); return true; },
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
    requestAnimationFrame: (f) => setTimeout(f, 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    showToast: (title, detail, a, b, opts) => { calls.toast.push({ title: String(title ?? ''), detail: String(detail ?? ''), label: String(opts?.action?.label ?? ''), run: opts?.action?.run || null }); },
    api: {
      listWorkflows: async () => [],
      saveRoadmap: async (projectId, stages, label) => {
        const list = Array.from(stages).filter((s) => s.kind !== 'release');
        calls.save.push({
          projectId: String(projectId),
          stages: Array.from(list, (s) => String(s.id)),
          disabled: Array.from(list, (s) => !!s.disabled),
          label: label == null ? null : String(label),
        });
        return { roadmap: { state: original.state, stages: JSON.parse(JSON.stringify(Array.from(stages))), updatedAt: null }, issues: [], edit: { id: `edit-${calls.save.length}` } };
      },
      undoRoadmap: async (projectId, editId) => { calls.undo.push(`${projectId}:${editId}`); return { roadmap: JSON.parse(JSON.stringify(original)), issues: [] }; },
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
  sandbox.showRun = () => {};
  const layout = { button: { ...button } };
  installLayout(dom, sandbox, layout);
  vm.createContext(withI18n(sandbox));
  realPlacePopover(sandbox);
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
  const list = () => doc.querySelector('#bl-list');
  const ctx = {
    projectId: 'p1',
    setData: (d) => { if (d?.roadmap) data.roadmap = d.roadmap; },
    setError: (e) => calls.errors.push(String(e)),
    setShowAll() {},
    setSince() {},
    render: () => { calls.render += 1; list().innerHTML = R.html(data, () => {}, view); R.mounted?.(list(), ctx.render, () => false); },
  };
  doc.body.innerHTML = `<header class="topbar"><div class="topbar-main">Craftorio</div></header><main id="view-backlog"><div id="elsewhere-box"><button type="button" id="elsewhere">elsewhere</button></div><div id="bl-list">${R.html(data, () => {}, view)}</div></main>`;
  R.mounted?.(list(), ctx.render, () => false);
  let pending = Promise.resolve();
  list().addEventListener('click', (e) => { pending = R.onClick(e, ctx, data); });
  doc.addEventListener('keydown', (e) => R.onKeyDown(e, ctx));
  doc.addEventListener('click', (e) => { if (e.target.isConnected && !e.target.closest('#bl-list') && R.closeMenu()) ctx.render(); });
  const done = async () => { await pending; await settle(); };
  return { R, sandbox, doc, dom, ctx, calls, data, done, layout };
}

const it = (id, status, n, extra = {}) => H.item(id, status, n, `Issue ${n}`, { origin: H.iso(H.NOW - H.HOUR), runId: status === 'planned' ? null : `run-${id}`, runs: [], error: null, ...extra });
const stage = (id, items, extra = {}) => ({ id, name: '', note: '', items, ...extra });
const roadmap = (state, stages) => ({ roadmap: { state, stages, updatedAt: null }, issues: [] });
const three = (middle, state = 'planned') => roadmap(state, [
  stage('st1', [it('a', 'done', 1)]),
  middle,
  stage('st3', [it('z', 'planned', 9)]),
]);

const hiddenEl = (el) => { for (let e = el; e && e.getAttribute; e = e.parentNode) if (e.hidden || e.hasAttribute('hidden') || e.classList.contains('hidden') || e.style?.display === 'none') return true; return false; };
const openMenus = (doc) => [...doc.querySelectorAll('[role="menu"]')].filter((m) => m.isConnected && !hiddenEl(m));
const stageEl = (doc, s) => doc.querySelector(`#bl-list [data-testid="roadmap-stage"][data-stage="${s}"]`);
const stageButton = (doc, s) => stageEl(doc, s).querySelector('[data-testid="roadmap-stage-menu"]');
const badgeOf = (doc, s) => stageEl(doc, s)?.querySelector('[data-testid="roadmap-stage-disabled"]') || null;

async function openStageMenu(page, s) {
  stageButton(page.doc, s).click();
  await page.done();
  const menus = openMenus(page.doc);
  assert.equal(menus.length, 1, 'one menu open');
  return menus[0];
}

// where the menu is, from its inline style and the fake layout
function placed(menu, layout) {
  const box = menuBox(menu, layout);
  return {
    position: styleOf(menu, 'position'),
    top: box.top,
    bottom: box.bottom,
    height: box.height,
    natural: naturalHeight(menu),
    maxHeight: px(styleOf(menu, 'maxHeight')),
    scrollTop: Number(menu.scrollTop) || 0,
  };
}

// ---------- 1. the stage's ⋮ menu placed in the window ----------

test('#131 room below the ⋮: the stage menu is placed in the window (position fixed), right below its button, whole', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'planned', 2)])), { button: { top: 100, bottom: 124, left: 500 } });
  const menu = await openStageMenu(page, 1);
  const p = placed(menu, page.layout);
  assert.equal(p.position, 'fixed');
  assert.ok(p.top >= 124, `top ${p.top} is below the button's bottom 124`);
  assert.ok(p.top <= 124 + 12, `top ${p.top} is next to the button`);
  assert.ok(p.bottom <= WIN.height, `bottom ${p.bottom} within the window`);
  assert.equal(p.height, p.natural, 'nothing cut: no scroll of its own');
});

test('#131 no room below the ⋮ but room above: the stage menu opens above its button, fixed, under the app\'s header', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'planned', 2)])), { button: { top: 540, bottom: 564, left: 500 } });
  const menu = await openStageMenu(page, 1);
  const p = placed(menu, page.layout);
  assert.ok(p.natural < 540 - HEADER_BOTTOM, 'the harness: the menu fits above');
  assert.equal(p.position, 'fixed');
  assert.ok(p.bottom <= 540, `bottom ${p.bottom} is above the button's top 540`);
  assert.ok(p.top >= HEADER_BOTTOM, `top ${p.top} is not under the header (bottom ${HEADER_BOTTOM})`);
  assert.equal(p.height, p.natural, 'whole');
});

test('#131 near the window\'s bottom with short room above: the stage menu takes the larger side (above) with its own scroll, never under the header, its first entry visible', async () => {
  // above: 360 - 48 = 312px, below: 600 - 384 = 216px; the menu (about 325px) is taller than both
  const page = loadPage(three(stage('st2', [it('b', 'planned', 2)])), { button: { top: 360, bottom: 384, left: 500 } });
  const menu = await openStageMenu(page, 1);
  const p = placed(menu, page.layout);
  assert.ok(p.natural > 360 - HEADER_BOTTOM, `the harness: the menu (${p.natural}px) does not fit above`);
  assert.ok(p.natural > WIN.height - 384, `the harness: the menu (${p.natural}px) does not fit below`);
  assert.equal(p.position, 'fixed');
  assert.ok(p.top >= HEADER_BOTTOM, `top ${p.top} is not under the header (bottom ${HEADER_BOTTOM})`);
  assert.ok(p.bottom <= 360, `bottom ${p.bottom} is above the button's top 360 (the larger side)`);
  assert.ok(p.maxHeight != null && p.maxHeight > 0 && p.maxHeight < p.natural, `an inline max-height (${p.maxHeight}) shorter than its content (${p.natural})`);
  assert.equal(p.scrollTop, 0, 'its scroll at the top: the first entry shows');
  const first = menu.querySelector('[role="menuitem"]');
  assert.equal(page.doc.activeElement === first, true, 'the first entry has the focus');
  // st2 is enabled: its menu's first entry is the toggle, "Disable" (#284)
  assert.equal(textOf(first.querySelector('.ui-menu-label')), 'Disable');
});

test('#131 short room on both sides, more below: the stage menu takes the side below with its own scroll, within the window', async () => {
  // above: 280 - 48 = 232px, below: 600 - 304 = 296px
  const page = loadPage(three(stage('st2', [it('b', 'planned', 2)])), { button: { top: 280, bottom: 304, left: 500 } });
  const menu = await openStageMenu(page, 1);
  const p = placed(menu, page.layout);
  assert.ok(p.natural > WIN.height - 304, 'the harness: the menu does not fit below');
  assert.equal(p.position, 'fixed');
  assert.ok(p.top >= 304, `top ${p.top} is below the button`);
  assert.ok(p.bottom <= WIN.height, `bottom ${p.bottom} within the window (${WIN.height})`);
  assert.ok(p.maxHeight != null && p.maxHeight < p.natural, `an inline max-height (${p.maxHeight}) shorter than its content (${p.natural})`);
  assert.equal(p.scrollTop, 0);
});

test('#131 Brazilian Portuguese, short room above: the menu\'s first entries (Executar esta etapa, Parar após finalizar, Parar agora) stay in the window, below the header', async (t) => {
  t.after(() => I18nOf().setLanguage('en'));
  I18nOf().setLanguage('pt-BR');
  const page = loadPage(three(stage('st2', [it('b', 'planned', 2)])), { button: { top: 360, bottom: 384, left: 500 } });
  const menu = await openStageMenu(page, 1);
  const p = placed(menu, page.layout);
  assert.equal(p.position, 'fixed');
  const labels = [...menu.querySelectorAll('[role="menuitem"] .ui-menu-label')].map((el) => textOf(el));
  for (const want of ['Executar esta etapa', 'Parar após finalizar', 'Parar agora']) {
    const k = labels.indexOf(want);
    assert.ok(k >= 0, `${want} in the menu`);
    // the k-th entry's place: the menu's top plus the entries and dividers before it
    const el = menu.querySelectorAll('[role="menuitem"]')[k];
    const before = [...menu.querySelectorAll('[role="menuitem"], [role="separator"]')];
    const y = p.top + before.slice(0, before.indexOf(el)).reduce((h, e) => h + (e.getAttribute('role') === 'separator' ? SEP_H : ENTRY_H), 0);
    assert.ok(y >= HEADER_BOTTOM, `${want} at ${y} is not under the header`);
    assert.ok(y + ENTRY_H <= p.top + p.height, `${want} is within the menu's visible box`);
  }
});

// ---------- 2. the Roadmap's other ⋮ menu follows the same placement ----------

test('#131 the roadmap bar\'s ⋮ menu is placed the same way: fixed, within the window, above its button when there is no room below', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'planned', 2)])), { button: { top: 540, bottom: 564, left: 500 } });
  page.doc.querySelector('#bl-list [data-rm-menu]').click();
  await page.done();
  const menu = openMenus(page.doc)[0];
  assert.ok(menu, 'the bar\'s menu is open');
  const p = placed(menu, page.layout);
  assert.equal(p.position, 'fixed');
  assert.ok(p.top >= HEADER_BOTTOM, `top ${p.top} not under the header`);
  assert.ok(p.bottom <= 540, `bottom ${p.bottom} above the button's top 540`);
});

// ---------- 3. unchanged: keyboard, outside click, no redraw; closes on scroll ----------

test('#131 the placed stage menu: Escape closes it without redrawing, the focus back on its ⋮', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'planned', 2)])), { button: { top: 360, bottom: 384, left: 500 } });
  await openStageMenu(page, 1);
  page.dom.keydown(page.doc.activeElement, 'Escape');
  await page.done();
  assert.equal(openMenus(page.doc).length, 0);
  assert.equal(page.calls.render, 0);
  assert.equal(page.doc.activeElement.getAttribute('data-testid'), 'roadmap-stage-menu');
  assert.equal(page.doc.activeElement.getAttribute('aria-expanded'), 'false');
});

test('#131 the placed stage menu: the arrows move between its entries', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'planned', 2)])), { button: { top: 360, bottom: 384, left: 500 } });
  const menu = await openStageMenu(page, 1);
  const entries = [...menu.querySelectorAll('[role="menuitem"]')];
  page.dom.keydown(page.doc.activeElement, 'ArrowDown');
  assert.equal(entries.indexOf(page.doc.activeElement), 1);
  page.dom.keydown(page.doc.activeElement, 'ArrowUp');
  assert.equal(entries.indexOf(page.doc.activeElement), 0);
});

test('#131 the placed stage menu: a click outside the list closes it without redrawing', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'planned', 2)])), { button: { top: 360, bottom: 384, left: 500 } });
  await openStageMenu(page, 1);
  const out = page.doc.querySelector('#elsewhere');
  out.dispatchEvent(new page.dom.classes.MouseEvent('mousedown', { bubbles: true }));
  out.click();
  await page.done();
  assert.equal(openMenus(page.doc).length, 0);
  assert.equal(page.calls.render, 0);
});

test('#131 a scroll of the page closes the placed stage menu, without redrawing', async () => {
  const page = loadPage(three(stage('st2', [it('b', 'planned', 2)])), { button: { top: 360, bottom: 384, left: 500 } });
  await openStageMenu(page, 1);
  // a real scroll does not bubble: a listener on the document (capture) or the window hears it; mini-dom has no capture
  page.doc.querySelector('#view-backlog').dispatchEvent(new page.dom.classes.Event('scroll', { bubbles: true }));
  await page.done();
  assert.equal(openMenus(page.doc).length, 0);
  assert.equal(page.calls.render, 0);
  assert.equal(stageButton(page.doc, 1).getAttribute('aria-expanded'), 'false');
});

// ---------- 4. the "Disabled" badge turns the stage on ----------

const offStage = () => three(stage('st2', [it('b', 'planned', 2)], { disabled: true }));

test('#131 a disabled stage\'s badge is a native button (Tab, Enter and Space reach it): <button type="button"> with data-rm-toggle-stage, not out of the tab order', () => {
  const page = loadPage(offStage());
  const badge = badgeOf(page.doc, 1);
  assert.ok(badge, 'the Disabled badge is drawn');
  assert.equal(badge.tagName, 'BUTTON');
  assert.equal(badge.getAttribute('type'), 'button');
  assert.equal(badge.hasAttribute('data-rm-toggle-stage'), true);
  assert.notEqual(badge.getAttribute('tabindex'), '-1');
  assert.equal(badge.hasAttribute('disabled'), false);
});

test('#131 the badge keeps its text at rest ("Disabled") and is named "Enable stage 2" (English)', () => {
  const page = loadPage(offStage());
  const badge = badgeOf(page.doc, 1);
  assert.equal(textOf(badge).includes('Disabled'), true, textOf(badge));
  assert.equal(badge.getAttribute('aria-label'), 'Enable stage 2');
});

test('#131 the badge in Brazilian Portuguese: its text "Desativada", its name "Ativar a etapa 2"', async (t) => {
  t.after(() => I18nOf().setLanguage('en'));
  I18nOf().setLanguage('pt-BR');
  const page = loadPage(offStage());
  const badge = badgeOf(page.doc, 1);
  assert.equal(textOf(badge).includes('Desativada'), true, textOf(badge));
  assert.equal(badge.getAttribute('aria-label'), 'Ativar a etapa 2');
});

test('#131 the badge\'s tooltip says the stage runs again in its turn (English and pt-BR)', async (t) => {
  const en = String(badgeOf(loadPage(offStage()).doc, 1).getAttribute('title') || '');
  assert.match(en, /again/i);
  assert.match(en, /turn/i);
  t.after(() => I18nOf().setLanguage('en'));
  I18nOf().setLanguage('pt-BR');
  const pt = String(badgeOf(loadPage(offStage()).doc, 1).getAttribute('title') || '');
  assert.match(pt, /vez/i);
  assert.match(pt, /de novo|novamente|volta/i);
});

test('#131 a click on the badge turns the stage on: saved at once with the stage enabled, its history label "Enabled stage 2", no badge after the redraw', async () => {
  const page = loadPage(offStage());
  badgeOf(page.doc, 1).click();
  await page.done();
  assert.equal(page.calls.save.length, 1);
  assert.deepEqual(page.calls.save[0].stages, ['st1', 'st2', 'st3']);
  assert.deepEqual(page.calls.save[0].disabled, [false, false, false]);
  assert.equal(page.calls.save[0].label, 'Enabled stage 2');
  assert.equal(badgeOf(page.doc, 1), null, 'the stage is no longer drawn disabled');
});

test('#131 the badge\'s save shows a toast with Undo; Undo puts the stage back disabled', async () => {
  const page = loadPage(offStage());
  badgeOf(page.doc, 1).click();
  await page.done();
  assert.equal(page.calls.toast.length, 1);
  const toast = page.calls.toast[0];
  assert.equal(toast.title, 'Enabled stage 2');
  assert.equal(toast.label, 'Undo');
  assert.equal(typeof toast.run, 'function');
  await toast.run();
  await page.done();
  assert.deepEqual(page.calls.undo, ['p1:edit-1']);
  assert.ok(badgeOf(page.doc, 1), 'the stage is drawn disabled again');
});

// ---------- 5. pt-BR label ----------

test('#131 pt-BR: backlog_roadmap.release_after_this_stage is "Release após esta etapa"', () => {
  const pt = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', 'packages', 'shared', 'i18n', 'pt-BR.json'), 'utf8'));
  assert.equal(pt['backlog_roadmap.release_after_this_stage'], 'Release após esta etapa');
});

// the catalog module the sandboxes use (withI18n's I18n: one per process)
function I18nOf() { return require('@craftorio/shared/i18n.js'); }
