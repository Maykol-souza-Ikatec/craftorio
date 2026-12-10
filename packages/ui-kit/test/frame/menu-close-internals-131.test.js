// #131 (review): bindMenu's close on scroll only for a scroll that can move the menu's button (the document or a
// container of the button), never a log scrolling elsewhere; a window resize closes it; the arrow keys keep the
// focused entry inside a cut menu's own scroll. menu.js runs on mini-dom, like menu-748.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createDom } = require('../mini-dom');

const MENU = path.join(__dirname, '..', '..', 'menu.js');

function setup() {
  const sandbox = { console, setTimeout, clearTimeout, getComputedStyle: () => ({ getPropertyValue: () => '' }) };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(MENU, 'utf8'), sandbox, { filename: 'menu.js' });
  const doc = dom.document;
  doc.body.innerHTML = '<div id="list"><button id="dots">⋮</button></div><div id="log"></div><div id="host"></div>';
  doc.querySelector('#host').innerHTML = sandbox.Menu.menuHtml([
    { id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' },
  ]);
  const menu = doc.querySelector('[role="menu"]');
  const closed = [];
  sandbox.Menu.bindMenu(menu, { anchor: doc.querySelector('#dots'), onClose: (why) => closed.push(why) });
  return { sandbox, dom, doc, menu, closed };
}

const scroll = (s, el) => el.dispatchEvent(new s.dom.classes.Event('scroll', { bubbles: true }));

test('#131 a scroll of an element that does not hold the button (a live log) keeps the menu open', () => {
  const s = setup();
  scroll(s, s.doc.querySelector('#log'));
  scroll(s, s.menu);
  assert.deepEqual(s.closed, []);
});

test('#131 a scroll of a container of the button closes the menu, once', () => {
  const s = setup();
  scroll(s, s.doc.querySelector('#list'));
  scroll(s, s.doc.querySelector('#list'));
  assert.deepEqual(s.closed, ['scroll']);
});

test('#131 a resize of the window closes the menu', () => {
  const s = setup();
  s.sandbox.dispatchEvent(new s.dom.classes.Event('resize'));
  assert.deepEqual(s.closed, ['resize']);
});

test('#131 End and Home scroll a cut menu to show the focused entry', () => {
  const s = setup();
  const items = [...s.menu.querySelectorAll('[role="menuitem"]')];
  items.forEach((el, i) => { el.offsetTop = i * 30; el.offsetHeight = 30; });
  s.menu.clientHeight = 50;
  s.menu.scrollTop = 0;
  items[0].focus();
  s.menu.dispatchEvent(new s.dom.classes.KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  assert.equal(s.doc.activeElement, items[2]);
  assert.equal(s.menu.scrollTop, 40, 'the last entry\'s bottom (90) at the box\'s bottom (50)');
  s.menu.dispatchEvent(new s.dom.classes.KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  assert.equal(s.menu.scrollTop, 0);
});
