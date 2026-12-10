// #139: the Reports tab (fronts/analyser/views/project/project-seeds.js) opens a report's result in a
// full-screen modal instead of inline under the cards. In a mini DOM with a fake window.api: Open result
// and a History entry's Open show a role="dialog" aria-modal="true" labelled by the report's name, with the
// same sandboxed frame as before (sandbox="", no-referrer, a CSP with default-src 'none'); Close, Esc and
// the backdrop close it and give the focus back to the button that opened it, the tab under it unchanged
// (an open History list stays open); the modal says it is loading, and shows a read error with Close; the
// focus moves inside it and Tab stays inside; the rest of the window is inert while it is open (the mark taken
// off on Close, Esc, the backdrop and a project switch; an element inert before stays inert).
// Test ids the change adds: seed-result-modal (the full-window backdrop) and seed-result-close (Close).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { withI18n } = require('@craftorio/shared/test/i18n-sandbox');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const pageFileOf = (rel) => require('../../../../scripts/source-tree').pageFile(ROOT, rel);

const ROWS = [
  { id: 'churn-complexity', name: 'churn-complexity', summary: 'Churn against complexity.', cost: 'one Oracle turn', lastRun: null, tool: null, commitsSince: null },
  { id: 'dependency-map', name: 'dependency-map', summary: 'The dependency map.', cost: 'one Oracle turn', lastRun: { date: '2026-10-01T10:00:00Z', costUsd: 0.12, source: 'oracle' }, tool: null, commitsSince: 3 },
];
const HISTORY = [{ date: '2026-09-20T08:00:00Z', source: 'oracle', costUsd: 0.1, simulated: false }];
const PAGE = '<html><body><h1>Dependency map</h1></body></html>';

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function loadWindow({ seedResult = null } = {}) {
  const args = {};
  const record = (name, a) => { (args[name] ||= []).push(a); };
  const api = {
    listSeeds: async (a) => { record('listSeeds', a); return ROWS.map((r) => ({ ...r })); },
    seedEstimate: async () => ({ costUsd: 0.1, free: false }),
    runSeed: async () => ({ date: '2026-10-15T10:00:00Z', source: 'oracle', costUsd: 0.1, simulated: true }),
    seedHistory: async (a) => { record('seedHistory', a); return HISTORY.map((h) => ({ ...h })); },
    seedResult: async (a) => { record('seedResult', a); return seedResult ? seedResult(a) : { html: PAGE, model: { nodes: [] } }; },
    makeSeedTool: async () => ({ preview: true, url: null, title: 't', body: 'b' }),
    setSeedTool: async () => ({ tool: null }),
    onEvent: () => () => {},
  };
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, Promise,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    localStorage: { getItem: () => null, setItem: () => {} }, sessionStorage: { getItem: () => null, setItem: () => {} },
    confirm: () => true,
    api, state: { projects: [{ id: 'p1', name: 'fixture', folder: 'C:/fixture' }], simulationOnly: true },
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
    errMsg: (e) => String(e?.message || e), fmtNum: (n) => String(n), fmtUsd: (n) => `US$ ${n}`, showToast: () => {},
  };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  withI18n(sandbox);
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'json-schema.js'), 'utf8'), sandbox, { filename: 'json-schema.js' });
  vm.runInContext(fs.readFileSync(pageFileOf('views/project/project-seeds.js'), 'utf8'), sandbox, { filename: 'project-seeds.js' });
  const PS = sandbox.ProjectSeeds;
  assert.equal(typeof PS?.show, 'function', 'window.ProjectSeeds.show');
  // clicks routed like the project page does when the module exposes onClick
  if (typeof PS.onClick === 'function') dom.document.addEventListener('click', (e) => PS.onClick(e));
  const box = dom.document.createElement('div');
  dom.document.body.appendChild(box);
  const click = (el) => el.dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  return { PS, box, doc: dom.document, dom, args, click };
}

const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const byId = (w, id) => w.doc.querySelector(`[data-testid="${id}"]`);
const dialogOf = (w) => w.doc.querySelector('[role="dialog"]');
const focusedTestId = (w) => w.doc.activeElement?.getAttribute?.('data-testid') ?? null;
const inDialog = (w, el) => { const d = dialogOf(w); return !!(d && el && d.contains(el)); };

async function shown(opts) {
  const w = loadWindow(opts);
  await w.PS.show('p1', w.box);
  await settle();
  return w;
}

// the owner focuses Open result and clicks it, as a keyboard or mouse user does
async function openResult(w) {
  const btn = byId(w, 'seed-open-dependency-map');
  btn.focus();
  w.click(btn);
  await settle();
}

