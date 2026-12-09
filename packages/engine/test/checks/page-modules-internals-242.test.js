// #242 review round: the page loader calls read by the test selection (test-reads.js pageLoadsOf) take
// only the first argument's own `modules`, and a glob list with `!` exclusions (packages/shared/globs.js
// globListMatcher) is the rule of fronts/modules.json and e2e-suites.json's everyScreen.
const test = require('node:test');
const assert = require('node:assert/strict');
const { pageLoadsOf } = require('../../engine/test-reads');
const { globListMatcher } = require('@craftorio/shared/globs');

const loaders = ['loadApp'];

test('#242 pageLoadsOf: a `modules` nested in another option is not the page', () => {
  const text = "loadApp({ api: { cityModel: async () => ({ modules: ['a', 'b'] }) } });";
  assert.deepEqual(pageLoadsOf(text, { loaders }), { calls: 1, modules: [], whole: true });
});

test('#242 pageLoadsOf: the first argument\'s own `modules` names the modules', () => {
  const text = "loadApp({ api: { x: () => ({ modules: ['z'] }) }, modules: ['build/backlog', 'plan/inbox'] });";
  assert.deepEqual(pageLoadsOf(text, { loaders }), { calls: 1, modules: ['build/backlog', 'plan/inbox'], whole: false });
});

test('#242 globListMatcher: a plain glob takes a file, a `!glob` leaves it out, no plain glob takes nothing', () => {
  const m = globListMatcher(['packages/shared/**', '!packages/shared/i18n/**']);
  assert.equal(m.test('packages/shared/run-progress.js'), true);
  assert.equal(m.test('packages/shared/i18n/en.json'), false);
  assert.equal(m.test('packages/ui-kit/toast.js'), false);
  assert.equal(globListMatcher(['!**/test/**']).test('a.js'), false);
  assert.equal(globListMatcher(undefined).test('a.js'), false);
});
