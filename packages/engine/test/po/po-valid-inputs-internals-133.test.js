// #133 (developer's own tests): run-inputs `refusal` says what a run's start (engine/run/setup.js
// resolveInputs) refuses, in its words, and nothing else; po-chosen-inputs validGroupInputs and inputsLine.
const test = require('node:test');
const assert = require('node:assert/strict');
const { inputErrors, refusal } = require('@craftorio/shared/run-inputs');
const { methods } = require('../../engine/run/setup');
const { inputsLine, validGroupInputs } = require('../../domains/po/po-chosen-inputs');

const DEFS = {
  no_tests: { type: 'string', enum: ['continue', 'ask'], default: 'continue' },
  language: { enum: ['js', 'python', 'rust'], multiple: true, default: 'js' },
  fast: { type: 'boolean', default: false },
  model: { enum: ['new'], options: { new: {}, old: {} }, default: 'new' },
  task: { type: 'string' },
};
// what resolveInputs throws for one input given alone (null when it takes it)
function startSays(k, v) {
  try {
    methods.resolveInputs.call({ wf: { inputs: { [k]: DEFS[k] } } }, { [k]: v });
    return null;
  } catch (e) { return e.message; }
}

const CASES = [
  ['no_tests', true], ['no_tests', 'ask'], ['no_tests', 'true'], ['no_tests', 'Continue'],
  ['language', 'js,rust'], ['language', 'js,go'], ['language', ' python '],
  ['fast', true], ['fast', 'yes'], ['fast', 'maybe'], ['fast', 0],
  ['model', 'old'], ['model', 'gone'],
  ['task', 'anything'],
];

for (const [k, v] of CASES) {
  test(`#133 refusal agrees with resolveInputs: ${k} = ${JSON.stringify(v)}`, () => {
    assert.equal(refusal(k, DEFS[k], v), startSays(k, v));
  });
}

test('#133 refusal: a blank value is left to the default', () => {
  assert.deepEqual([refusal('no_tests', DEFS.no_tests, ''), refusal('no_tests', DEFS.no_tests, null)], [null, null]);
});

test('#133 inputErrors: an undeclared input is not refused (the start ignores it)', () => {
  assert.deepEqual(inputErrors({ other: true, no_tests: true }, DEFS), ['Input "no_tests" must be one of continue, ask']);
});

test('#133 validGroupInputs: unknown workflow (no defs) keeps everything', () => {
  assert.deepEqual(validGroupInputs({ no_tests: true }, undefined), { inputs: { no_tests: true }, dropped: [] });
});

test('#133 validGroupInputs: says why each input was dropped', () => {
  assert.deepEqual(validGroupInputs({ no_tests: true, x: 1, task: 't' }, DEFS, 'feature.yaml'), {
    inputs: { task: 't' },
    dropped: ['Input "no_tests" dropped: the plan set true; must be one of continue, ask', 'Input "x" dropped: feature.yaml does not declare it'],
  });
});

// feature's shape (#630): `mode` names local | remote, an old `mode: auto | validated` is `validation`;
// `cleanup` was `tidy` before a rename (#631)
const FEATURE = {
  mode: { enum: ['local', 'remote', 'fork'], default: 'local' },
  validation: { enum: ['auto', 'validated'], default: 'auto' },
  cleanup: { enum: ['yes', 'no'], was: 'tidy', default: 'yes' },
};

test('#133 inputErrors: an old mode: auto on a workflow with validation is not refused (the start moves it)', () => {
  assert.deepEqual([inputErrors({ mode: 'auto' }, FEATURE), inputErrors({ mode: 'validated' }, FEATURE)], [[], []]);
  assert.deepEqual(methods.resolveInputs.call({ wf: { inputs: FEATURE } }, { mode: 'validated' }), { mode: 'local', validation: 'validated', cleanup: 'yes' });
});

test('#133 inputErrors: an input given by its was: name is judged under its new one', () => {
  assert.deepEqual([inputErrors({ tidy: 'no' }, FEATURE), inputErrors({ tidy: 'maybe' }, FEATURE)], [[], ['Input "cleanup" must be one of yes, no']]);
});

test('#133 validGroupInputs: an old mode and a was: name reach the item under the names the start reads', () => {
  assert.deepEqual(validGroupInputs({ mode: 'validated', tidy: 'no' }, FEATURE, 'feature.yaml'), { inputs: { validation: 'validated', cleanup: 'no' }, dropped: [] });
});

test('#133 inputsLine: each enum input with its values', () => {
  assert.equal(inputsLine({ task: {}, no_tests: DEFS.no_tests }), 'task, no_tests (continue | ask)');
});
