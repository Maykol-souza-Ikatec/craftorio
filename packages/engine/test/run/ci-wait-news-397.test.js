// #397: the `ci` step (wait: probe: pr_checks) calls an agent only when there is something new for it.
// A failed GitHub check while another still runs does not end the wait (its log is not served yet),
// after a failure was handed over a poll with the same PR fingerprint makes no model call, and a
// runner failure is re-run once by the engine (gh run rerun --failed) before an agent is called.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ghPrState, mergeableState, runnerFailure, withRunnerFailure } = require('../../engine/probes');
const { WorkflowRun } = require('../../engine/workflow');
const github = require('@craftorio/shared/platforms/github');
const pullDetail = require('../../domains/run/pull-detail');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = process.env.CRAFTORIO_MOCK_DELAY_SCALE || '0.05';

const check = (name, status, conclusion = '', job = 0) => ({
  __typename: 'CheckRun', name, status, conclusion, completedAt: status === 'COMPLETED' ? '2026-12-07T19:00:00Z' : null,
  detailsUrl: `https://github.com/acme/app/actions/runs/123/job/${job}`,
});
const pr = (rollup) => ({ state: 'OPEN', mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', headRefOid: 'abc', statusCheckRollup: rollup });
const target = { platform: 'gh', host: 'github.com', repo: 'acme/app', kind: 'pr', id: 42 };
const RUNNER_LOG = 'db\tInitialize containers\tError response from daemon: failed to set up container networking: driver failed programming external connectivity on endpoint';

test('ghPrState: a failed check while another still runs keeps the wait going (#397)', () => {
  const r = ghPrState(pr([check('db', 'COMPLETED', 'FAILURE'), check('front', 'IN_PROGRESS')]));
  assert.notEqual(r.state, 'failed', 'the failed job\'s log is not served while the run is in progress');
  assert.notEqual(r.state, 'passed');
  assert.equal(r.state, 'failing');
  assert.match(r.detail, /db/);
  assert.equal(mergeableState(r).state, 'failed', 'a failing check still blocks a merge');
});

test('ghPrState: every check done with one failure is failed (#397)', () => {
  const r = ghPrState(pr([check('db', 'COMPLETED', 'FAILURE'), check('front', 'COMPLETED', 'SUCCESS')]));
  assert.equal(r.state, 'failed');
  assert.match(r.detail, /db/);
});

test('ghPrState: the same job failing again after a re-run changes the fingerprint (#397)', () => {
  const first = ghPrState(pr([check('db', 'COMPLETED', 'FAILURE'), check('front', 'COMPLETED', 'SUCCESS')]));
  const again = ghPrState(pr([{ ...check('db', 'COMPLETED', 'FAILURE'), completedAt: '2026-12-07T19:09:00Z' }, check('front', 'COMPLETED', 'SUCCESS')]));
  assert.notEqual(again.fingerprint, first.fingerprint);
});

test('runnerFailure: runner errors match, code failures do not (#397)', () => {
  assert.match(runnerFailure(RUNNER_LOG), /failed to set up container networking/);
  assert.ok(runnerFailure('##[error]The runner has received a shutdown signal.'));
  assert.equal(runnerFailure('FAIL src/app.test.js\n  expected 2, received 3'), null);
  assert.equal(runnerFailure(''), null);
});

test('withRunnerFailure: every failed job with a runner error → runner_failed with the re-run; else failed (#397)', async () => {
  const p = pr([check('db', 'COMPLETED', 'FAILURE', 7), check('front', 'COMPLETED', 'SUCCESS', 8)]);
  const r = await withRunnerFailure(ghPrState(p), p, target, async (ids) => (ids.run === '123' && ids.job === '7' ? RUNNER_LOG : ''));
  assert.equal(r.state, 'runner_failed');
  assert.match(r.detail, /db: .*container networking/);
  assert.deepEqual(r.reruns, [{ cli: 'gh', args: ['run', 'rerun', '123', '--failed', '--repo', 'github.com/acme/app'] }]);
  const code = await withRunnerFailure(ghPrState(p), p, target, async () => 'expected 2, received 3');
  assert.equal(code.state, 'failed');
  const unreadable = await withRunnerFailure(ghPrState(p), p, target, async () => { throw new Error('log not found'); });
  assert.equal(unreadable.state, 'failed');
  const running = pr([check('db', 'COMPLETED', 'FAILURE', 7), check('front', 'IN_PROGRESS', '', 8)]);
  assert.equal((await withRunnerFailure(ghPrState(running), running, target, async () => RUNNER_LOG)).state, 'failing', 'no log is read before the run ends');
});

test('the GitHub adapter has one definition of a check\'s run and job, its log and its re-run (#397)', () => {
  const ids = github.checkRunOf('https://github.com/acme/app/actions/runs/123/job/7');
  assert.deepEqual(ids, { run: '123', job: '7' });
  assert.equal(github.checkRunOf('https://ci.example.com/build/1'), null);
  assert.deepEqual(github.jobLogCommand(target, ids), { cli: 'gh', args: ['run', 'view', '123', '--job', '7', '--log-failed', '--repo', 'github.com/acme/app'] });
  assert.deepEqual(github.runRerunCommand(target, '123'), { cli: 'gh', args: ['run', 'rerun', '123', '--failed', '--repo', 'github.com/acme/app'] });
  assert.equal(pullDetail.checkRunOf, github.checkRunOf, 'the PR detail reads the adapter\'s, not a copy');
});

// test/fixtures/wait.yaml with mock agents and the given pr_checks answers (in order, the last one repeats)
async function runCi(t, answers, ciStatus) {
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-'));
  t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }));
  let i = 0;
  const run = new WorkflowRun({
    file: path.join(__dirname, '..', 'fixtures', 'wait.yaml'), inputs: {}, mock: true, runsDir,
    mockSequences: { ci_status: ciStatus, state: ['ready'] },
    probe: async (a) => (a.probe === 'pr_checks' ? answers[Math.min(i++, answers.length - 1)] : { state: 'open', fingerprint: 'P' }),
  });
  const events = [];
  run.on('event', (ev) => {
    events.push(ev);
    if (ev.type === 'approval.requested') setImmediate(() => run.resolveApproval(ev.approval_id, false));
  });
  await run.start();
  const finished = events.find((e) => e.type === 'workflow.finished');
  // the developer's turns are the ci step's delegations (step id `ci:delegate`)
  const turns = (step) => events.filter((e) => e.type === 'session.message_sent' && e.step_id === (step === 'dev' ? 'ci:delegate' : step)).length;
  const probes = events.filter((e) => e.type === 'step.probe' && e.step_id === 'ci').map((e) => `${e.state}:${e.action}`);
  return { events, finished, turns, probes };
}