test('#139 Open result opens a modal dialog labelled by the report\'s name, with its date and Close', async () => {
  const w = await shown();
  await openResult(w);
  const d = dialogOf(w);
  assert.equal(d === null, false, 'a role="dialog" is open');
  assert.equal(d.getAttribute('aria-modal'), 'true');
  const labelId = d.getAttribute('aria-labelledby');
  assert.equal(typeof labelId, 'string', 'aria-labelledby');
  const label = w.doc.getElementById(labelId);
  assert.equal(label === null, false, `the label #${labelId} exists`);
  assert.equal(text(label), 'dependency-map');
  assert.equal(text(d).includes('2026'), true, 'the head shows the report\'s date');
  const close = byId(w, 'seed-result-close');
  assert.equal(inDialog(w, close), true, 'Close is inside the dialog');
  const backdrop = byId(w, 'seed-result-modal');
  assert.equal(backdrop === null, false, 'the full-window backdrop seed-result-modal');
  assert.equal(backdrop === d || backdrop.contains(d), true, 'the backdrop holds the dialog');
});

test('#139 the modal holds the result in the same sandboxed frame (no scripts, no same-origin, CSP blocking the network)', async () => {
  const w = await shown();
  await openResult(w);
  assert.equal(w.args.seedResult?.[0]?.seedId, 'dependency-map');
  assert.equal(w.args.seedResult[0].date, '2026-10-01T10:00:00Z');
  const frames = Array.from(w.doc.querySelectorAll('[data-testid="seed-frame"]'));
  assert.equal(frames.length, 1, 'one result frame');
  const frame = frames[0];
  assert.equal(inDialog(w, frame), true, 'the frame is inside the dialog, not inline in the tab');
  assert.equal(frame.localName, 'iframe');
  assert.equal(frame.getAttribute('sandbox'), '', 'sandbox="" exactly');
  assert.equal(frame.getAttribute('referrerpolicy'), 'no-referrer');
  const srcdoc = String(frame.getAttribute('srcdoc') ?? '');
  assert.equal(srcdoc.includes('Content-Security-Policy'), true, 'a CSP meta');
  assert.equal(srcdoc.includes("default-src 'none'"), true, "default-src 'none'");
  assert.equal(srcdoc.includes('Dependency map'), true, 'the report page');
});

test('#139 the focus moves inside the modal when it opens', async () => {
  const w = await shown();
  await openResult(w);
  assert.equal(inDialog(w, w.doc.activeElement), true, `focus inside the dialog (now on ${focusedTestId(w)})`);
});

test('#139 Esc closes the modal and gives the focus back to Open result; the tab stays', async () => {
  const w = await shown();
  await openResult(w);
  assert.equal(dialogOf(w) === null, false, 'open');
  w.dom.keydown(w.doc.activeElement || w.doc.body, 'Escape');
  await settle();
  assert.equal(dialogOf(w) === null, true, 'the dialog is gone');
  assert.equal(byId(w, 'seed-frame') === null, true, 'no result frame left');
  assert.equal(focusedTestId(w), 'seed-open-dependency-map', 'focus back on Open result');
  assert.equal(byId(w, 'seed-grid') === null, false, 'the report cards are still there');
});

test('#139 Close closes the modal and gives the focus back to Open result', async () => {
  const w = await shown();
  await openResult(w);
  w.click(byId(w, 'seed-result-close'));
  await settle();
  assert.equal(dialogOf(w) === null, true, 'the dialog is gone');
  assert.equal(focusedTestId(w), 'seed-open-dependency-map');
});

test('#139 a click on the backdrop closes the modal; a click inside the dialog does not', async () => {
  const w = await shown();
  await openResult(w);
  const d = dialogOf(w);
  w.click(w.doc.getElementById(d.getAttribute('aria-labelledby')) || d);
  await settle();
  assert.equal(dialogOf(w) === null, false, 'a click on the head keeps it open');
  const backdrop = byId(w, 'seed-result-modal');
  assert.equal(backdrop === null, false, 'seed-result-modal');
  w.click(backdrop);
  await settle();
  assert.equal(dialogOf(w) === null, true, 'the backdrop closed it');
  assert.equal(focusedTestId(w), 'seed-open-dependency-map');
});

test('#139 a History entry\'s Open shows that run in the modal; closing leaves the History list open and focuses that Open', async () => {
  const w = await shown();
  w.click(byId(w, 'seed-history-dependency-map'));
  await settle();
  const list = () => byId(w, 'seed-history-list-dependency-map');
  assert.equal(list() === null, false, 'the History list is open');
  const entryOpen = list().querySelector('button');
  entryOpen.focus();
  w.click(entryOpen);
  await settle();
  assert.equal(w.args.seedResult?.[0]?.date, '2026-09-20T08:00:00Z', 'the entry\'s run');
  assert.equal(dialogOf(w) === null, false, 'the dialog is open');
  assert.equal(inDialog(w, byId(w, 'seed-frame')), true, 'the frame is in the dialog');
  w.dom.keydown(w.doc.activeElement || w.doc.body, 'Escape');
  await settle();
  assert.equal(dialogOf(w) === null, true, 'closed');
  assert.equal(list() === null, false, 'the History list is still open');
  assert.equal(byId(w, 'seed-history-dependency-map').getAttribute('aria-expanded'), 'true');
  const focused = w.doc.activeElement;
  assert.equal(!!(focused && list().contains(focused)), true, 'focus back on the History entry\'s Open');
  assert.equal(text(focused), text(list().querySelector('button')));
});

