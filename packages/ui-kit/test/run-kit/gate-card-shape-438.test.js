// #438 (acceptance tests, written before the code): the gate card in the fixed shape, on the Run screen
// (views/run/run.js renderRunGates with packages/ui-kit/gate-panel.js), the whole page loaded as
// gate-choices-redesign.test.js does. The gate record carries `shape` (the input of
// packages/engine/engine/run/gate-shape.js checkGateShape):
//   { what, recommend: { option, reason } | null, no_recommendation?, options: [{ id, label, consequence }],
//     before?, details?: string[] }
// The names these tests assume (new ones marked *):
//   [data-testid="run-gate"]            the card; * one class gate-status-failed | gate-status-attention |
//                                       gate-status-ready | gate-status-waiting (its border, from the gate's kind)
//   * [data-testid="gate-what"]         the card's title: shape.what
//   [data-testid="run-gate-choice"]     one per option, in the shape's order (data-choice = the option id);
//                                       .gate-choice-help under the label: the option's consequence;
//                                       * data-recommended="true" on the recommended option only, which is also
//                                       the highlighted one (class primary) and the pre-selected one
//                                       (aria-checked="true", or a checked radio input inside it), wherever it sits
//   * [data-testid="gate-before-answering"] "Before answering: …" (shape.before), above the options
//   * [data-testid="gate-details"]      a <details> element, collapsed (no `open`), one <li> per fact
//   * [data-testid="gate-confirm"]      the one Confirm button: it answers the selected option
// No ✖ / ✔ in the card's text. Only strings, booleans and counts are compared.
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const { loadPage, settle } = require('../agent-chat-page-harness');

test.afterEach(() => I18n.setLanguage('en'));

const SHAPE = {
  what: 'The build ran out of disk space twice.',
  recommend: { option: 'stop', reason: 'the same error came back after the fix round.' },
  options: [
    { id: 'go_on', label: 'Go on anyway', consequence: 'the tests run on a red build.' },
    { id: 'retry', label: 'Retry the build', consequence: 'the build runs again on the same branch.' },
    { id: 'stop', label: 'Stop the run', consequence: 'the run ends and the branch keeps the work.' },
  ],
  before: 'Free some disk space on the build machine.',
  details: ['Error: ENOSPC', 'Rounds: 2 of 2', 'Branch: feat/438-gates'],
};

// the gate as approval.requested carries it: its older fields (message, brief) and its shape
const RECORD = {
  approval_id: 'a1',
  step_id: 'build_failed',
  message: '✖ The build failed twice.\n✔ The lint passed.',
  choices: [{ id: 'go_on', label: 'Go on anyway' }, { id: 'retry', label: 'Retry the build' }, { id: 'stop', label: 'Stop the run' }],
  feedback: null,
  brief: { headline: 'Build failed (the older headline)', body: '', recommendation: { source: 'workflow', answer: 'stop', label: 'Stop the run', reason: 'the same error came back after the fix round.' }, options: [] },
  shape: SHAPE,
};

async function drawnGate(record = RECORD) {
  I18n.setLanguage('en');
  const page = await loadPage({ api: { resolveApproval: async () => ({}) } });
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
  return { page, gate };
}

const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const options = (gate) => gate.querySelectorAll('[data-testid="run-gate-choice"]');
const preSelected = (el) => el.getAttribute('aria-checked') === 'true' || !!el.querySelector('input[type="radio"]:checked');

test('#438 gate card: the title is the shape\'s what', async () => {
  const { gate } = await drawnGate();
  assert.equal(text(gate.querySelector('[data-testid="gate-what"]')), 'The build ran out of disk space twice.');
});

test('#438 gate card: the options keep the shape\'s order (move forward, corrective, Stop last)', async () => {
  const { gate } = await drawnGate();
  assert.deepEqual(options(gate).map((b) => b.getAttribute('data-choice')), ['go_on', 'retry', 'stop']);
});

test('#438 gate card: only the recommended option (Stop, the last) is marked data-recommended', async () => {
  const { gate } = await drawnGate();
  assert.deepEqual(options(gate).map((b) => b.getAttribute('data-recommended') === 'true'), [false, false, true]);
});

test('#438 gate card: the recommended option is the highlighted one, not the first', async () => {
  const { gate } = await drawnGate();
  assert.deepEqual(options(gate).map((b) => b.classList.contains('primary')), [false, false, true]);
});

test('#438 gate card: the recommended option is the pre-selected one', async () => {
  const { gate } = await drawnGate();
  assert.deepEqual(options(gate).map(preSelected), [false, false, true]);
});

