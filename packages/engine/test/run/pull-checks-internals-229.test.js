// #229 internals of a PR's checks (domains/run/pull-detail.js): the log excerpt (logExcerpt) and a check's workflow run
// and job read from its link (checkRunOf), and readPullChecks without a runner (no log read: log null).
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkRunOf, logExcerpt, readPullChecks } = require('../../domains/run/pull-detail');

test('#229 logExcerpt drops gh\'s job, step and time prefixes and keeps the last 40 lines', () => {
  const lines = Array.from({ length: 60 }, (_, i) => `lint\tRun npm run lint\t2026-11-20T09:00:00.0000000Z line ${i + 1}`);
  const out = logExcerpt(`${lines.join('\r\n')}\n\n`).split('\n');
  assert.deepEqual([out.length, out[0], out[39]], [40, 'line 21', 'line 60']);
});

test('#229 logExcerpt of an empty log is null; a line without prefixes is kept as it is', () => {
  assert.deepEqual([logExcerpt(''), logExcerpt('\n \n'), logExcerpt('plain\tcell')], [null, null, 'plain\tcell']);
});

test('#229 checkRunOf reads the run and the job of a GitHub Actions link, null for any other link', () => {
  assert.deepEqual(
    [checkRunOf('https://github.com/o/r/actions/runs/7001/job/8001'), checkRunOf('https://ci.example.com/build/1'), checkRunOf(null)],
    [{ run: '7001', job: '8001' }, null, null],
  );
});

test('#229 readPullChecks without a runner answers the checks with log null, the PR\'s branch, an open state and no fork', async () => {
  const reader = async () => ({
    headRefName: 'fix/x',
    statusCheckRollup: [{ name: 'lint', status: 'COMPLETED', conclusion: 'FAILURE', startedAt: '2026-11-20T09:00:00Z', completedAt: '2026-11-20T09:00:10Z', detailsUrl: 'https://github.com/o/r/actions/runs/1/job/2' }],
  });
  const r = await readPullChecks({ url: 'https://github.com/o/r/pull/3' }, { reader });
  assert.deepEqual(r, { head: 'fix/x', state: 'open', fork: false, checks: [{ name: 'lint', bucket: 'fail', durationSec: 10, url: 'https://github.com/o/r/actions/runs/1/job/2', log: null }] });
});

test('#229 readPullChecks reports a merged PR\'s state in lower case and a fork\'s branch', async () => {
  const reader = async () => ({ headRefName: 'patch-1', state: 'MERGED', isCrossRepository: true, statusCheckRollup: [] });
  const r = await readPullChecks({ url: 'https://github.com/o/r/pull/4' }, { reader });
  assert.deepEqual([r.state, r.fork, r.head, r.checks.length], ['merged', true, 'patch-1', 0]);
});