test('#139 while the result loads the modal says so, then shows the frame', async () => {
  const pending = deferred();
  const w = await shown({ seedResult: () => pending.promise });
  await openResult(w);
  const d = dialogOf(w);
  assert.equal(d === null, false, 'the dialog opens at once');
  const status = d.querySelector('[role="status"]');
  assert.equal(status === null, false, 'a role="status" in the dialog');
  assert.match(text(status), /Opening the result/);
  assert.equal(byId(w, 'seed-frame') === null, true, 'no frame yet');
  pending.resolve({ html: PAGE });
  await settle();
  assert.equal(inDialog(w, byId(w, 'seed-frame')), true, 'the frame in the dialog');
});

test('#139 an error to read the result shows in the modal with Close', async () => {
  const w = await shown({ seedResult: () => Promise.reject(new Error('disk unreadable')) });
  await openResult(w);
  const d = dialogOf(w);
  assert.equal(d === null, false, 'the dialog is open');
  const alert = d.querySelector('[role="alert"]');
  assert.equal(alert === null, false, 'a role="alert" in the dialog');
  assert.match(text(alert), /Could not open the result/);
  assert.match(text(alert), /disk unreadable/);
  const close = byId(w, 'seed-result-close');
  assert.equal(inDialog(w, close), true, 'Close in the dialog');
  w.click(close);
  await settle();
  assert.equal(dialogOf(w) === null, true, 'closed');
  assert.equal(focusedTestId(w), 'seed-open-dependency-map');
});

// #139 review: the rest of the window is inert while the modal is open, so a Tab leaving the sandboxed frame
// cannot land on a control of the app under it; closing gives it back, and what was already inert stays so
const isInert = (el) => !!el?.hasAttribute?.('inert');

test('#139 while the modal is open the rest of the window is inert, the modal is not', async () => {
  const w = await shown();
  await openResult(w);
  const backdrop = byId(w, 'seed-result-modal');
  assert.equal(isInert(w.box), true, 'the Reports tab under the modal is inert');
  assert.equal(isInert(backdrop), false, 'the modal itself is not inert');
  assert.equal(isInert(dialogOf(w)), false, 'the dialog is not inert');
});

for (const [how, closeIt] of [
  ['Esc', (w) => w.dom.keydown(w.doc.activeElement || w.doc.body, 'Escape')],
  ['Close', (w) => w.click(byId(w, 'seed-result-close'))],
  ['the backdrop', (w) => w.click(byId(w, 'seed-result-modal'))],
]) {
  test(`#139 closing with ${how} takes the inert mark off the window`, async () => {
    const w = await shown();
    await openResult(w);
    assert.equal(isInert(w.box), true, 'inert while open');
    closeIt(w);
    await settle();
    assert.equal(dialogOf(w) === null, true, 'closed');
    assert.equal(isInert(w.box), false, 'the Reports tab is usable again');
    assert.equal(focusedTestId(w), 'seed-open-dependency-map', 'focus back on Open result');
  });
}

test('#139 switching to another project closes the modal and takes the inert mark off', async () => {
  const w = await shown();
  await openResult(w);
  assert.equal(dialogOf(w) === null, false, 'open');
  await w.PS.show('p2', w.box);
  await settle();
  assert.equal(dialogOf(w) === null, true, 'the modal is gone with the other project');
  assert.equal(byId(w, 'seed-result-modal') === null, true, 'no backdrop left');
  assert.equal(isInert(w.box), false, 'the tab is not inert');
});

test('#139 an element already inert before the modal opened stays inert after it closes', async () => {
  const w = await shown();
  const other = w.doc.createElement('div');
  other.setAttribute('data-testid', 'already-inert');
  other.setAttribute('inert', '');
  w.doc.body.appendChild(other);
  await openResult(w);
  assert.equal(isInert(other), true, 'inert while open');
  w.dom.keydown(w.doc.activeElement || w.doc.body, 'Escape');
  await settle();
  assert.equal(dialogOf(w) === null, true, 'closed');
  assert.equal(isInert(other), true, 'still inert: the modal only clears what it marked');
  assert.equal(isInert(w.box), false, 'the tab it marked is cleared');
});

test('#139 Tab from the modal\'s last focusable control stays inside it', async () => {
  const w = await shown();
  await openResult(w);
  const d = dialogOf(w);
  const focusables = Array.from(d.querySelectorAll('button:not([disabled]), a[href], iframe, [tabindex]:not([tabindex="-1"])'));
  assert.equal(focusables.length > 0, true, 'focusable controls in the dialog');
  const last = focusables[focusables.length - 1];
  last.focus();
  const ev = w.dom.keydown(last, 'Tab');
  await settle();
  assert.equal(ev.defaultPrevented, true, 'the modal handles Tab (wraps instead of leaving)');
  assert.equal(inDialog(w, w.doc.activeElement), true, 'focus still inside the dialog');
  const first = focusables[0];
  first.focus();
  const back = w.dom.keydown(first, 'Tab', { shiftKey: true });
  await settle();
  assert.equal(back.defaultPrevented, true, 'Shift+Tab on the first control wraps too');
  assert.equal(inDialog(w, w.doc.activeElement), true, 'focus still inside the dialog');
});
