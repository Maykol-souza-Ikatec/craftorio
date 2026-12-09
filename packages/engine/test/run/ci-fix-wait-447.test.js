// #447 regression, written before the fix: after the developer pushes a CI fix (the `ci` step's `delegate:`
// transition back to `ci`), the engine must go to the model-free wait (`wait: probe: pr_checks`, the #402 PR
// watcher) on the new head, never re-enter the ci agent while the new checks still run. Before the fix,
// pollStep skipped the probe whenever the step had a delegate_result, so a ci_pusher session started at once
// (the rehearsal of 2026-12-08: it guessed `failure_class: infra` without a log, then supervisor + another turn).
// Then: a code failure on the new head wakes the agent once (one more delegation), an infrastructure failure is
// re-run once by the engine (no agent), and a head that never moves (nothing pushed) calls the agent after a few polls.
// Seams: WorkflowRun with an injected `probe` (as test/pr-watcher-wait-402.test.js), fixtures/wait.yaml, its events.
require('../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WorkflowRun } = require('../../engine/workflow');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = process.env.CRAFTORIO_MOCK_DELAY_SCALE || '0.05';

const FIXTURE = path.join(__dirname, '..', 'fixtures', 'wait.yaml');
const TEST_LOG = 'not ok 3 - adds two numbers\nAssertionError [ERR_ASSERTION]: Expected values to be strictly equal:\n2 !== 3';
const INFRA_LOG = 'The self-hosted runner: ci-runner-3 lost communication with the server.';

const job = (name, status, conclusion = null, log = null) => ({ id: name, name, status, conclusion, log_available: !!log, log });
const snap = (over = {}) => ({ state: 'open', head: 'a1', base: { ref: 'main', head: 'b1' }, behind: false, conflict: false, jobs: [], comments: [], ...over });
const read = (state, detail, head, jobs) => ({ state, detail, snapshot: snap({ head, jobs }) });
// head a1: quick failed with its log, slow passed → the agent is woken once and answers failed (a code failure)
const FIRST_FAILURE = read('failed', 'checks failed: quick', 'a1', [job('quick', 'completed', 'failure', TEST_LOG), job('slow', 'completed', 'success')]);
// head a2 (the developer's fix): quick passed, slow still running
const SLOW_RUNNING = read('pending', '1 of 2 checks still running', 'a2', [job('quick', 'completed', 'success'), job('slow', 'in_progress')]);
const GREEN = read('passed', 'all 2 checks passed', 'a2', [job('quick', 'completed', 'success'), job('slow', 'completed', 'success')]);

async function runCi(t, { probes, ciStatus, machine, longDelegation = false }) {
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-447-'));
  t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }));
  let i = 0;
  const run = new WorkflowRun({
    file: FIXTURE, inputs: {}, mock: true, runsDir, ...(machine ? { machine } : {}),
    mockSequences: { ci_status: ciStatus, state: ['ready'] },
    probe: async (args) => (args.baseline ? {} : (args.probe === 'pr_checks' ? probes[Math.min(i++, probes.length - 1)] : { state: 'pending', detail: 'open' })),
  });
  const events = [];
  run.on('event', (ev) => {
    events.push(ev);
    if (ev.type === 'approval.requested') setImmediate(() => run.resolveApproval(ev.approval_id, false));
    // `longDelegation`: the developer's turn outlasts the wait's grace (fixtures/wait.yaml: 1h), as a real fix
    // that takes over 10 minutes does: the ci step's last turn is dated two hours back when the delegation starts
    if (longDelegation && ev.type === 'log' && /^ci delegated to /.test(ev.message || '')) run.ctx.steps.ci.lastAgentAt = Date.now() - 2 * 3600 * 1000;
  });
  await run.start();
  const sent = (step) => events.filter((e) => e.type === 'session.message_sent' && e.step_id === step);
  // the ci step's agent turns and watcher reads after the first delegation, in order
  const afterFix = () => {
    const at = events.indexOf(sent('ci:delegate')[0]);
    return events.slice(at + 1).filter((e) => (e.type === 'session.message_sent' && e.step_id === 'ci') || (e.type === 'step.probe' && e.step_id === 'ci'));
  };
  const shown = (list) => list.map((e) => (e.type === 'step.probe' ? `probe:${e.action}` : 'turn')).join(', ');
  return { events, sent, afterFix, shown, finished: events.find((e) => e.type === 'workflow.finished') };
}

