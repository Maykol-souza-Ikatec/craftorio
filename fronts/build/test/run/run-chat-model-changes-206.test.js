// #206: RunChatModel.apply(ev) returns only the ids of the items whose rendered content changed, so the run
// chat redraws nothing for an event that changes nothing (usage-only and context-only stream events, a
// memory guard report that recovers nothing, a step.log or a PR read that repeats the last one); an event that
// changes a message still returns its id.
const test = require('node:test');
const assert = require('node:assert/strict');
const { RunChatModel } = require('../../views/runchat/run-chat-model.js');

const T0 = Date.parse('2026-12-01T12:00:00.000Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();

function modelOf(events) {
  const model = new RunChatModel();
  for (const ev of events) model.apply(ev);
  return model;
}
// the ids as plain strings (the model's array, copied)
const ids = (model, ev) => [...model.apply(ev)].map(String);

const START = { type: 'workflow.started', run_id: 'r1', workflow: 'feature', inputs: { task: 'Stop the flicker' }, ts: at(0) };
const SUITE = [
  { type: 'step.started', step_id: 'suite', visit: 1, iteration: 1, step_type: 'suite', agent: null, ts: at(1) },
  { type: 'step.log', step_id: 'suite', path: 'logs/suite-1.log', command: 'npm test', ts: at(1) },
  { type: 'log', level: 'info', message: 'suite: npm test (round 1, timeout 30 min, log logs/suite-1.log)', ts: at(2) },
];
// the developer answered once and works on its next turn
const DEVELOPER = [
  { type: 'session.opened', session_id: 's1', session: { agent: 'developer', provider: 'mock', model: 'claude-opus-5-5' }, ts: at(3) },
  { type: 'step.started', step_id: 'develop', agent: 'developer', ts: at(3) },
  { type: 'session.message_sent', session_id: 's1', turn: 1, step_id: 'develop', ts: at(4) },
  { type: 'session.message_received', session_id: 's1', turn: 1, step_id: 'develop', text: 'First answer.', usage: { input: 100, output: 20 }, ts: at(5) },
  { type: 'session.message_sent', session_id: 's1', turn: 2, step_id: 'develop', ts: at(6) },
];
const PR_READ = { type: 'pr.monitor', step_id: 'pr', url: 'https://github.com/o/r/pull/7', number: 7, state: 'open', ci: 'pending', review: 'none', conflicts: false, comments: 0, checked_at: at(10), ts: at(10) };

test('#206 apply(): a usage-only or a context-only stream event of a working agent marks no message changed', () => {
  const model = modelOf([START, ...DEVELOPER]);
  assert.deepEqual(ids(model, { type: 'session.stream', session_id: 's1', turn: 2, item: { kind: 'usage', usage: { input: 1200, output: 80 }, costUsd: 0 }, ts: at(7) }), []);
  assert.deepEqual(ids(model, { type: 'session.stream', session_id: 's1', turn: 2, item: { kind: 'context', tokens: 42000 }, ts: at(8) }), []);
});

test('#206 apply(): an agent\'s answer still returns its new message', () => {
  const model = modelOf([START, ...DEVELOPER]);
  const out = ids(model, { type: 'session.message_received', session_id: 's1', turn: 2, step_id: 'develop', text: 'Second answer.', ts: at(9) });
  const turn = model.items.filter((it) => it.kind === 'turn').at(-1);
  assert.deepEqual(out, [String(turn.id)]);
});

test('#206 apply(): a memory guard report that recovers nothing does not mark the orchestrator message changed', () => {
  const model = modelOf([START, ...SUITE]);
  assert.deepEqual(ids(model, { type: 'memory.hold', step_id: 'suite', recovered: false, ts: at(3) }), []);
});

test('#206 apply(): a step.log repeating the same log and command does not mark the orchestrator message changed', () => {
  const model = modelOf([START, ...SUITE]);
  assert.deepEqual(ids(model, { type: 'step.log', step_id: 'suite', path: 'logs/suite-1.log', command: 'npm test', ts: at(4) }), []);
});

test('#206 apply(): a log line that adds to the orchestrator message returns its id', () => {
  const model = modelOf([START, ...SUITE]);
  const it = model.items.find((x) => x.kind === 'orchestrator');
  assert.deepEqual(ids(model, { type: 'log', level: 'info', kind: 'progress', step_id: 'suite', message: 'suite: 120 tests passed so far', ts: at(5) }), [String(it.id)]);
});

test('#206 apply(): a PR read identical to the last one does not mark the PR card changed', () => {
  const model = modelOf([START]);
  const first = ids(model, { ...PR_READ });
  assert.equal(first.length, 1, 'the first read adds the card');
  assert.deepEqual(ids(model, { ...PR_READ }), [], 'the same read again changes nothing');
  assert.deepEqual(ids(model, { ...PR_READ, ci: 'success', checked_at: at(70), ts: at(70) }), first, 'a read that differs changes the card');
});
