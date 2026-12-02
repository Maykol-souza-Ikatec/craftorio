// #218 internals: e2e.js joins the chosen suites to the --grep it passes on, --screens maps names
// directly, a changed feature file selects its own suite, and the release's `-- --all-lanes`
// command still takes the failed feature files (suite-step.js filteredCommand, #324).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { withSuites } = require('../scripts/e2e');
const { selectE2e, suiteLines } = require('../scripts/e2e-screens');
const { filteredCommand } = require('../packages/engine/engine/suite-step');

const ROOT = path.join(__dirname, '..');

test('#218 withSuites joins the suite tags to the --grep given', () => {
  assert.deepEqual(withSuites(['--grep', '@issue-218(?![0-9])|@smoke'], ['roadmap']),
    ['--grep', '@issue-218(?![0-9])|@smoke|@screen-roadmap(?![-a-z])']);
  assert.deepEqual(withSuites(['--grep=@smoke'], ['inbox']), ['--grep=@smoke|@screen-inbox(?![-a-z])']);
});

test('#218 withSuites without a --grep selects the suites and the smoke set, never the whole suite', () => {
  assert.deepEqual(withSuites([], ['inbox']), ['--grep', '@screen-inbox(?![-a-z])|@smoke']);
  assert.deepEqual(withSuites(['--workers=1'], []), ['--workers=1', '--grep', '@smoke']);
  assert.deepEqual(withSuites(['--grep', '@smoke'], []), ['--grep', '@smoke']);
});

test('#218 --screens names suites directly; an unknown one is not chosen', () => {
  const sel = selectE2e({ root: ROOT, files: [], screens: ['backlog', 'nope'] });
  // backlog is split into sub-suites (#223): its name selects all of them
  assert.deepEqual(sel.suites, [{ suite: 'backlog-board', files: [] }, { suite: 'backlog-local', files: [] }]);
});

test('#218 a changed feature file selects its own suite', () => {
  const sel = selectE2e({ root: ROOT, files: ['fronts/plan/features/inbox/x.feature'] });
  assert.deepEqual(sel.suites.map((s) => s.suite), ['inbox']);
});

test('#218 the log lines name each suite and its files, or smoke only', () => {
  assert.deepEqual(suiteLines([{ suite: 'roadmap', files: ['a.js', 'b.js'] }]), ['E2E: suite @screen-roadmap (a.js, b.js)']);
  assert.match(suiteLines([])[0], /smoke only/);
});

test('#218 the release command with --all-lanes still takes the failed feature files', () => {
  assert.equal(filteredCommand('npm run test:e2e -- --all-lanes', ['features/a.feature']), 'npm run test:e2e -- --all-lanes features/a.feature');
  assert.equal(filteredCommand('npm run test:e2e -- --changed "main" --grep "@smoke"', ['features/a.feature']), null);
});
