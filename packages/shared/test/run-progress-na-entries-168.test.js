// #168: a station is not applicable (na) only when EVERY way into it is guarded by an input the item does not
// meet: a transition's goto and its error / exhausted routes count under the transition's `when`; a step's own
// routes (on_error, goal / loop on_exhausted, check.on_fail, or the listed `routes`) and the next step of a step
// with no transitions are unguarded entries. A guard is an `inputs.<name> == '<value>'` term of a top-level `and`.
const test = require('node:test');
const assert = require('node:assert/strict');
const RP = require('../run-progress-model');

// `Extra` (extra_gate, extra_work) is entered only from `check` under inputs.kind == 'secret'
const base = () => [
  { id: 'fix', type: 'agent', agent: 'fixer', transitions: [{ goto: 'check' }] },
  { id: 'check', type: 'agent', agent: 'checker', transitions: [{ goto: 'extra_gate', when: "output.approved and inputs.kind == 'secret'" }, { goto: 'always' }] },
  { id: 'extra_gate', type: 'human_approval', transitions: [{ goto: 'extra_work' }] },
  { id: 'extra_work', type: 'agent', agent: 'fixer', transitions: [{ goto: 'always' }] },
  { id: 'always', type: 'agent', agent: 'pusher', transitions: [{ goto: 'end' }] },
];
const GROUPS = [
  { name: 'Fix', steps: ['fix'] },
  { name: 'Check', steps: ['check'] },
  { name: 'Extra', steps: ['extra_gate', 'extra_work'] },
  { name: 'Always', steps: ['always'] },
];
const extraState = (steps, values = { kind: 'dependency' }) => RP.pipeline({ steps, groups: GROUPS, mode: 'auto', values }).find((st) => st.name === 'Extra')?.state;
const edit = (id, change) => base().map((s) => (s.id === id ? change({ ...s }) : s));

test('#168 baseline: the only entry is guarded by an unmet input, so the station is na', () => {
  assert.equal(extraState(base()), 'na');
});

test('#168 a station not applicable reads its workflowStations flag too', () => {
  const st = RP.workflowStations({ steps: base(), groups: GROUPS, mode: 'auto', values: { kind: 'dependency' } }).find((s) => s.name === 'Extra');
  assert.equal(st?.na, true);
  const met = RP.workflowStations({ steps: base(), groups: GROUPS, mode: 'auto', values: { kind: 'secret' } }).find((s) => s.name === 'Extra');
  assert.equal(Boolean(met?.na), false);
});

test('#168 an input with no value leaves the station applicable', () => {
  assert.equal(extraState(base(), {}), 'todo');
  assert.equal(extraState(base(), { other: 'x' }), 'todo');
});

test('#168 a guarded transition\'s on_error and on_exhausted routes stay under its when: still na', () => {
  const steps = edit('check', (s) => ({ ...s, transitions: [{ goto: 'extra_gate', on_error: 'extra_work', on_exhausted: 'extra_work', when: "inputs.kind == 'secret'" }, { goto: 'always' }] }));
  assert.equal(extraState(steps), 'na');
  const loop = edit('check', (s) => ({ ...s, transitions: [{ goto: 'extra_gate', loop: { on_exhausted: 'extra_work' }, when: "inputs.kind == 'secret'" }, { goto: 'always' }] }));
  assert.equal(extraState(loop), 'na');
});

test('#168 an unguarded transition\'s on_error into the station makes it apply', () => {
  const steps = edit('fix', (s) => ({ ...s, transitions: [{ goto: 'check', on_error: 'extra_work' }] }));
  assert.equal(extraState(steps), 'todo');
});

test('#168 an unguarded transition\'s on_exhausted (plain or loop) into the station makes it apply', () => {
  assert.equal(extraState(edit('fix', (s) => ({ ...s, transitions: [{ goto: 'check', on_exhausted: 'extra_work' }] }))), 'todo');
  assert.equal(extraState(edit('fix', (s) => ({ ...s, transitions: [{ goto: 'check', loop: { on_exhausted: 'extra_work' } }] }))), 'todo');
});

for (const [label, change] of [
  ['on_error', (s) => ({ ...s, on_error: 'extra_work' })],
  ['goal.on_exhausted', (s) => ({ ...s, goal: { on_exhausted: 'extra_work' } })],
  ['loop.on_exhausted', (s) => ({ ...s, loop: { on_exhausted: 'extra_work' } })],
  ['check.on_fail', (s) => ({ ...s, check: { on_fail: 'extra_work' } })],
  ['routes (the workflows:list form)', (s) => ({ ...s, routes: ['extra_work'] })],
]) {
  test(`#168 a step's own ${label} into the station is an unguarded entry: it applies`, () => {
    assert.equal(extraState(edit('fix', change)), 'todo');
  });
}

test('#168 a step with no transitions enters the next step of the file: the station applies', () => {
  const steps = base();
  steps.splice(2, 0, { id: 'lead', type: 'agent', agent: 'helper' });
  assert.equal(extraState(steps), 'todo');
});

test('#168 a top-level or makes the when guard nothing: (a) or (b) and inputs.kind == \'secret\' applies', () => {
  const steps = edit('check', (s) => ({ ...s, transitions: [{ goto: 'extra_gate', when: "(output.a) or (output.b) and inputs.kind == \"secret\"" }, { goto: 'always' }] }));
  assert.equal(extraState(steps), 'todo');
});

test('#168 an or inside parentheses keeps the top-level and guard: still na', () => {
  const steps = edit('check', (s) => ({ ...s, transitions: [{ goto: 'extra_gate', when: "(output.a or output.b) and inputs.kind == \"secret\"" }, { goto: 'always' }] }));
  assert.equal(extraState(steps), 'na');
});

test('#168 a guard inside parentheses guards nothing: the station applies', () => {
  const steps = edit('check', (s) => ({ ...s, transitions: [{ goto: 'extra_gate', when: "output.a and (inputs.kind == 'secret')" }, { goto: 'always' }] }));
  assert.equal(extraState(steps), 'todo');
});

test('#168 transitions inside the station do not count as entries', () => {
  // extra_gate → extra_work is internal; the only outside entry is still guarded
  const steps = edit('extra_work', (s) => ({ ...s, transitions: [{ goto: 'extra_gate' }, { goto: 'always' }] }));
  assert.equal(extraState(steps), 'na');
});

test('#168 the first step\'s station always applies, even when it is also entered under a guard', () => {
  const steps = edit('check', (s) => ({ ...s, transitions: [{ goto: 'fix', when: "inputs.kind == 'secret'" }, { goto: 'always' }] }));
  const fix = RP.pipeline({ steps, groups: GROUPS, mode: 'auto', values: { kind: 'dependency' } }).find((st) => st.name === 'Fix');
  assert.notEqual(fix?.state, 'na');
});
