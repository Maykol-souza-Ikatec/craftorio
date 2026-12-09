// #165: a gate's message from the catalog. A human gate may name `message_key` (a catalog key) and
// `message_params` (name → template, rendered with the run's values); approval.requested then carries the key's
// text in the interface language with those values. In English the gate's own `message` stays (as
// I18n.translated does for a choice's label); a gate without message_key, or whose key no catalog has, keeps its
// rendered `message` in every language. The Security workflow's five gates use it: their message, choices, help
// and feedback label read in pt-BR with the run's values (package, version, branch, test results).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const I18n = require('@craftorio/shared/i18n');
const { methods: gates } = require('../../engine/run/gates');
const { loadWorkflow } = require('../../engine/workflow');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const PT = JSON.parse(fs.readFileSync(path.join(ROOT, 'packages', 'shared', 'i18n', 'pt-BR.json'), 'utf8'));
const SECURITY_GATES = ['major_gate', 'still_reported', 'unproven_gate', 'rotation_gate', 'history_gate'];

test.afterEach(() => I18n.setLanguage('en'));

// what approval.requested carries for this gate, opened on a run whose context is ctx
function record(step, ctx = {}) {
  const events = [];
  const run = {
    ...gates, pausing: false, nApproval: 0, inputs: {}, approvals: new Map(), orchestrator: {}, issues: [], localPreview: null,
    ctx: { inputs: {}, vars: {}, steps: {}, bare: true, ...ctx },
    emitEvent: (type, payload) => events.push({ type, payload }), syncGateClock() {}, setStatus() {}, resolveApproval() {},
  };
  run.requestApproval(step).catch(() => {});
  return events.find((e) => e.type === 'approval.requested').payload;
}

const securityStep = (id) => loadWorkflow(path.join(ROOT, 'workflows', 'security.yaml')).steps.find((s) => s.id === id);

// a run that reached major_gate: next 15.5.28 tried on its own branch, two tests failing there
const MAJOR_CTX = {
  inputs: { package: 'next', fixed_version: '15.5.28', kind: 'dependency', major: true, tool: 'npm-audit', file: 'package.json', rule: 'GHSA-xxxx' },
  steps: {
    try_major: { output: { branch: 'craftorio/sec-major-42', changelog: 'App Router cache defaults changed' } },
    major_tests: { output: { status: 'fail', failed: 2, message: 'auth.spec.js and cart.spec.js failed' } },
    final_check: { output: { status: 'fail', message: 'GHSA-xxxx still reported', still: [], failed: [] } },
    fix_secret: { output: { summary: 'the key now comes from STRIPE_KEY' } },
    fix_code: { output: { summary: 'escaped the query' } },
  },
};

// a gate of our own with a catalog key that has a parameter (engine.test_failed_healer: "O reparador: {summary}")
const healerGate = (extra = {}) => ({
  id: 'healer_gate', type: 'human_approval', message: 'The healer said {{ vars.s }}',
  message_key: 'engine.test_failed_healer', message_params: { summary: '{{ vars.s }}' },
  choices: [{ id: 'go', label: 'Go' }, { id: 'stop', label: 'Stop' }], ...extra,
});

test('#165 message_key: in pt-BR the gate\'s message is the catalog text with the rendered parameters', () => {
  I18n.setLanguage('pt-BR');
  assert.equal(record(healerGate(), { vars: { s: 'all green' } }).message, 'O reparador: all green');
});

test('#165 message_key: in English the gate keeps its own message, rendered with the run\'s values', () => {
  assert.equal(record(healerGate(), { vars: { s: 'all green' } }).message, 'The healer said all green');
});

test('#165 message_key: a key no catalog has falls back to the gate\'s rendered message, in pt-BR too', () => {
  I18n.setLanguage('pt-BR');
  const step = healerGate({ message_key: 'engine.no_such_gate_message_165' });
  assert.equal(record(step, { vars: { s: 'all green' } }).message, 'The healer said all green');
});

test('#165 a gate without message_key keeps its English message as today, in pt-BR too', () => {
  I18n.setLanguage('pt-BR');
  const step = { id: 'plain', type: 'human_approval', message: 'Ship {{ vars.s }}?', choices: [{ id: 'yes', label: 'Yes' }] };
  assert.equal(record(step, { vars: { s: 'v2' } }).message, 'Ship v2?');
});

test('#165 Security major_gate in pt-BR: the message is in Portuguese with the package, version, branch and test results', () => {
  I18n.setLanguage('pt-BR');
  const shown = record(securityStep('major_gate'), MAJOR_CTX).message;
  assert.doesNotMatch(shown, /Only a major upgrade/);
  assert.doesNotMatch(shown, /Take the major upgrade:/);
  assert.match(shown, /\bnext\b/);
  assert.match(shown, /15\.5\.28/);
  assert.match(shown, /craftorio\/sec-major-42/);
  assert.match(shown, /auth\.spec\.js and cart\.spec\.js failed/);
  assert.doesNotMatch(shown, /\{\w+\}/, 'no placeholder is left unfilled');
});

test('#165 Security major_gate in English: the workflow\'s English message with the run\'s values', () => {
  const shown = record(securityStep('major_gate'), MAJOR_CTX).message;
  assert.match(shown, /Only a major upgrade of `next` \(to 15\.5\.28\)/);
  assert.match(shown, /craftorio\/sec-major-42/);
  assert.match(shown, /auth\.spec\.js and cart\.spec\.js failed/);
});

for (const id of SECURITY_GATES) {
  test(`#165 Security ${id} in pt-BR: its message differs from the English one and fills every placeholder`, () => {
    const english = record(securityStep(id), MAJOR_CTX).message;
    I18n.setLanguage('pt-BR');
    const shown = record(securityStep(id), MAJOR_CTX).message;
    assert.ok(shown.trim(), 'a message');
    assert.notEqual(shown, english);
    assert.doesNotMatch(shown, /\{\w+\}/);
  });

  test(`#165 Security ${id} in pt-BR: every choice's label and help read in Portuguese, with their catalog keys`, () => {
    const step = securityStep(id);
    I18n.setLanguage('pt-BR');
    const shown = record(step, MAJOR_CTX);
    for (const [i, c] of step.choices.entries()) {
      const got = shown.choices[i];
      assert.equal(got.id, c.id);
      assert.ok(got.label_key, `${c.id} has a label_key`);
      assert.equal(got.label, PT[got.label_key], `${c.id}'s label is the pt-BR catalog's`);
      assert.notEqual(got.label, c.label, `${c.id}'s label is not the English one`);
      if (c.help) {
        assert.ok(got.help_key, `${c.id} has a help_key`);
        assert.equal(got.help, PT[got.help_key], `${c.id}'s help is the pt-BR catalog's`);
        assert.notEqual(got.help, c.help, `${c.id}'s help is not the English one`);
      }
    }
  });
}

test('#165 Security major_gate: its feedback field names a catalog key pt-BR has', () => {
  I18n.setLanguage('pt-BR');
  const fb = record(securityStep('major_gate'), MAJOR_CTX).feedback;
  assert.ok(fb, 'a feedback field');
  assert.ok(fb.label_key, 'feedback has a label_key');
  assert.equal(typeof PT[fb.label_key], 'string');
  assert.ok(PT[fb.label_key].trim());
});
