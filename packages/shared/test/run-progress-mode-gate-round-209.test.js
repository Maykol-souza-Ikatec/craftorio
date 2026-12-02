// #209 (review): the owner's change request at a mode gate is a loop back to Develop and counts a
// round, even when the steps between the gate and develop are in no group (the hero workflows'
// acceptance_tests / red_check); a lone step's station counts none while the run goes on, and one
// when the run comes back to a step the round already visited.
const test = require('node:test');
const assert = require('node:assert/strict');
const { pipeline } = require('../run-progress-model');

const steps = [
  { id: 'acceptance_tests', type: 'agent', transitions: [{ goto: 'develop' }] },
  { id: 'develop', type: 'agent', transitions: [{ goto: 'rule_check' }] },
  { id: 'rule_check', type: 'check', transitions: [{ when: "inputs.mode == 'validated'", goto: 'developer_check' }, { goto: 'code_review' }] },
  { id: 'developer_check', type: 'human_approval', transitions: [{ when: "answer == 'changes'", goto: 'acceptance_tests' }, { goto: 'code_review' }] },
  { id: 'code_review', type: 'agent', transitions: [{ goto: 'done' }] },
];
const groups = [
  { name: 'Develop', steps: ['develop', 'developer_check'] },
  { name: 'Review', steps: ['code_review'] },
];
const visit = (step, status = 'done') => ({ step, status, agent: step });
const develop = (progress) => pipeline({ steps, groups, mode: 'validated', progress, status: 'running' }).find((st) => st.name === 'Develop');

test('#209 back in develop after the owner asked for changes at the mode gate: Develop round 2', () => {
  const progress = ['acceptance_tests', 'develop', 'rule_check', 'developer_check', 'acceptance_tests'].map((s) => visit(s)).concat(visit('develop', 'running'));
  assert.equal(develop(progress).round, 2);
});

test('#209 a lone step between two steps of Develop counts no round when the run goes on', () => {
  const progress = [visit('acceptance_tests'), visit('develop'), visit('rule_check'), visit('developer_check', 'waiting')];
  assert.equal(develop(progress).round, 1);
});

test('#209 back at a step Develop already visited after a lone step: a new round', () => {
  const progress = [visit('acceptance_tests'), visit('develop'), visit('rule_check'), visit('develop', 'running')];
  assert.equal(develop(progress).round, 2);
});
