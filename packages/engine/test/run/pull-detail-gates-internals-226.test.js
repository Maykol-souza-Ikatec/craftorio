// #226 internals: a resolved gate's status in the PR detail (pull-detail.js resolvedStatus) reads a yes/no gate's
// `approved` and a choice gate's `choice`; and the one rule of the run that opened a PR (run-pr.js runOfPull).
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolvedStatus } = require('../../domains/run/pull-detail');
const { runOfPull } = require('../../domains/run/run-pr');

test('#226 a refused answer is a failed gate, any other answer an approved one', () => {
  const answers = [
    { approved: true },
    { approved: false },
    { choice: 'approve' },
    { choice: 'continue' },
    { choice: 'changes' },
    { choice: 'stop' },
    { choice: 'retry' },
  ];
  assert.deepEqual(answers.map(resolvedStatus), ['approved', 'failed', 'approved', 'approved', 'failed', 'failed', 'approved']);
});

test('#226 the run of a PR is the first (newest) run whose PR has the same URL, whatever the case or a trailing slash', () => {
  const runs = [
    { runId: 'b', pr: { url: 'https://github.com/o/r/pull/7/' } },
    { runId: 'a', pr: { url: 'https://github.com/o/r/pull/7' } },
  ];
  assert.deepEqual([runOfPull(runs, 'https://github.com/O/R/pull/7')?.runId, runOfPull(runs, 'https://github.com/o/r/pull/8')], ['b', null]);
});
