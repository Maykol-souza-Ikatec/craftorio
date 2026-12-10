// #514: the Roadmap stage's ⋮ menu ended exactly at the window's right edge (right = 1366), with no margin. Menu.place
// measured the menu before moving it: a fixed menu with no left sits at its static place (next to its ⋮ button, near
// the right edge) where it shrinks to its min-width (220px); placed from that width, it then widened to its content
// up to the window's edge. The menu is measured at the window's left edge (run-list.js placePopover's rule), so it
// keeps Menu's 6px clear of the window's right side.
// menu.js runs on mini-dom (as menu-close-internals-131.test.js); its fake layout is a shrink-to-fit menu: as wide
// as its content (300px), at least 220px, never past the window's right edge from where its left is.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createDom } = require('../mini-dom');

const MENU = path.join(__dirname, '..', '..', 'menu.js');
const WIN = { width: 1366, height: 768 };
const CONTENT = 300; // the menu's entries on one line
const MIN = 220; // .ui-menu min-width
const STATIC_LEFT = 1330; // where a fixed menu with no left sits: after its ⋮ button, in the stage's head

function setup() {
  const sandbox = { console, setTimeout, clearTimeout, innerWidth: WIN.width, innerHeight: WIN.height, getComputedStyle: () => ({ getPropertyValue: () => '' }) };
  const dom = createDom({ window: sandbox });
  Object.assign(sandbox, { window: sandbox, document: dom.document }, dom.classes);
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(MENU, 'utf8'), sandbox, { filename: 'menu.js' });
  const doc = dom.document;
  doc.documentElement.clientWidth = WIN.width;
  doc.documentElement.clientHeight = WIN.height;
  doc.body.innerHTML = '<div class="bl-menu-wrap"><button id="dots">⋮</button></div>';
  const button = doc.querySelector('#dots');
  button.getBoundingClientRect = () => ({ left: 1294, right: 1326, top: 400, bottom: 428, width: 32, height: 28, x: 1294, y: 400 });
  button.closest('.bl-menu-wrap').insertAdjacentHTML('beforeend', sandbox.Menu.menuHtml([
    { id: 'run', label: 'Run this stage' }, { id: 'release', label: 'Release after this stage' }, { id: 'disable', label: 'Disable' },
  ], { className: 'rm-stage-menu', label: 'Stage 2 actions' }));
  const menu = doc.querySelector('[role="menu"]');
  const leftOf = () => { const v = /^(-?\d+(?:\.\d+)?)px$/.exec(String(menu.style.left || '')); return v ? Number(v[1]) : STATIC_LEFT; };
  const widthAt = (left) => Math.max(MIN, Math.min(CONTENT, WIN.width - left));
  Object.defineProperty(menu, 'offsetWidth', { get: () => widthAt(leftOf()), configurable: true });
  Object.defineProperty(menu, 'scrollHeight', { get: () => 3 * 28 + 12, configurable: true });
  menu.getBoundingClientRect = () => {
    const left = leftOf();
    const width = widthAt(left);
    return { left, right: left + width, top: 0, bottom: 96, width, height: 96, x: left, y: 0 };
  };
  return { sandbox, menu, button };
}

test('#514 a ⋮ menu near the window\'s right edge keeps 6px clear of it at its full width', () => {
  const { sandbox, menu, button } = setup();
  sandbox.Menu.place(menu, button);
  const box = menu.getBoundingClientRect();
  assert.equal(box.width, CONTENT, `the menu is ${box.width}px wide at its place, not its content's ${CONTENT}px`);
  assert.ok(box.right <= WIN.width - 6, `the menu ends at ${box.right}px of a ${WIN.width}px window (want at most ${WIN.width - 6})`);
  assert.ok(box.left >= 6, `the menu starts at ${box.left}px`);
});
