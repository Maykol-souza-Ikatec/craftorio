// #332: Menu.bindLater (packages/ui-kit/menu.js), the deferred binding the Documents editor's More menu and the
// mockups editor's ⋯ menu share: bound once the opening click is over, its first entry focused; nothing bound when
// the handle was closed or replaced meanwhile. menu.js on mini-dom, as menu-748.test.js loads it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createDom } = require('../mini-dom');

function mounted() {
  const sandbox = { console, setTimeout, clearTimeout, requestAnimationFrame: (f) => setTimeout(f, 0), getComputedStyle: () => ({ getPropertyValue: () => '' }) };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'menu.js'), 'utf8'), sandbox, { filename: 'menu.js' });
  const { Menu } = sandbox;
  dom.document.body.innerHTML = `<button id="outside">elsewhere</button><div id="host">${Menu.menuHtml([{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }])}</div>`;
  const menu = dom.document.querySelector('[role="menu"]');
  const closes = [];
  const outside = () => { const { MouseEvent } = dom.classes; dom.document.querySelector('#outside').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); };
  return { Menu, menu, closes, outside, document: dom.document, opts: { onClose: (why) => closes.push(why) } };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

test('#332 bindLater: a click outside before the deferred bind does not close; after it, it closes and the first entry has the focus', async () => {
  const m = mounted();
  m.Menu.bindLater(m.menu, m.opts);
  m.outside();
  assert.deepEqual(m.closes, [], 'the opening click counted as outside');
  await tick();
  assert.equal(m.document.activeElement?.getAttribute('data-menu-id'), 'a');
  m.outside();
  assert.deepEqual(m.closes, ['outside']);
});

test('#332 bindLater: closed before the bind, or no longer current, nothing is bound', async () => {
  const m = mounted();
  m.Menu.bindLater(m.menu, m.opts).close();
  m.Menu.bindLater(m.menu, m.opts, () => false);
  await tick();
  m.outside();
  assert.deepEqual(m.closes, []);
});
