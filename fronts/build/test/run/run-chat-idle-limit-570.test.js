// #570: a suite round without a step timeout has no limit on its total time, only an idle limit. The
// run chat's orchestrator message reads it from the engine's `suite: … (round n, idle limit N min, log
// …)` line and from step.log's `stall_ms` (fronts/build/views/runchat/run-chat-model.js `stallMin`),
// and still reads a step's own `timeout N min` (#795).
const test = require('node:test');
const assert = require('node:assert/strict');
const { RunChatModel } = require('../../views/runchat/run-chat-model.js');

const T = (min, sec = 0) => new Date(Date.UTC(2026, 11, 10, 10, min, sec)).toISOString();

function chatOf(events) {
  const model = new RunChatModel();
  for (const ev of events) model.apply(ev);
  return model;
}
const orch = (model, step) => model.items.filter((it) => it.kind === 'orchestrator' && it.step === step);

const START = [
  { seq: 1, type: 'workflow.started', run_id: 'r1', workflow: 'feature', inputs: { task: 'Fix #570' }, ts: T(0) },
  { seq: 2, type: 'step.transition', from: 'develop', to: 'e2e', ts: T(1) },
  { seq: 3, type: 'step.started', step_id: 'e2e', visit: 1, iteration: 1, step_type: 'suite', agent: null, ts: T(1) },
];

test('#570 the run chat reads a suite round\'s idle limit from the engine\'s line, with no timeout', () => {
  const chat = chatOf([...START,
    { seq: 4, type: 'step.log', step_id: 'e2e', path: 'logs/e2e-1.log', command: 'npm run test:e2e', ts: T(1, 1) },
    { seq: 5, type: 'log', level: 'info', message: 'suite: npm run test:e2e (round 1, idle limit 10 min, log logs/e2e-1.log)', ts: T(1, 2) },
  ]);
  const [msg] = orch(chat, 'e2e');
  assert.equal(msg.state, 'running');
  assert.equal(msg.round, 1);
  assert.equal(msg.log, 'logs/e2e-1.log');
  assert.equal(msg.stallMin, 10);
  assert.ok(!msg.timeoutMin, 'no limit on the total time');
});

test('#570 the run chat reads the idle limit from step.log, and a step\'s own timeout still as a timeout', () => {
  const idle = chatOf([...START, { seq: 4, type: 'step.log', step_id: 'e2e', path: 'logs/e2e-1.log', command: 'npm run test:e2e', stall_ms: 600e3, ts: T(1, 1) }]);
  assert.equal(orch(idle, 'e2e')[0].stallMin, 10);
  const own = chatOf([...START, { seq: 4, type: 'log', level: 'info', message: 'suite: npm run test:e2e (round 1, timeout 45 min, log logs/e2e-1.log)', ts: T(1, 2) }]);
  assert.equal(orch(own, 'e2e')[0].timeoutMin, 45);
});
