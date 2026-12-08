// #423: an answer that only ends the run waits for no slot (answerEnds in engine/run/gates.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { answerEnds } = require('../../engine/run/gates');

const ctx = { inputs: {}, steps: {}, vars: {} };

test('#423 the Stop of an engine gate ends the run, its other answers are work', () => {
  const step = { id: 'x:context_limit', raw: true, choices: [{ id: 'continue' }, { id: 'stop' }] };
  assert.equal(answerEnds(ctx, step, { answer: 'stop' }), true);
  assert.equal(answerEnds(ctx, step, { answer: 'continue' }), false);
});

test('#423 a reject that goes to end with nothing to do ends the run; one with an action or a merge is work', () => {
  const plain = { id: 'approve', transitions: [{ when: 'approved', goto: 'record' }, { when: 'rejected', goto: 'end', status: 'cancelled' }] };
  assert.equal(answerEnds(ctx, plain, { answer: false, feedback: '' }), true);
  assert.equal(answerEnds(ctx, plain, { answer: true, feedback: '' }), false);
  const merging = { id: 'approve', transitions: [{ when: 'approved', goto: 'end', merge: 'local' }] };
  assert.equal(answerEnds(ctx, merging, { answer: true }), false);
  const acting = { id: 'approve', transitions: [{ when: 'rejected', goto: 'end', action: 'gh pr close 1' }] };
  assert.equal(answerEnds(ctx, acting, { answer: false }), false);
});

// The agent's own question (askHuman: raw, by: 'agent'): its answer goes back to the agent's next turn, so an
// option the agent named 'stop' is still work (the run takes a slot before that turn)
test('#423 an agent question answered with an option named stop is work, not an end', () => {
  const step = { id: 'develop', raw: true, by: 'agent', agent: 'developer', choices: [{ id: 'go_on' }, { id: 'stop' }] };
  assert.equal(answerEnds(ctx, step, { answer: 'stop', feedback: '' }), false);
});

test('#423 a transition to end that delegates to an agent first is work', () => {
  const step = { id: 'approve', transitions: [{ when: 'rejected', goto: 'end', status: 'cancelled', delegate: { agent: 'developer', prompt: 'close it' } }] };
  assert.equal(answerEnds(ctx, step, { answer: false, feedback: '' }), false);
});

test('#423 a transition to a step that is not end (even one named fail) is not an end', () => {
  const step = { id: 'approve', transitions: [{ when: 'rejected', goto: 'fail' }] };
  assert.equal(answerEnds(ctx, step, { answer: false, feedback: '' }), false);
});

test('#423 a choice gate routes by its choice; a withdrawn answer or no transitions is not an end', () => {
  const step = { id: 'pick', choices: [{ id: 'fix' }, { id: 'drop' }], transitions: [{ when: "choice == 'fix'", goto: 'develop' }, { when: "choice == 'drop'", goto: 'end' }] };
  assert.equal(answerEnds(ctx, step, { answer: 'drop' }), true);
  assert.equal(answerEnds(ctx, step, { answer: 'fix' }), false);
  assert.equal(answerEnds(ctx, step, { withdrawn: { state: 'conflict' } }), false);
  assert.equal(answerEnds(ctx, { id: 'seq' }, { answer: true }), false);
});