test('#438 gate card: each option shows its consequence under its label', async () => {
  const { gate } = await drawnGate();
  assert.deepEqual(options(gate).map((b) => text(b.querySelector('.gate-choice-help'))), [
    'the tests run on a red build.',
    'the build runs again on the same branch.',
    'the run ends and the branch keeps the work.',
  ]);
});

test('#438 gate card: the "Before answering" text is shown', async () => {
  const { gate } = await drawnGate();
  assert.equal(text(gate.querySelector('[data-testid="gate-before-answering"]')).includes('Free some disk space on the build machine.'), true);
});

test('#438 gate card: the "Before answering" text comes before the options', async () => {
  const { gate } = await drawnGate();
  const html = gate.innerHTML;
  const before = html.indexOf('data-testid="gate-before-answering"');
  const firstOption = html.indexOf('data-testid="run-gate-choice"');
  assert.deepEqual([before >= 0, firstOption >= 0, before < firstOption], [true, true, true]);
});

test('#438 gate card: the details are a collapsed <details>, one item per fact', async () => {
  const { gate } = await drawnGate();
  const details = gate.querySelector('[data-testid="gate-details"]');
  assert.equal(details?.tagName, 'DETAILS');
  assert.equal(details.hasAttribute('open'), false);
  assert.deepEqual(details.querySelectorAll('li').map(text), ['Error: ENOSPC', 'Rounds: 2 of 2', 'Branch: feat/438-gates']);
});

test('#438 gate card: the card has exactly one status class for its border', async () => {
  const { gate } = await drawnGate();
  const status = [...gate.classList].filter((c) => /^gate-status-(failed|attention|ready|waiting)$/.test(c));
  assert.equal(status.length, 1, `classes: ${[...gate.classList].join(' ')}`);
});

test('#438 gate card: no ✖ or ✔ in the card\'s text', async () => {
  const { gate } = await drawnGate();
  assert.equal(/[✖✔]/.test(gate.textContent), false);
});

test('#438 gate card: one Confirm button', async () => {
  const { gate } = await drawnGate();
  assert.equal(gate.querySelectorAll('[data-testid="gate-confirm"]').length, 1);
});

test('#438 gate card: Confirm without another pick answers the recommended option', async () => {
  const { page, gate } = await drawnGate();
  const confirm = gate.querySelector('[data-testid="gate-confirm"]');
  assert.ok(confirm, 'a Confirm button');
  confirm.click();
  await settle(20);
  assert.deepEqual(page.callsTo('resolveApproval').map((args) => args[1]), ['stop']);
});

// ---- review fixes: a gate without a recommendation, the status of the engine's "step failed" gate ----------

const NO_RECOMMENDATION = {
  ...RECORD,
  approval_id: 'a2',
  brief: { headline: 'Build failed', body: '', recommendation: null, options: [] },
  shape: { ...SHAPE, recommend: null, no_recommendation: 'No agent could tell whether the error comes from the change.' },
};

test('#438 gate card without a recommendation: no option is marked or pre-selected', async () => {
  const { gate } = await drawnGate(NO_RECOMMENDATION);
  assert.deepEqual(options(gate).map((b) => [b.getAttribute('data-recommended') === 'true', preSelected(b)]), [[false, false], [false, false], [false, false]]);
});

test('#438 gate card without a recommendation: Confirm with nothing picked answers nothing and the gate stays open', async () => {
  const { page, gate } = await drawnGate(NO_RECOMMENDATION);
  const confirm = gate.querySelector('[data-testid="gate-confirm"]');
  assert.ok(confirm, 'a Confirm button');
  confirm.click();
  await settle(20);
  assert.deepEqual(page.callsTo('resolveApproval').map((args) => args[1]), []);
  page.run('renderRunGates()');
  await settle(5);
  assert.equal(page.$('#run-gates [data-testid="run-gate"]') === null, false);
});

// the "step failed" gate as the engine opens it (run/supervision.js supervisorAsksHuman) for a failed step:
// its step id is the step's own, whatever it is called
async function stepFailedRecord(stepId) {
  const { methods: gates } = require('@craftorio/engine/engine/run/gates');
  const { methods } = require('@craftorio/engine/engine/run/supervision');
  const run = {
    ...methods, ...gates,
    pausing: false, nApproval: 0, inputs: {}, approvals: new Map(), orchestrator: {}, issues: [], localPreview: null,
    ctx: { inputs: {}, vars: {}, steps: {}, feedback: [] },
    abort: new AbortController(),
    emitEvent() {}, syncGateClock() {}, setStatus() {}, resolveApproval() {}, stop() {},
    displayNames: () => ({ agents: {} }),
  };
  const decision = { action: 'ask_human', explanation: 'The agent answered without the json block twice.' };
  run.supervisorAsksHuman({ id: stepId }, decision, () => ({ goto: stepId }), []).catch(() => {});
  for (let i = 0; i < 20 && !run.pendingGates().length; i++) await settle(10);
  const [gate] = run.pendingGates();
  assert.ok(gate, 'the engine opened the gate');
  return JSON.parse(JSON.stringify(gate));
}

