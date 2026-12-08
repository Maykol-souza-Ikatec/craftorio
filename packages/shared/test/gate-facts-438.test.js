// #438: the facts of a gate's text and its status, one rule for the engine and the screens
// (packages/shared/gate-facts.js: plain, factsOf, gateStatusOf).
const test = require('node:test');
const assert = require('node:assert/strict');
const { plain, factsOf, gateStatusOf } = require('../gate-facts');

test('#438 plain: takes out bold, code ticks, links and a leading list or heading mark', () => {
  assert.equal(plain('- **Error:** `ENOSPC` on the runner'), 'Error: ENOSPC on the runner');
  assert.equal(plain('## Build report'), 'Build report');
  assert.equal(plain('See [the build log](https://ci.example.com/42) for more.'), 'See the build log for more.');
  assert.equal(plain('Rounds: __2 of 2__'), 'Rounds: 2 of 2');
});

test('#438 plain: keeps double underscores inside paths and names, issue refs and snake_case', () => {
  assert.equal(plain('Failing test: src/__tests__/a.test.js'), 'Failing test: src/__tests__/a.test.js');
  assert.equal(plain('__init__.py is empty'), '__init__.py is empty');
  assert.equal(plain('Set test_command, see #186.'), 'Set test_command, see #186.');
});

test('#438 factsOf: one fact per non-empty line, without marks, status symbols, fences or rules', () => {
  assert.deepEqual(factsOf('✖ The suite failed.\n\n```\nnpm test\n```\n---\n1. Round 2 of 3\n> quoted'), ['The suite failed.', 'npm test', 'Round 2 of 3', 'quoted']);
  assert.deepEqual(factsOf(''), []);
  assert.deepEqual(factsOf(null), []);
});

test('#438 gateStatusOf: a decision only the owner takes is attention, before any failure', () => {
  assert.equal(gateStatusOf({ id: 'plan', by: 'agent' }), 'attention');
  assert.equal(gateStatusOf({ id: 'dependency_blocked', dependencies: 'dependency_check' }), 'attention');
  assert.equal(gateStatusOf({ id: 'choose', kind: 'decision' }), 'attention');
});

test('#438 gateStatusOf: an engine gate, an escalation or a diagnosed gate is failed whatever its name', () => {
  assert.equal(gateStatusOf({ id: 'code_review', diagnosed: true }), 'failed');
  assert.equal(gateStatusOf({ id: 'rule_check', raw: true }), 'failed');
  assert.equal(gateStatusOf({ id: 'resolve_merge', kind: 'escalation' }), 'failed');
});

test('#438 gateStatusOf: else from the step id (failed, attention, ready, waiting)', () => {
  assert.deepEqual(['build_failed', 'secret_found', 'approve_merge', 'write_plan', ''].map((id) => gateStatusOf({ id })),
    ['failed', 'attention', 'ready', 'waiting', 'waiting']);
  assert.equal(gateStatusOf(), 'waiting');
});