test('wait: a failed check while another runs makes no agent call; the finished failure is handed over once (#397)', { timeout: 60000 }, async (t) => {
  const failing = { state: 'failing', detail: 'checks failed: db; waiting for 1 of 2 checks still running', fingerprint: 'F' };
  const failed = { state: 'failed', detail: 'checks failed: db', fingerprint: 'X' };
  const { finished, turns, probes } = await runCi(t, [failing, failing, failed, { state: 'passed', detail: 'all 2 checks passed', fingerprint: 'Y' }],
    ['pending', 'failed', 'pending']);
  assert.equal(finished.status, 'success', finished.error);
  assert.deepEqual(probes, ['failing:poll', 'failing:poll', 'failed:agent', 'passed:output']);
  assert.equal(turns('dev'), 1);
});

test('wait: the same failure with an unchanged fingerprint is not handed over again (#397)', { timeout: 60000 }, async (t) => {
  const failed = { state: 'failed', detail: 'checks failed: db', fingerprint: 'X' };
  const { finished, turns, probes } = await runCi(t, [failed, failed, failed, { state: 'passed', detail: 'all 2 checks passed', fingerprint: 'Y' }],
    ['pending', 'failed', 'pending', 'failed', 'pending', 'failed', 'pending']);
  assert.equal(finished.status, 'success', finished.error);
  assert.equal(probes.filter((a) => a.endsWith(':agent')).length, 1, `one hand-over, then polls without a model: ${probes.join(', ')}`);
  assert.deepEqual(probes, ['failed:agent', 'unchanged:poll', 'unchanged:poll', 'passed:output']);
  assert.equal(turns('dev'), 1, 'the developer is called once for one failure');
});

