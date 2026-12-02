// #182 dated work items on the public page (scripts/site.js, site/assets/*.js). A work item's folder,
// its id, is docs/work/YYYY-MM-DD-<name>/ with its creation day. Acceptance tests written before the code.
// The contract assumed here:
// - buildSite / workItems (seam: a planted repository in a temporary folder, as test/site-build.test.js):
//   the dated folders are the items, and each entry of docs/work/index.json also carries its `date`
//   ('2026-11-29', from the folder's name) next to `name` (the dated id) and `kind`;
// - site/assets/order.js (window.SdlcOrder, required here as test/site-order.test.js does) gets
//   sortByDate(items) → the items ({ name: '<dated id>', … }) in a new array, NEWEST FIRST by the
//   folder's date (the reader's list sorted by date);
// - old links: item.html runs SdlcReader.item(); with `?item=<old undated name>` it redirects to the
//   dated id the item list names (index.json), replacing the address: history.replaceState or
//   location.replace / location.href with `item.html?item=<dated id>`. reader.js is run whole in a vm
//   sandbox (as test/site-reader-test-stage-702.test.js) with a fake fetch serving index.json.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const READER = path.join(ROOT, 'site', 'assets', 'reader.js');
const loadSite = () => require('../scripts/site');
const loadOrder = () => require('../site/assets/order.js');

function plant(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-dated-182-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const put = (rel, body = 'x') => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), body); };
  put('site/index.html', '<!doctype html>');
  put('site/item.html', '<!doctype html>');
  put('site/assets/reader.js', '// reader');
  put('docs/work/README.md', '---\ntitle: T\n---\n');
  put('docs/work/2026-11-29-modular-monolith/intent.md', '---\nitem: 2026-11-29-modular-monolith\n---\n# Intent: Modular monolith\n');
  put('docs/work/2026-10-31-write-doc/spec.md', '---\nitem: 2026-10-31-write-doc\n---\n# Spec: Write doc\n');
  put('docs/work/2026-10-31-open-source-release/milestone.md', '---\nkind: milestone\n---\n');
  return root;
}

// ---- the build: dated items with their date -----------------------------------------------------

test('#182 the site build lists the dated folders as the items', (t) => {
  const root = plant(t);
  assert.deepEqual(loadSite().workItems(root), ['2026-10-31-open-source-release', '2026-10-31-write-doc', '2026-11-29-modular-monolith']);
});

test('#182 index.json gives each item its dated id and its date', (t) => {
  const root = plant(t);
  const out = path.join(root, 'build', 'site');
  loadSite().buildSite(root, out);
  const index = JSON.parse(fs.readFileSync(path.join(out, 'docs', 'work', 'index.json'), 'utf8'));
  assert.deepEqual(index.map((e) => [e.name, e.kind, e.date]), [
    ['2026-10-31-open-source-release', 'milestone', '2026-10-31'],
    ['2026-10-31-write-doc', 'item', '2026-10-31'],
    ['2026-11-29-modular-monolith', 'item', '2026-11-29'],
  ]);
});

// ---- the reader's list sorted by date --------------------------------------------------------------

test('#182 the reader\'s list can be sorted by date, newest first', () => {
  const order = loadOrder();
  assert.equal(typeof order.sortByDate, 'function', 'SdlcOrder.sortByDate is exposed');
  const items = [{ name: '2026-10-31-write-doc' }, { name: '2026-12-01-offline-mode' }, { name: '2026-11-29-modular-monolith' }];
  const sorted = order.sortByDate(items);
  assert.deepEqual(sorted.map((it) => it.name), ['2026-12-01-offline-mode', '2026-11-29-modular-monolith', '2026-10-31-write-doc']);
  assert.deepEqual(items.map((it) => it.name), ['2026-10-31-write-doc', '2026-12-01-offline-mode', '2026-11-29-modular-monolith'], 'the input is not reordered');
});

// ---- old links: item.html?item=<old name> → the dated id ----------------------------------------------

const INDEX = [
  { name: '2026-10-31-documentation-agent', kind: 'item', date: '2026-10-31' },
  { name: '2026-10-31-first-project-onboarding', kind: 'item', date: '2026-10-31' },
  { name: '2026-10-31-open-source-release', kind: 'milestone', date: '2026-10-31' },
  { name: '2026-10-31-project-mockups', kind: 'item', date: '2026-10-31' },
  { name: '2026-10-31-write-doc', kind: 'item', date: '2026-10-31' },
  { name: '2026-11-29-modular-monolith', kind: 'item', date: '2026-11-29' },
];

