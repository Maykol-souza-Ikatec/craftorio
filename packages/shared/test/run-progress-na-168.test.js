// #168: a station whose steps are reachable only under an input condition the item's inputs do not meet does
// not apply (state 'na') from the start; a station the run went past without entering stays 'skipped'.
// Acceptance tests, written before the code.
//
// Interface assumed (the option's name is this test's choice, so both spellings are passed): the run's input
// values go to RunProgress.pipeline / trailStations as `values` (as startStep takes them) and as `inputs`, the
// same object, e.g. pipeline({ steps, groups, mode, values: { kind: 'dependency' }, inputs: { kind: 'dependency' } }).
// A guard reads `inputs.<name> == '<value>'` in a transition's `when`, alone or in an `and` chain (as MODE_GATE
// reads inputs.mode); the bundled Security workflow's Secret group (rotation_gate, history_gate,
// rewrite_history) is entered only under `inputs.kind == 'secret'`.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const RP = require('../run-progress-model');

const SECURITY = path.join(__dirname, '..', '..', '..', 'workflows', 'security.yaml');
const security = () => require('@craftorio/engine/engine/workflow').loadWorkflow(SECURITY);
const withValues = (values) => ({ values, inputs: values });
const stateOf = (list, name) => list.find((st) => st.name === name)?.state;
const entry = (step, status = 'done') => ({ step, status, type: 'agent', agents: [{ agent: step, provider: 'claude', cost: 1, durationMs: 1000 }] });

// a small workflow: `Extra` is entered only when inputs.kind == 'secret'; `Always` by an unguarded transition
const STEPS = [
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
const small = (values, opts = {}) => RP.pipeline({ steps: STEPS, groups: GROUPS, mode: 'auto', ...withValues(values), ...opts });

test('#168 inline workflow: a group guarded by inputs.kind == \'secret\' is na for kind dependency, before the run starts', () => {
  const list = small({ kind: 'dependency' });
  assert.equal(stateOf(list, 'Extra'), 'na');
  assert.deepEqual(['Fix', 'Check', 'Always'].map((n) => stateOf(list, n)), ['todo', 'todo', 'todo'], 'the unguarded stations stay not reached');
});

test('#168 inline workflow: the guarded group is not na when the inputs meet the condition', () => {
  const list = small({ kind: 'secret' });
  assert.notEqual(stateOf(list, 'Extra'), 'na');
  assert.equal(stateOf(list, 'Extra'), 'todo');
});

test('#168 inline workflow: a group an unguarded transition also enters is never na', () => {
  const steps = STEPS.map((s) => (s.id === 'fix' ? { ...s, transitions: [{ goto: 'extra_gate', when: 'true' }] } : s));
  const list = RP.pipeline({ steps, groups: GROUPS, mode: 'auto', ...withValues({ kind: 'dependency' }) });
  assert.notEqual(stateOf(list, 'Extra'), 'na');
});

test('#168 inline workflow: a na station stays na while the run goes on and after it ends past it', () => {
  const running = small({ kind: 'dependency' }, { status: 'running', progress: [entry('fix'), entry('check', 'running')] });
  assert.equal(stateOf(running, 'Extra'), 'na');
  const done = small({ kind: 'dependency' }, { status: 'success', progress: [entry('fix'), entry('check'), entry('always')] });
  assert.equal(stateOf(done, 'Extra'), 'na', 'not skipped: it never applied');
});

test('#168 guard: a station the run went past without entering, its condition met, stays skipped', () => {
  const list = small({ kind: 'secret' }, { status: 'running', progress: [entry('fix'), entry('check'), entry('always', 'running')] });
  assert.equal(stateOf(list, 'Extra'), 'skipped');
  assert.deepEqual(['Fix', 'Check', 'Always'].map((n) => stateOf(list, n)), ['done', 'done', 'running']);
});

test('#168 Security workflow: the Secret station is na for a dependency finding', () => {
  const wf = security();
  assert.deepEqual(wf.groups.find((g) => g.name === 'Secret')?.steps, ['rotation_gate', 'history_gate', 'rewrite_history'], 'the fixture this test reads');
  const list = RP.pipeline({ steps: wf.steps, groups: wf.groups, mode: 'auto', ...withValues({ kind: 'dependency' }) });
  assert.equal(stateOf(list, 'Secret'), 'na');
  assert.deepEqual(['Fix', 'Check', 'Merge'].map((n) => stateOf(list, n) === 'na'), [false, false, false], 'the other stations apply');
});

test('#168 Security workflow: the Secret station applies to a leaked secret (not na, not reached)', () => {
  const wf = security();
  const list = RP.pipeline({ steps: wf.steps, groups: wf.groups, mode: 'auto', ...withValues({ kind: 'secret' }) });
  assert.notEqual(stateOf(list, 'Secret'), 'na');
  assert.equal(stateOf(list, 'Secret'), 'todo');
});

test('#168 Security workflow: the Secret station is na with a run under way (a code finding)', () => {
  const wf = security();
  const list = RP.pipeline({ steps: wf.steps, groups: wf.groups, mode: 'auto', ...withValues({ kind: 'code' }), status: 'running', progress: [entry('confirm_finding'), entry('fix_code', 'running')] });
  assert.equal(stateOf(list, 'Secret'), 'na');
  assert.equal(stateOf(list, 'Fix'), 'running');
});

test('#168 guard: a leaked secret\'s run that went on to Merge without entering Secret keeps Secret skipped', () => {
  const wf = security();
  const progress = [entry('confirm_finding'), entry('fix_secret'), entry('final_check'), entry('code_review'), entry('suite'), entry('pr_open', 'running')];
  const list = RP.pipeline({ steps: wf.steps, groups: wf.groups, mode: 'auto', ...withValues({ kind: 'secret' }), status: 'running', progress });
  assert.equal(stateOf(list, 'Secret'), 'skipped');
});