test('wait: a new failure after the hand-over (another fingerprint) calls the agent again (#397)', { timeout: 60000 }, async (t) => {
  const { finished, turns, probes } = await runCi(t, [
    { state: 'failed', detail: 'checks failed: db', fingerprint: 'X' },
    { state: 'pending', detail: '1 of 2 checks still running', fingerprint: 'P2' },
    { state: 'failed', detail: 'checks failed: db', fingerprint: 'X' },
    { state: 'passed', detail: 'all 2 checks passed', fingerprint: 'Y' },
  ], ['pending', 'failed', 'failed']); // #447: no ci turn right after a delegation
  assert.equal(finished.status, 'success', finished.error);
  assert.deepEqual(probes, ['failed:agent', 'pending:poll', 'failed:agent', 'passed:output']);
  assert.equal(turns('dev'), 2);
});

test('wait: a runner failure is re-run once by the engine, a second one reaches the agent (#397)', { timeout: 60000 }, async (t) => {
  const reruns = [{ cli: 'gh', args: ['run', 'rerun', '123', '--failed', '--repo', 'github.com/acme/app'] }];
  const runner = (fingerprint) => ({ state: 'runner_failed', detail: 'runner failure, not the code (db: failed to set up container networking)', fingerprint, head: 'abc', reruns });
  const { events, finished, turns, probes } = await runCi(t, [
    runner('R1'),
    { state: 'pending', detail: '1 of 2 checks still running', fingerprint: 'P2', head: 'abc' },
    runner('R2'),
    { state: 'passed', detail: 'all 2 checks passed', fingerprint: 'Y', head: 'def' },
  ], ['pending', 'failed', 'pending']);
  assert.equal(finished.status, 'success', finished.error);
  assert.deepEqual(probes, ['runner_failed:rerun', 'pending:poll', 'runner_failed:agent', 'passed:output']);
  const logs = events.filter((e) => e.type === 'log' && /gh run rerun 123 --failed/.test(e.message || ''));
  assert.equal(logs.length, 1, 'one re-run');
  assert.equal(turns('ci'), 2, 'no agent turn for the first runner failure, nor after the fix push (#447)');
  assert.equal(turns('dev'), 1, 'the second failure is delegated');
});

test('wait: the same runner failure read again right after the re-run is not handed over (#397)', { timeout: 60000 }, async (t) => {
  const reruns = [{ cli: 'gh', args: ['run', 'rerun', '123', '--failed', '--repo', 'github.com/acme/app'] }];
  const runner = (fingerprint) => ({ state: 'runner_failed', detail: 'runner failure, not the code (db: failed to set up container networking)', fingerprint, head: 'abc', reruns });
  const { finished, turns, probes } = await runCi(t, [
    runner('R1'),
    runner('R1'), // GitHub has not queued the job again yet
    { state: 'pending', detail: '1 of 2 checks still running', fingerprint: 'P2', head: 'abc' },
    { state: 'passed', detail: 'all 2 checks passed', fingerprint: 'Y', head: 'abc' },
  ], ['pending']);
  assert.equal(finished.status, 'success', finished.error);
  assert.deepEqual(probes, ['runner_failed:rerun', 'unchanged:poll', 'pending:poll', 'passed:output']);
  assert.equal(turns('ci'), 1, 'only the first turn (the push)');
  assert.equal(turns('dev'), 0);
});
