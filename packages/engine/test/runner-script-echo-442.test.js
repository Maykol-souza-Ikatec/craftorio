// #442: GitHub echoes a step's `run:` script in the job log, between `##[group]Run …` and `##[endgroup]`. A runner
// pattern inside that script (a retry loop's `echo "…no space left on device…"`) is not what the job printed: the
// runner-failure detection (#397 probes.js withRunnerFailure, #402 pr-watcher.js classifyFailure) reads only the
// output, so a test failure under such a script is a code failure, handed to the agent.
const test = require('node:test');
const assert = require('node:assert/strict');
const { ghPrState, runnerFailure, withRunnerFailure } = require('../engine/probes');
const { classifyFailure } = require('../engine/pr-watcher');

const check = (name, status, conclusion = '', job = 0) => ({
  __typename: 'CheckRun', name, status, conclusion, completedAt: status === 'COMPLETED' ? '2026-12-08T03:50:00Z' : null,
  detailsUrl: `https://github.com/acme/app/actions/runs/123/job/${job}`,
});
const pr = (rollup) => ({ state: 'OPEN', mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', headRefOid: 'abc', statusCheckRollup: rollup });
const target = { platform: 'gh', host: 'github.com', repo: 'acme/app', kind: 'pr', id: 42 };

// `gh run view --log-failed`: job, step and time prefixes, the script echoed in a group, then its output
const line = (text) => `explore\tCheck the file\t2026-12-08T03:50:01.0000000Z ${text}`;
const SCRIPT_LOG = [
  line('##[group]Run for i in 1 2 3; do'),
  line('\u001b[36;1mfor i in 1 2 3; do\u001b[0m'),
  line('\u001b[36;1m  docker compose up -d && break\u001b[0m'),
  line('\u001b[36;1m  echo "retrying: failed to set up container networking, no space left on device or Cannot connect to the Docker daemon"\u001b[0m'),
  line('\u001b[36;1mdone\u001b[0m'),
  line('\u001b[36;1mtest -f explore-ok.txt || { echo "explore-ok.txt is missing"; exit 1; }\u001b[0m'),
  line('shell: /usr/bin/bash -e {0}'),
  line('##[endgroup]'),
  line('explore-ok.txt is missing'),
  line('##[error]Process completed with exit code 1.'),
].join('\n');

test('#442 runnerFailure: a runner pattern only in the echoed script is not a runner failure', () => {
  assert.equal(runnerFailure(SCRIPT_LOG), null);
});

test('#442 runnerFailure: the same pattern in the output, after the echoed script, still is one', () => {
  const log = SCRIPT_LOG.replace(line('explore-ok.txt is missing'), line('Error response from daemon: failed to set up container networking'));
  assert.match(runnerFailure(log) || '', /failed to set up container networking/);
});

test('#442 classifyFailure: a test failure under a script that mentions a runner pattern is code', () => {
  assert.equal(classifyFailure(SCRIPT_LOG), 'code');
});

test('#442 withRunnerFailure: the job whose script mentions a runner pattern stays failed (the agent reads it), no re-run', async () => {
  const p = pr([check('explore', 'COMPLETED', 'FAILURE', 7)]);
  const r = await withRunnerFailure(ghPrState(p), p, target, async () => SCRIPT_LOG);
  assert.equal(r.state, 'failed', r.detail);
  assert.equal(r.reruns, undefined);
});