// a workflow gate opened by the engine (its record carries shape.status) and the same record as an older run kept
// it (no shape.status): the card shows the same status for both
async function workflowGateRecord(step, steps = {}, diagnosis = null) {
  const { methods: gates } = require('@craftorio/engine/engine/run/gates');
  const run = {
    ...gates,
    pausing: false, nApproval: 0, inputs: {}, approvals: new Map(), orchestrator: {}, issues: [], localPreview: null,
    ctx: { inputs: {}, vars: {}, steps, feedback: [] },
    abort: new AbortController(),
    emitEvent() {}, syncGateClock() {}, setStatus() {}, resolveApproval() {}, stop() {},
    displayNames: () => ({ agents: {} }),
  };
  run.requestApproval({ type: 'human_approval', recommend: 'approve: the change is ready.', ...step }, diagnosis).catch(() => {});
  const [gate] = run.pendingGates();
  assert.ok(gate, 'the engine opened the gate');
  return JSON.parse(JSON.stringify(gate));
}
const statusClasses = (gate) => [...gate.classList].filter((c) => /^gate-status-(failed|attention|ready|waiting)$/.test(c));

const SAME_STATUS = [
  { id: 'build_failed', message: 'The build failed twice.' },
  { id: 'approve_merge', message: 'The pull request is ready to merge.' },
  { id: 'secret_found', message: 'A secret was found in the diff.' },
  { id: 'write_plan', message: 'The plan is written.' },
  { id: 'new_dependency', message: 'The change adds a package.', dependencies: 'dependency_check' },
  // a gate the supervisor on call diagnosed, on an id the name rule reads as ready: failed for both (the older
  // record keeps the diagnosis in `supervisor`)
  {
    id: 'code_review', message: 'The review found 2 blocking findings.', expect: 'failed',
    diagnosis: {
      action: 'escalate', what: 'The reviewer blocks the change on 2 findings.',
      recommend: { option: 'reject', reason: 'the findings need the developer.' },
      options: [{ id: 'approve', consequence: 'the change merges with the findings.' }, { id: 'reject', consequence: 'the run ends as failed.' }],
      details: ['Finding 1: missing null check'], explanation: 'The reviewer found the same 2 findings twice.',
    },
  },
  // an engine gate (raw), on an id the name rule reads as waiting: failed for both
  {
    id: 'deploy_wait', raw: true, message: 'The deploy waits for the parent run.', expect: 'failed',
    choices: [{ id: 'continue', label: 'Continue' }, { id: 'stop', label: 'Stop the run' }],
  },
];
for (const { expect, diagnosis, ...step } of SAME_STATUS) {
  test(`#438 gate card: the engine's status of ${step.id}${diagnosis ? ' (diagnosed)' : step.raw ? ' (engine gate)' : ''} and the card's guess for an older record agree`, async () => {
    const steps = step.dependencies ? { dependency_check: { output: { kind: 'dependency_check', packages: [{ name: 'left-pad', version: '1.3.0' }], reason: 'padding' } } } : {};
    const record = await workflowGateRecord(step, steps, diagnosis || null);
    const recorded = String(record.shape?.status || '');
    assert.equal(['failed', 'attention', 'ready', 'waiting'].includes(recorded), true, `shape.status: ${recorded}`);
    if (expect) assert.equal(recorded, expect);
    const older = JSON.parse(JSON.stringify(record));
    delete older.shape.status;
    const { gate } = await drawnGate(older);
    assert.deepEqual(statusClasses(gate), [`gate-status-${recorded}`]);
  });
}

for (const stepId of ['code_review', 'rule_check', 'resolve_merge']) {
  test(`#438 gate card: the engine's "step failed" gate of ${stepId} has the failed status`, async () => {
    const record = await stepFailedRecord(stepId);
    const { gate } = await drawnGate(record);
    const status = [...gate.classList].filter((c) => /^gate-status-(failed|attention|ready|waiting)$/.test(c));
    assert.deepEqual(status, ['gate-status-failed']);
  });
}
