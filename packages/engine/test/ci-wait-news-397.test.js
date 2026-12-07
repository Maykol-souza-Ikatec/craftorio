// #397: the `ci` step (wait: probe: pr_checks) calls an agent only when there is something new for it.
// A failed GitHub check while another still runs does not end the wait (its log is not served yet),
// and after a failure was handed over, a poll with the same PR fingerprint makes no model call.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ghPrState } = require('../engine/probes');
const { WorkflowRun } = require('../engine/workflow');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = process.env.CRAFTORIO_MOCK_DELAY_SCALE || '0.05';

const check = (name, status, conclusion = '') => ({ __typename: 'CheckRun', name, status, conclusion });
const pr = (rollup) => ({ state: 'OPEN', mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', headRefOid: 'abc', statusCheckRollup: rollup });

test('ghPrState: a failed check while another still runs keeps the wait going (#397)', () => {
  const r = ghPrState(pr([check('db', 'COMPLETED', 'FAILURE'), check('front', 'IN_PROGRESS')]));
  assert.notEqual(r.state, 'failed', 'the failed job\'s log is not served while the run is in progress');
  assert.notEqual(r.state, 'passed');
});

test('ghPrState: every check done with one failure is failed (#397)', () => {
  const r = ghPrState(pr([check('db', 'COMPLETED', 'FAILURE'), check('front', 'COMPLETED', 'SUCCESS')]));
  assert.equal(r.state, 'failed');
  assert.match(r.detail, /db/);
});

test('wait: the same failure with an unchanged fingerprint is not handed over again (#397)', { timeout: 60000 }, async (t) => {
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-'));
  t.after(() => fs.rmSync(runsDir, { recursive: true, force: true }));
  const failed = { state: 'failed', detail: 'checks failed: db', fingerprint: 'X' };
  const answers = [failed, failed, failed, { state: 'passed', detail: 'all 2 checks passed', fingerprint: 'Y' }];
  let i = 0;
  const run = new WorkflowRun({
    file: path.join(__dirname, 'fixtures', 'wait.yaml'), inputs: {}, mock: true, runsDir,
    mockSequences: { ci_status: ['pending', 'failed', 'pending', 'failed', 'pending', 'failed', 'pending'], state: ['ready'] },
    probe: async (a) => (a.probe === 'pr_checks' ? answers[Math.min(i++, answers.length - 1)] : { state: 'open', fingerprint: 'P' }),
  });
  const events = [];
  run.on('event', (ev) => {
    events.push(ev);
    if (ev.type === 'approval.requested') setImmediate(() => run.resolveApproval(ev.approval_id, false));
  });
  await run.start();
  const finished = events.find((e) => e.type === 'workflow.finished');
  assert.equal(finished.status, 'success', finished.error);
  const turns = (step) => events.filter((e) => e.type === 'session.message_sent' && e.step_id === step).length;
  const probes = events.filter((e) => e.type === 'step.probe' && e.step_id === 'ci').map((e) => e.action);
  assert.equal(probes.filter((a) => a === 'agent').length, 1, `one hand-over, then polls without a model: ${probes.join(', ')}`);
  assert.equal(turns('dev'), 1, 'the developer is called once for one failure');
});
