// #447 regression, written before the fix: after the developer pushes a CI fix (the `ci` step's `delegate:`
// transition back to `ci`), the engine must go to the model-free wait (`wait: probe: pr_checks`, the #402 PR
// watcher) on the new head, never re-enter the ci agent while the new checks still run. Before the fix,
// pollStep skipped the probe whenever the step had a delegate_result, so a ci_pusher session started at once
// (the rehearsal of 2026-12-08: it guessed `failure_class: infra` without a log, then supervisor + another turn).
// Seams: WorkflowRun with an injected `probe` (as test/pr-watcher-wait-402.test.js), fixtures/wait.yaml, its events.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WorkflowRun } = require('../engine/workflow');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = process.env.CRAFTORIO_MOCK_DELAY_SCALE || '0.05';

const FIXTURE = path.join(__dirname, 'fixtures', 'wait.yaml');
const TEST_LOG = 'not ok 3 - adds two numbers\nAssertionError [ERR_ASSERTION]: Expected values to be strictly equal:\n2 !== 3';

const job = (name, status, conclusion = null, log = null) => ({ id: name, name, status, conclusion, log_available: !!log, log });
const snap = (over = {}) => ({ state: 'open', head: 'a1', base: { ref: 'main', head: 'b1' }, behind: false, conflict: false, jobs: [], comments: [], ...over });

test('#447 after the developer\'s CI fix push the ci step waits on the new head\'s checks, no agent turn while a job runs', { timeout: 60000 }, async (t) => {
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-447-'));
  t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }));
  const probes = [
    // head a1: quick failed with its log, slow passed → the agent is woken once and answers failed (a code failure)
    { state: 'failed', detail: 'checks failed: quick', snapshot: snap({ jobs: [job('quick', 'completed', 'failure', TEST_LOG), job('slow', 'completed', 'success')] }) },
    // head a2 (the developer's fix): quick passed, slow still running → a poll, nothing for any agent
    { state: 'pending', detail: '1 of 2 checks still running', snapshot: snap({ head: 'a2', jobs: [job('quick', 'completed', 'success'), job('slow', 'in_progress')] }) },
    { state: 'passed', detail: 'all 2 checks passed', snapshot: snap({ head: 'a2', jobs: [job('quick', 'completed', 'success'), job('slow', 'completed', 'success')] }) },
  ];
  let i = 0;
  const run = new WorkflowRun({
    file: FIXTURE, inputs: {}, mock: true, runsDir,
    // ci turns: open the PR (pending), the woken turn (failed → developer), then (bug only) the re-entered turn
    mockSequences: { ci_status: ['pending', 'failed', 'pending'], state: ['ready'] },
    probe: async (args) => (args.baseline ? {} : (args.probe === 'pr_checks' ? probes[Math.min(i++, probes.length - 1)] : { state: 'pending', detail: 'open' })),
  });
  const events = [];
  run.on('event', (ev) => {
    events.push(ev);
    if (ev.type === 'approval.requested') setImmediate(() => run.resolveApproval(ev.approval_id, false));
  });
  await run.start();
  const finished = events.find((e) => e.type === 'workflow.finished');
  assert.equal(finished.status, 'success', finished.error);

  const sent = (step) => events.filter((e) => e.type === 'session.message_sent' && e.step_id === step);
  assert.equal(sent('ci:delegate').length, 1, 'one delegation to the developer for the failure');
  const delegatedAt = events.indexOf(sent('ci:delegate')[0]);
  const after = events.slice(delegatedAt + 1).filter((e) => (e.type === 'session.message_sent' && e.step_id === 'ci') || (e.type === 'step.probe' && e.step_id === 'ci'));
  assert.equal(after[0]?.type, 'step.probe', `after the fix push the watcher reads the new head first, got ${after.map((e) => e.type).join(', ')}`);
  assert.equal(after[0]?.action, 'poll', 'a new head with a job still running is a poll');
  assert.equal(sent('ci').length, 2, 'ci agent turns: opening the PR and the failure only; none after the fix push');
});
