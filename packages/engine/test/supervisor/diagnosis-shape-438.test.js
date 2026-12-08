// #438 (acceptance tests, written before the code): the supervisor on call's diagnosis for a gate comes in
// the gate's fixed shape (packages/engine/domains/supervisor/supervisor.js onCallSchema / onCallPrompt). The
// contract these tests assume, for a gate (onCallSchema with `answers`, the gate's buttons):
//   required: what, recommend, options, details (besides explanation and action)
//   what: string (one line: what happened)
//   recommend: { option: <one of answers>, reason: string }, both required
//   options: [{ id: <one of answers>, consequence: string }], id and consequence required
//   details: string[] (one fact per item; the explanation prose goes only there)
// and the prompt of an escalation gate asks for `what`, each option's consequence and `details`.
const test = require('node:test');
const assert = require('node:assert/strict');
const supervisor = require('../../domains/supervisor/supervisor');
const { validateSchema } = require('../../engine/run/outputs');

const ANSWERS = ['go_on', 'retry', 'stop'];
const gateSchema = () => supervisor.onCallSchema({ actions: supervisor.ESCALATION_ACTIONS, steps: ['build'], routes: ANSWERS, answers: ANSWERS });

// a diagnosis in the new short fields
const diagnosis = () => ({
  explanation: 'Both rounds failed on the same missing native module in the CI image.',
  action: 'escalate',
  what: 'The build fails on a missing native module in the CI image.',
  recommend: { option: 'stop', reason: 'no agent can change the CI image.' },
  options: [
    { id: 'go_on', consequence: 'the tests run on a red build and fail the same way.' },
    { id: 'retry', consequence: 'the build fails again on the same module.' },
    { id: 'stop', consequence: 'the run ends; fix the CI image, then resume it.' },
  ],
  details: ['Missing module: better-sqlite3', 'Same error in rounds 1 and 2'],
});

const escalationPrompt = () => supervisor.onCallPrompt({
  wf: { metadata: { name: 'wf' } },
  step: { id: 'build_failed' },
  gate: { message: 'The build failed twice.', recommend: '', routes: ANSWERS, answers: ANSWERS, labels: ['Go on', 'Retry', 'Stop the run'], transitions: '- retry -> build', decision: false },
  signals: [], retryStep: 'build', steps: ['build'], events: [],
});

test('#438 onCallSchema at a gate: what, recommend, options and details are required', () => {
  const required = gateSchema().required || [];
  assert.deepEqual(['what', 'recommend', 'options', 'details'].map((f) => required.includes(f)), [true, true, true, true]);
});

test('#438 onCallSchema at a gate: what is a string', () => {
  assert.equal(gateSchema().properties.what?.type, 'string');
});

test('#438 onCallSchema at a gate: recommend is an object with a required option (one of the gate\'s answers) and reason', () => {
  const rec = gateSchema().properties.recommend || {};
  assert.equal(rec.type, 'object');
  assert.deepEqual([...(rec.required || [])].sort(), ['option', 'reason']);
  assert.deepEqual(rec.properties?.option?.enum, ANSWERS);
  assert.equal(rec.properties?.reason?.type, 'string');
});

test('#438 onCallSchema at a gate: options are objects with a required id (one of the answers) and consequence', () => {
  const opts = gateSchema().properties.options || {};
  assert.equal(opts.type, 'array');
  assert.equal(opts.items?.type, 'object');
  assert.deepEqual([...(opts.items?.required || [])].sort(), ['consequence', 'id']);
  assert.deepEqual(opts.items?.properties?.id?.enum, ANSWERS);
  assert.equal(opts.items?.properties?.consequence?.type, 'string');
});

test('#438 onCallSchema at a gate: details is a list of strings', () => {
  const details = gateSchema().properties.details || {};
  assert.equal(details.type, 'array');
  assert.equal(details.items?.type, 'string');
});

test('#438 onCallSchema at a gate: a diagnosis in the new short fields validates', () => {
  assert.deepEqual(validateSchema(diagnosis(), gateSchema()), []);
});

// the refusals below only count once the complete diagnosis validates (else any change is "refused")
const refused = (d) => {
  assert.deepEqual(validateSchema(diagnosis(), gateSchema()), [], 'the complete diagnosis validates');
  return validateSchema(d, gateSchema()).length > 0;
};

test('#438 onCallSchema at a gate: a diagnosis without what is refused', () => {
  const { what, ...rest } = diagnosis();
  assert.equal(refused(rest), true);
});

test('#438 onCallSchema at a gate: a recommend naming an answer the gate does not offer is refused', () => {
  assert.equal(refused({ ...diagnosis(), recommend: { option: 'merge', reason: 'the checks are green.' } }), true);
});

test('#438 onCallSchema at a gate: an option without its consequence is refused', () => {
  const d = diagnosis();
  d.options[1] = { id: 'retry' };
  assert.equal(refused(d), true);
});

test('#438 onCallPrompt at an escalation gate: it asks for `what`', () => {
  assert.equal(escalationPrompt().includes('`what`'), true);
});

test('#438 onCallPrompt at an escalation gate: it asks for each option\'s consequence', () => {
  assert.match(escalationPrompt(), /`consequence`/);
});

test('#438 onCallPrompt at an escalation gate: it asks for `details`', () => {
  assert.equal(escalationPrompt().includes('`details`'), true);
});

test('#438 onCallPrompt at an escalation gate: it no longer asks for the `recommendation` prose field', () => {
  assert.equal(escalationPrompt().includes('`recommendation`'), false);
});
