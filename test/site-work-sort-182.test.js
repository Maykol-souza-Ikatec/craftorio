// #182 the public reader's Work tab (site/assets/reader.js, SdlcReader.home()): beside the state filter
// chips ("All", "In progress", "Planned", "Shipped", `.chips .chip[data-f]`, one aria-pressed at a time)
// there is a "Newest first" toggle (data-testid="work-sort-date", its own aria-pressed). The two are
// independent: a filter chip never changes the sort toggle, and the sort toggle never resets the filter.
// reader.js runs whole in a vm sandbox with a small real DOM (packages/ui-kit/test/mini-dom.js) and a fake
// fetch serving docs/work/index.json; the items' files are missing, so the list itself is empty.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createDom } = require('@craftorio/ui-kit/test/mini-dom');

const ROOT = path.join(__dirname, '..');
const READER = path.join(ROOT, 'site', 'assets', 'reader.js');
const loadOrder = () => require('../site/assets/order.js');

const INDEX = [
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

async function openHome() {
  const sandbox = {
    console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
    URLSearchParams, URL, Promise, queueMicrotask,
    location: { search: '', hash: '#work', pathname: '/index.html', origin: 'https://example.test', href: 'https://example.test/index.html#work', replace() {}, assign() {}, reload() {} },
    history: { replaceState() {}, pushState() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    scrollTo() {},
    setTimeout: (fn) => { fn(); return 0; },
    clearTimeout() {},
    requestAnimationFrame: (fn) => { fn(); return 0; },
    fetch: async (url) => {
      const u = String(url);
      if (/docs\/work\/index\.json/.test(u)) return response(200, JSON.stringify(INDEX), 'application/json');
      if (/docs\/work\/README\.md/.test(u)) return response(200, '---\ntitle: T\n---\n', 'text/markdown');
      return response(404, 'Not found', 'text/plain');
    },
    SdlcOrder: loadOrder(),
    marked: { parse: (s) => String(s) },
    DOMPurify: { sanitize: (s) => String(s) },
  };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  const app = dom.document.createElement('div');
  app.id = 'app';
  dom.document.body.appendChild(app);
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(READER, 'utf8'), sandbox, { filename: READER });
  await sandbox.SdlcReader.home();
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  const pane = app.querySelector('#pane-work');
  const pressed = (sel) => String(pane.querySelector(sel)?.getAttribute('aria-pressed'));
  const click = (sel) => pane.querySelector(sel).dispatchEvent(new dom.classes.MouseEvent('click', { bubbles: true, cancelable: true }));
  const chips = () => Array.from(pane.querySelectorAll('.chip[data-f]')).map((c) => `${c.getAttribute('data-f')}=${c.getAttribute('aria-pressed')}`);
  return { pane, pressed, click, chips };
}

test('#182 the Work tab offers a "Newest first" toggle, off at first, beside the filter chips', async () => {
  const p = await openHome();
  const btn = p.pane.querySelector('[data-testid="work-sort-date"]');
  assert.equal(btn === null, false, 'the sort toggle is there');
  assert.equal(String(btn.textContent).trim(), 'Newest first');
  assert.equal(p.pressed('[data-testid="work-sort-date"]'), 'false');
  assert.deepEqual(p.chips(), ['all=true', 'progress=false', 'planned=false', 'shipped=false']);
});

test('#182 a filter chip click leaves the sort toggle as it was', async () => {
  const p = await openHome();
  p.click('[data-testid="work-sort-date"]');
  assert.equal(p.pressed('[data-testid="work-sort-date"]'), 'true');
  p.click('.chip[data-f="planned"]');
  assert.equal(p.pressed('[data-testid="work-sort-date"]'), 'true', 'still sorted by date');
  assert.deepEqual(p.chips(), ['all=false', 'progress=false', 'planned=true', 'shipped=false']);
});

test('#182 the sort toggle keeps the chosen filter and turns off on a second click', async () => {
  const p = await openHome();
  p.click('.chip[data-f="shipped"]');
  p.click('[data-testid="work-sort-date"]');
  assert.deepEqual(p.chips(), ['all=false', 'progress=false', 'planned=false', 'shipped=true'], 'the filter is kept');
  p.click('[data-testid="work-sort-date"]');
  assert.equal(p.pressed('[data-testid="work-sort-date"]'), 'false');
  assert.deepEqual(p.chips(), ['all=false', 'progress=false', 'planned=false', 'shipped=true']);
});
