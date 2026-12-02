// #230 internals: a GitLab job's status → its check bucket, a job page → its id, a runner's trace → its readable end
const test = require('node:test');
const assert = require('node:assert/strict');
const gitlab = require('@craftorio/shared/platforms/gitlab');
const { traceExcerpt } = require('../../domains/run/pull-detail');

test('#230 jobBucket: failed / canceled fail, success passes, skipped and manual did not run, the rest waits', () => {
  const statuses = ['failed', 'canceled', 'success', 'skipped', 'manual', 'running', 'pending', 'created', ''];
  assert.deepEqual(statuses.map(gitlab.jobBucket), ['fail', 'fail', 'pass', 'skipping', 'skipping', 'pending', 'pending', 'pending', 'pending']);
});

test('#230 jobIdOf reads a job page\'s id, on gitlab.com and a self-hosted server; anything else is null', () => {
  assert.deepEqual(
    ['https://gitlab.com/acme/shop/-/jobs/9141', 'https://git.example.org/g/sub/app/-/jobs/12?x=1', 'https://gitlab.com/acme/shop/-/pipelines/614', ''].map(gitlab.jobIdOf),
    ['9141', '12', null, null],
  );
});

test('#230 traceExcerpt drops ANSI escapes and section markers, keeps what a terminal shows after a carriage return', () => {
  const trace = [
    '\u001b[0KRunning with gitlab-runner 17.5.0',
    'section_start:1:step_script\r\u001b[0K\u001b[36;1mExecuting "step_script"\u001b[0;m',
    'Downloading 10%\rDownloading 100%',
    'section_end:2:step_script\r\u001b[0K',
    '\u001b[31;1mERROR: Job failed: exit code 1\u001b[0;m',
    '',
    '',
  ].join('\n');
  assert.equal(traceExcerpt(trace), ['Running with gitlab-runner 17.5.0', 'Executing "step_script"', 'Downloading 100%', '', 'ERROR: Job failed: exit code 1'].join('\n'));
  assert.equal(traceExcerpt(''), null);
});

test('#230 traceExcerpt keeps only the last 40 lines (where the error is)', () => {
  const out = traceExcerpt(Array.from({ length: 100 }, (_, i) => `line ${i}`).join('\n'));
  assert.deepEqual([out.split('\n').length, out.split('\n')[0], out.split('\n').pop()], [40, 'line 60', 'line 99']);
});
