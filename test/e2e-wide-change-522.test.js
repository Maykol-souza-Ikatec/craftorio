// Regression tests for #522: a change in code every screen loads (packages/shared/, packages/ui-kit/)
// selected no E2E suite at all (scripts/e2e-screens.js selectE2e maps files to suites by their
// `sources` only, and packages/shared belongs to none), so the wide probe #508 ran no E2E. Such a change
// selects every suite and says why; an engine-only change keeps the smoke set; a change in one screen
// keeps only its suite (the #507 case).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const { selectE2e } = require('../scripts/e2e-screens');
const { affected } = require('../scripts/e2e-affected');
const { readSuites } = require('../scripts/e2e-inventory');

const allSuites = () => readSuites(ROOT).map((s) => s.suite).sort();
// the suites a grep runs, read the way Playwright reads it: a regex tested against a test's title
const ranBy = (grep) => allSuites().filter((s) => new RegExp(grep).test(`x.feature.spec.js › X › Y @screen-${s}`));
const SMOKE = 'start.feature.spec.js › Start › Start a run @smoke';

test('#522 a packages/shared change (the #508 probe) selects every E2E suite and says why', () => {
  const file = 'packages/shared/run-inputs.js';
  const sel = selectE2e({ root: ROOT, files: [file, 'packages/shared/test/run-inputs-boolean-508.test.js'] });
  assert.deepEqual(ranBy(sel.grep), allSuites(), 'every suite of e2e-suites.json runs');
  assert.ok(new RegExp(sel.grep).test(SMOKE), 'the smoke set still runs');
  assert.ok(JSON.stringify(sel).includes(file), 'the selection names the file that made it wide');
});

test('#522 a packages/ui-kit change selects every E2E suite', () => {
  const sel = selectE2e({ root: ROOT, files: ['packages/ui-kit/button.js'] });
  assert.deepEqual(ranBy(sel.grep), allSuites());
});

test('#522 CI: a packages/shared change never leaves the e2e job with nothing to run', () => {
  const res = affected({ root: ROOT, files: ['packages/shared/run-inputs.js'] });
  assert.equal(res.count, allSuites().length, res.lines.join('\n'));
});

test('#522 an engine-only change runs the smoke set, not zero scenarios', () => {
  // engine code no screen's `sources` name (packages/engine/domains/seed/** is a screen's source)
  const sel = selectE2e({ root: ROOT, files: ['packages/engine/engine/suite-step.js'] });
  assert.deepEqual(ranBy(sel.grep), []);
  assert.ok(new RegExp(sel.grep).test(SMOKE));
});

test('#522 a change in one screen (the #507 probe) still selects only its suite', () => {
  const sel = selectE2e({ root: ROOT, files: ['fronts/analyser/views/project/project-seeds.js'] });
  assert.deepEqual(sel.suites.map((s) => s.suite), ['reports-and-analyses']);
  assert.deepEqual(ranBy(sel.grep), ['reports-and-analyses']);
});
