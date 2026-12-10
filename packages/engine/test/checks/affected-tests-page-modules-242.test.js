// A page test reaches the files of the modules it loads (#242): packages/engine/engine/affected-tests.js
// selects, for a change to a page script, the page tests that load its module of fronts/modules.json
// (the base layers are loaded by every page test), and not the page tests that name only other screens.
// Replaces the pins of the gap (affected-tests-page-scripts-242.test.js: toast.js selected no page test).
// The module-named page test is packages/ui-kit/test/composition/page-modules-242.test.js: it loads only
// build/backlog and plan/discovery.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { affectedTests } = require('../../engine/affected-tests');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const MODULE_TEST = 'packages/ui-kit/test/composition/page-modules-242.test.js';
const usesPageHarness = (rel) => /renderer-app-harness|agent-chat-page-harness|discovery-board-harness/.test(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const select = (file) => affectedTests({ root: ROOT, base: 'HEAD', changed: [file] });

test('#242 affectedTests: a change to the design kit\'s toast.js selects the page tests (every page test loads the base layers)', () => {
  const sel = select('packages/ui-kit/toast.js');
  assert.equal(sel.mode, 'affected');
  const pageTests = sel.files.filter(usesPageHarness);
  assert.equal(pageTests.includes(MODULE_TEST), true, `${MODULE_TEST} not selected`);
  assert.equal(pageTests.length > 100, true, `${pageTests.length} page tests`);
});

test('#242 affectedTests: a change to a backlog script selects the page test that loads build/backlog', () => {
  const sel = select('fronts/build/views/backlog/backlog.js');
  assert.equal(sel.files.includes(MODULE_TEST), true, `${MODULE_TEST} not selected`);
});

test('#242 affectedTests: a change to a discovery script selects the page test that loads plan/discovery', () => {
  const sel = select('fronts/plan/views/discovery/discovery.js');
  assert.equal(sel.files.includes(MODULE_TEST), true, `${MODULE_TEST} not selected`);
});

const BOARD_TEST = 'fronts/plan/test/discovery/discovery-board-modules-242.test.js';

test('#242 affectedTests: a change to index.html reaches every page test, the module-named ones too', () => {
  const sel = select('apps/desktop/renderer/index.html');
  assert.equal(sel.files.includes(MODULE_TEST), true, `${MODULE_TEST} not selected`);
  assert.equal(sel.files.includes(BOARD_TEST), true, `${BOARD_TEST} not selected`);
  assert.equal(sel.files.filter(usesPageHarness).length > 100, true);
});

test('#242 affectedTests: a change to packages/contract/module-contracts.json selects no page test', () => {
  const sel = select('packages/contract/module-contracts.json');
  // this file names module-contracts.json and the harnesses itself: selected by name, not as a page test
  const self = path.relative(ROOT, __filename).split(path.sep).join('/');
  assert.deepEqual(sel.files.filter((f) => f !== self).filter(usesPageHarness), []);
});

test('#242 affectedTests: a plan/inbox script selects the discovery board\'s tests (its harness loads plan/inbox); a releases script does not', () => {
  assert.equal(select('fronts/plan/views/inbox/inbox.js').files.includes(BOARD_TEST), true, `${BOARD_TEST} not selected`);
  assert.equal(select('fronts/build/views/releases/releases.js').files.includes(BOARD_TEST), false, `${BOARD_TEST} selected`);
});

test('#242 affectedTests: a change to another screen (build/releases) does not select a page test that loads only backlog and discovery', () => {
  const sel = select('fronts/build/views/releases/releases.js');
  assert.equal(sel.mode, 'affected');
  assert.equal(sel.files.includes(MODULE_TEST), false, `${MODULE_TEST} selected`);
});
