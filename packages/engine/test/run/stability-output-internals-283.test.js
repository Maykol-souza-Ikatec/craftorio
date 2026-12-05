// #283: stabilityOutput (run/suite-round-state.js), the stability check's verdict from its runs: a file
// runSuite reran alone after it failed (#146, the run's `flaky`) failed in that run; a run that could
// not run (blocked, not_run) neither fails nor passes a file.
const test = require('node:test');
const assert = require('node:assert/strict');
const { stabilityOutput } = require('../../engine/run/suite-round-state');

const FILES = ['test/a.test.js', 'test/b.test.js'];
const pass = (extra = {}) => ({ status: 'pass', failures: [], flaky: [], message: 'ok', ...extra });

test('#283 three clean runs pass with runs: 3 and no flaky file', () => {
  const out = stabilityOutput([pass(), pass(), pass()], FILES, 3);
  assert.equal(out.status, 'pass');
  assert.equal(out.runs, 3);
  assert.deepEqual(out.flaky, []);
});

test('#283 a file that failed and passed alone (#146) in one run is flaky, although that run says pass', () => {
  const rerun = pass({ flaky: [{ file: 'test/b.test.js', failures: [{ test: 'x', file: 'test/b.test.js' }], alone: {} }] });
  const out = stabilityOutput([pass(), rerun, pass()], FILES, 3);
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.flaky, ['test/b.test.js']);
  assert.match(out.message, /flaky/);
});

test('#283 a blocked run between two passing runs flags no file as flaky and keeps its own status', () => {
  const blocked = { status: 'blocked', failures: [{ test: 'env', file: '' }], flaky: [], message: 'blocked: missing tool' };
  const out = stabilityOutput([pass(), blocked, pass()], FILES, 3);
  assert.equal(out.status, 'blocked');
  assert.deepEqual(out.flaky, []);
});

test('#283 a failed run naming none of the files fails them all: with a passing run they are flaky', () => {
  const failed = { status: 'fail', failures: [{ test: '(unrecognized failure)', file: '' }], flaky: [], message: 'fail' };
  const out = stabilityOutput([pass(), failed], FILES, 3);
  assert.equal(out.status, 'fail');
  assert.deepEqual(out.flaky, FILES);
});
