// #438 (acceptance tests, written before the code): on the Run screen (views/run/run.js renderRunGates) the
// highlighted answer of a gate is its recommended one, wherever it sits; today the first one is
// (`primary: i === 0`). The gate is the engine's own record (run/gates.js requestApproval on a workflow step
// with `recommend:`), drawn on the whole page (@craftorio/ui-kit/test/agent-chat-page-harness), as
// packages/ui-kit/test/run-kit/gate-choices-redesign.test.js does.
// The names these tests assume: [data-testid="run-gate-choice"] per answer (data-choice = the choice id, or
// data-answer="true" / "false" on an Approve / Reject gate); the highlighted one has the class `primary`, and
// the recommended one also has data-recommended="true" (new). A gate without a recommendation highlights none.
// Answer order: the one that moves forward first (Approve), Stop / Reject last.
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

test.afterEach(() => I18n.setLanguage('en'));

const CHOICES = [
  { id: 'go_on', label: 'Go on anyway', help: 'the tests run on a red build.' },
  { id: 'retry', label: 'Retry the build', help: 'the build runs again on the same branch.' },
  { id: 'stop', label: 'Stop the run', help: 'the run ends and the branch keeps the work.' },
];
const choicesGate = (recommend) => ({
  id: 'build_failed', type: 'human_approval',
  summary: 'The build failed twice on the same error.',
  message: 'The build failed twice on the same error.',
  ...(recommend ? { recommend } : {}),
  choices: CHOICES,
});
const yesNoGate = (recommend) => ({
  id: 'review', type: 'human_approval',
  summary: 'The reviewer found one blocking issue.',
  message: 'The reviewer found one blocking issue.',
  approve_label: 'Approve', approve_help: 'the change goes to the merge.',
  reject_label: 'Reject', reject_help: 'the change goes back to the developer.',
  ...(recommend ? { recommend } : {}),
});

// what approval.requested carries for this step (the engine's own record)
function gateRecord(step) {
  const { methods: gates } = require('@craftorio/engine/engine/run/gates');
  const events = [];
  const run = {
    ...gates, pausing: false, nApproval: 0, inputs: {}, approvals: new Map(), orchestrator: {}, issues: [], localPreview: null,
    ctx: { inputs: {}, vars: {}, steps: {}, feedback: [] },
    emitEvent: (type, payload) => events.push({ type, payload }), syncGateClock() {}, setStatus() {}, resolveApproval() {},
  };
  run.requestApproval(step).catch(() => {});
  return JSON.parse(JSON.stringify(events.find((e) => e.type === 'approval.requested').payload));
}

async function drawnGate(record) {
  I18n.setLanguage('en');
  const page = await loadPage();
  page.sandbox.I18n.setLanguage('en');
  const fire = (ev) => { for (const fn of page.handlers.onEvent || []) fn({ run_id: 'r1', ...ev }); };
  fire({ seq: 1, ts: '2026-12-07T10:00:00.000Z', type: 'workflow.started', workflow: 'fixture', version: '1', mock: false, inputs: {}, steps: [{ id: record.step_id }] });
  fire({ seq: 2, ts: '2026-12-07T10:00:01.000Z', type: 'approval.requested', ...record });
  let gate = null;
  for (const deadline = Date.now() + 10000; gate === null && Date.now() < deadline;) {
    await settle(20);
    page.run('state.runId = "r1"; renderRunGates()');
    await settle(5);
    gate = page.$('#run-gates [data-testid="run-gate"]');
  }
  assert.equal(gate === null, false, 'the Run screen draws the gate');
  return gate;
}

const answers = (gate) => gate.querySelectorAll('[data-testid="run-gate-choice"]');
const idOf = (b) => b.getAttribute('data-choice') ?? b.getAttribute('data-answer');

test('#438 Run screen: a gate recommending its last choice (Stop) highlights Stop, not the first choice', async () => {
  const gate = await drawnGate(gateRecord(choicesGate('stop: the same error came back after the fix round.')));
  assert.deepEqual(answers(gate).map((b) => [idOf(b), b.classList.contains('primary')]), [['go_on', false], ['retry', false], ['stop', true]]);
});

test('#438 Run screen: a gate recommending its middle choice (Retry) highlights Retry only', async () => {
  const gate = await drawnGate(gateRecord(choicesGate('retry: the error comes from the environment.')));
  assert.deepEqual(answers(gate).map((b) => [idOf(b), b.classList.contains('primary')]), [['go_on', false], ['retry', true], ['stop', false]]);
});

test('#438 Run screen: only the recommended choice is marked data-recommended="true"', async () => {
  const gate = await drawnGate(gateRecord(choicesGate('stop: the same error came back after the fix round.')));
  assert.deepEqual(answers(gate).map((b) => [idOf(b), b.getAttribute('data-recommended') === 'true']), [['go_on', false], ['retry', false], ['stop', true]]);
});

test('#438 Run screen: a gate without a recommendation highlights no answer', async () => {
  const gate = await drawnGate(gateRecord(choicesGate(null)));
  assert.equal(answers(gate).filter((b) => b.classList.contains('primary')).length, 0);
});

test('#438 Run screen: an Approve / Reject gate shows Approve first (it moves forward) and Reject last', async () => {
  const gate = await drawnGate(gateRecord(yesNoGate('approve: the blocking issue is a false positive.')));
  assert.deepEqual(answers(gate).map(idOf), ['true', 'false']);
});

test('#438 Run screen: an Approve / Reject gate recommending Reject highlights Reject, not Approve', async () => {
  const gate = await drawnGate(gateRecord(yesNoGate('reject: the blocking issue breaks the login.')));
  const highlighted = Object.fromEntries(answers(gate).map((b) => [idOf(b), b.classList.contains('primary')]));
  assert.deepEqual(highlighted, { true: false, false: true });
});