const response = (status, body, type) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? type : null) },
  text: async () => body,
  json: async () => JSON.parse(body),
});

// the last page run: what SdlcReader.item() threw (null when nothing) and what it drew in #app
let lastPage = { error: null, message: '' };

// runs reader.js in a sandbox whose address is item.html<search>, then SdlcReader.item(); returns the
// addresses the page navigated to (replaceState, location.replace/assign, location.href =), decoded
async function openItemPage(search) {
  const went = [];
  const el = () => ({
    innerHTML: '', textContent: '', className: '', dataset: {}, style: { setProperty() {}, removeProperty() {} },
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {}, getAttribute: () => null, removeAttribute() {}, addEventListener() {}, appendChild(n) { return n; },
    querySelector: () => null, querySelectorAll: () => [], remove() {}, replaceWith() {}, insertBefore(n) { return n; },
  });
  const app = el();
  let href = `https://example.test/item.html${search}`;
  const location = {
    search, hash: '', pathname: '/item.html', origin: 'https://example.test',
    get href() { return href; },
    set href(v) { href = String(v); went.push(String(v)); },
    replace(v) { went.push(String(v)); },
    assign(v) { went.push(String(v)); },
    reload() {},
  };
  const sandbox = {
    console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    URLSearchParams,
    URL,
    location,
    history: { replaceState(s, title, url) { if (url != null) went.push(String(url)); }, pushState(s, title, url) { if (url != null) went.push(String(url)); } },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    setTimeout: (fn) => { fn(); return 0; },
    clearTimeout() {},
    CustomEvent: class { constructor(type) { this.type = type; } },
    fetch: async (url) => {
      const u = String(url);
      if (/docs\/work\/index\.json/.test(u)) return response(200, JSON.stringify(INDEX), 'application/json');
      return response(404, 'Not found', 'text/plain');
    },
    document: {
      title: '',
      documentElement: { lang: '', setAttribute() {}, getAttribute: () => null, style: { setProperty() {}, removeProperty() {} } },
      body: el(),
      getElementById: (id) => (id === 'app' ? app : el()),
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => el(),
      addEventListener() {},
      dispatchEvent() {},
    },
    SdlcOrder: loadOrder(),
    marked: { parse: (s) => String(s) },
    DOMPurify: { sanitize: () => ({}) },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(READER, 'utf8'), sandbox, { filename: READER });
  lastPage = { error: null, message: '' };
  try { await sandbox.SdlcReader.item(); } catch (e) { lastPage.error = String(e && e.message); /* the page goes on past what the sandbox draws */ }
  lastPage.message = String(app.innerHTML || '');
  return went.map((u) => { try { return decodeURIComponent(u); } catch { return u; } });
}
const itemParam = (url) => (/[?&]item=([^&#]*)/.exec(url) || [])[1] || null;

test('#182 item.html?item=<old name> redirects to the dated id', async () => {
  const went = await openItemPage('?item=modular-monolith');
  assert.deepEqual(went.map(itemParam).filter(Boolean), ['2026-11-29-modular-monolith']);
});

test('#182 an old milestone link redirects to its dated id too', async () => {
  const went = await openItemPage('?item=open-source-release');
  assert.deepEqual(went.map(itemParam).filter(Boolean), ['2026-10-31-open-source-release']);
});

test('#182 every one of the six old names redirects to its dated id', async () => {
  const got = {};
  for (const old of ['documentation-agent', 'first-project-onboarding', 'modular-monolith', 'open-source-release', 'project-mockups', 'write-doc']) {
    got[old] = (await openItemPage(`?item=${old}`)).map(itemParam).filter(Boolean)[0] || null;
  }
  assert.deepEqual(got, {
    'documentation-agent': '2026-10-31-documentation-agent',
    'first-project-onboarding': '2026-10-31-first-project-onboarding',
    'modular-monolith': '2026-11-29-modular-monolith',
    'open-source-release': '2026-10-31-open-source-release',
    'project-mockups': '2026-10-31-project-mockups',
    'write-doc': '2026-10-31-write-doc',
  });
});

test('#182 a dated id opens without a redirect to another item', async () => {
  const went = await openItemPage('?item=2026-11-29-modular-monolith');
  assert.deepEqual(went.map(itemParam).filter((v) => v && v !== '2026-11-29-modular-monolith'), []);
  // the sandbox carries the page through: it asks for the dated folder's files (none served here)
  assert.equal(lastPage.error, null);
  assert.equal(lastPage.message.includes('docs/work/2026-11-29-modular-monolith/'), true, lastPage.message);
});
