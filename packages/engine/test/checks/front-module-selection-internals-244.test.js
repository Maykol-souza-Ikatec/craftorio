// #244 internals of packages/engine/engine/front-module-selection.js: when a front module's public globals
// count as the same on the base (samePublicGlobals), and when a changed fronts/modules.json is only the
// fields its check writes from the code (sameMapBut).

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { noFrontSelection, sameMapBut, samePublicGlobals } = require('../../engine/front-module-selection');

test('#244 samePublicGlobals: the entry hash decides for a module with an entry, the globals list without one', () => {
  assert.equal(samePublicGlobals({ entry: 'e.js', entry_hash: 'a' }, { entry: 'e.js', entry_hash: 'a' }), true);
  assert.equal(samePublicGlobals({ entry: 'e.js', entry_hash: 'b' }, { entry: 'e.js', entry_hash: 'a' }), false);
  assert.equal(samePublicGlobals({ entry: 'e.js' }, { entry: 'e.js' }), false, 'no hash: changed');
  assert.equal(samePublicGlobals({ entry: 'e.js', entry_hash: 'a' }, { globals: ['x'] }), false, 'an entry added');
  assert.equal(samePublicGlobals({ globals: ['b', 'a'] }, { globals: ['a', 'b'] }), true, 'order does not count');
  assert.equal(samePublicGlobals({ globals: ['a'] }, { globals: ['a', 'b'] }), false);
  assert.equal(samePublicGlobals({ globals: [] }, null), false, 'a module new on the branch');
});

test('#244 sameMapBut: entry_hash, globals and channels are ignored; files, layers and tests are not', () => {
  const map = (m) => ({ screen_layer: 4, modules: { 'a/one': { layer: 4, tests: 't', files: ['f/**'], ...m } } });
  assert.equal(sameMapBut(map({ entry_hash: '1', globals: ['x'], channels: ['getA'] }), map({ entry_hash: '2', globals: ['y'], channels: [] })), true);
  assert.equal(sameMapBut(map({}), map({ files: ['g/**'] })), false);
  assert.equal(sameMapBut(map({}), map({ layer: 3 })), false);
  assert.equal(sameMapBut(map({}), { ...map({}), screen_layer: 3 }), false);
});

test('#244 noFrontSelection: a project without a front map tells no file', () => {
  const none = noFrontSelection();
  assert.deepEqual([none.handled, none.modules, none.kept, none.tests.size, none.note], [[], [], [], 0, '']);
});
