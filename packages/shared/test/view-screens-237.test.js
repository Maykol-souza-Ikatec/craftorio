// #237 internals: viewScreens derives the screens of a change from its files under a UI folder's
// views/<view>/ (packages/shared/ui-files.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { uiFilesWithoutView, viewOf, viewScreens } = require('../ui-files');

const FOLDERS = ['packages/ui-kit/', 'fronts/', 'apps/desktop/renderer/'];

test('one --view entry per changed views folder, unique, in the order first met', () => {
  const got = viewScreens(['fronts/build/views/run/run.js', 'fronts\\plan\\views\\board\\board.js', 'fronts/build/views/run/run.css'], FOLDERS);
  assert.deepEqual(got.map((e) => e.args), [['--view', 'run'], ['--view', 'board']]);
  assert.deepEqual(got.map((e) => e.name), ['run-derived', 'board-derived']);
  assert.ok(got.every((e) => e.caption));
});

test('no screen for files outside a views folder or outside the UI folders', () => {
  assert.deepEqual(viewScreens(['packages/ui-kit/style.css', 'packages/engine/views/x/a.js', 'fronts/build/views/run.js'], FOLDERS), []);
  assert.deepEqual(viewScreens(undefined, FOLDERS), []);
  assert.deepEqual(viewScreens(['fronts/build/views/run/run.js'], []), []);
});

test('viewOf: the views folder at a folder\'s root or one folder below (a front), not deeper', () => {
  assert.equal(viewOf('packages/ui-kit/views/settings/a.js', FOLDERS), 'settings');
  assert.equal(viewOf('fronts\\build\\views\\run\\run.js', FOLDERS), 'run');
  assert.equal(viewOf('fronts/build/x/views/run/run.js', FOLDERS), null);
  assert.equal(viewOf('packages/engine/views/x/a.js', FOLDERS), null);
});

test('uiFilesWithoutView: the UI files no screen comes from (a mixed change keeps its stylesheet)', () => {
  const files = ['packages/ui-kit/style.css', 'fronts/build/views/run/run.js', 'packages/engine/a.js'];
  assert.deepEqual(uiFilesWithoutView(files, FOLDERS), ['packages/ui-kit/style.css']);
  assert.deepEqual(uiFilesWithoutView(['fronts/build/views/run/run.js'], FOLDERS), []);
});