test('#447 after the developer\'s CI fix push the ci step waits on the new head\'s checks, no agent turn while a job runs', { timeout: 60000 }, async (t) => {
  const { sent, afterFix, shown, finished } = await runCi(t, {
    // ci turns: open the PR (pending), the woken turn (failed → developer), then (bug only) the re-entered turn
    ciStatus: ['pending', 'failed', 'pending'],
    probes: [FIRST_FAILURE, SLOW_RUNNING, GREEN],
  });
  assert.equal(finished.status, 'success', finished.error);
  assert.equal(sent('ci:delegate').length, 1, 'one delegation to the developer for the failure');
  const after = afterFix();
  assert.equal(after[0]?.type, 'step.probe', `after the fix push the watcher reads the new head first, got ${shown(after)}`);
  assert.equal(after[0]?.action, 'poll', 'a new head with a job still running is a poll');
  assert.equal(shown(after), 'probe:poll, probe:output', 'the new head is polled until green, then ci finishes with no agent');
  assert.equal(sent('ci').length, 2, 'ci agent turns: opening the PR and the failure only; none after the fix push');
});

test('#447 a new head with no check yet after a long fix is polled: the grace starts at the developer\'s push, not at the ci step\'s last turn', { timeout: 60000 }, async (t) => {
  const noCheckYet = { state: 'none', detail: 'no check registered on the head commit yet', snapshot: snap({ head: 'a2', jobs: [] }) };
  const { sent, afterFix, shown, finished } = await runCi(t, {
    longDelegation: true,
    ciStatus: ['pending', 'failed', 'pending'],
    probes: [FIRST_FAILURE, noCheckYet, SLOW_RUNNING, GREEN],
  });
  assert.equal(finished.status, 'success', finished.error);
  assert.equal(shown(afterFix()), 'probe:poll, probe:poll, probe:output', 'no agent while the new head has no check yet, within the grace since the push');
  assert.equal(sent('ci').length, 2);
});

test('#447 a failed job without its log on the new head is waited for; its failure with the log wakes the agent once (one more delegation)', { timeout: 60000 }, async (t) => {
  const quickNoLog = read('failed', 'checks failed: quick', 'a2', [job('quick', 'completed', 'failure'), job('slow', 'in_progress')]);
  const quickWithLog = read('failed', 'checks failed: quick', 'a2', [job('quick', 'completed', 'failure', TEST_LOG), job('slow', 'completed', 'success')]);
  const { sent, afterFix, shown, finished } = await runCi(t, {
    ciStatus: ['pending', 'failed', 'failed', 'pending'],
    probes: [FIRST_FAILURE, quickNoLog, quickWithLog, read('passed', 'all 2 checks passed', 'a3', GREEN.snapshot.jobs)],
  });
  assert.equal(finished.status, 'success', finished.error);
  assert.equal(shown(afterFix()), 'probe:poll, probe:agent, turn, probe:output', 'no guess while the log is missing; one turn once it is there');
  assert.equal(sent('ci:delegate').length, 2, 'one more delegation, for the new failure');
  assert.equal(sent('ci').length, 3);
});

test('#447 an infrastructure failure on the fix\'s head is re-run once by the engine, no agent; failing again ends with wait.infra_output', { timeout: 60000 }, async (t) => {
  const { simulated } = require('../../engine/machine-actions');
  const reruns = [];
  const machine = simulated();
  machine.rerunJobs = async (args) => { reruns.push(args); return {}; };
  const slowInfra = read('failed', 'checks failed: slow', 'a2', [job('quick', 'completed', 'success'), job('slow', 'completed', 'failure', INFRA_LOG)]);
  const { events, sent, afterFix, shown, finished } = await runCi(t, {
    machine,
    ciStatus: ['pending', 'failed', 'pending'],
    probes: [FIRST_FAILURE, SLOW_RUNNING, slowInfra, SLOW_RUNNING, slowInfra],
  });
  assert.equal(finished.status, 'failed', 'the test rejects the stuck gate');
  assert.equal(reruns.length, 1, 'the failed job is re-run once');
  assert.equal(shown(afterFix()), 'probe:poll, probe:poll, probe:poll, probe:output', 'no agent turn after the fix push');
  assert.equal(sent('ci').length, 2);
  assert.equal(sent('ci:delegate').length, 1);
  const done = events.filter((e) => e.type === 'step.finished' && e.step_id === 'ci' && e.probe).at(-1);
  assert.equal(done?.output?.failure_class, 'infra');
});

test('#447 a fix that never reaches the PR/MR (its head does not move) calls the agent after a few polls, saying so', { timeout: 60000 }, async (t) => {
  const { afterFix, shown, finished } = await runCi(t, {
    ciStatus: ['pending', 'failed', 'pending'],
    probes: [FIRST_FAILURE, FIRST_FAILURE, FIRST_FAILURE, FIRST_FAILURE, GREEN],
  });
  assert.equal(finished.status, 'success', finished.error);
  const after = afterFix();
  assert.equal(shown(after), 'probe:poll, probe:poll, probe:agent, turn, probe:output');
  assert.match(after[2].reason, /the developer's fix did not reach the PR\/MR: its head is still a1/);
});
