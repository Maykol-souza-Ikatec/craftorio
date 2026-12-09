// #165 (developer's own tests): a choice's label_key may be a template, and label_params / help_params carry the run's
// values its catalog text names; approval.requested keeps them for the screens' t(key, params).
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const { methods: gates } = require('../../engine/run/gates');

test.afterEach(() => I18n.setLanguage('en'));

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

const gate = {
  id: 'review', type: 'human_approval', message: 'Ready?',
  choices: [
    { id: 'create', label: 'Create {{ vars.n }} issues', label_key: "engine.issue_review_create{{ '_many' if vars.n > 1 else '' }}", label_params: { count: '{{ vars.n }}' } },
    { id: 'ship', label: 'Ship', label_key: 'engine.release_ship_ship', help: 'Pushes the local {{ vars.base }}', help_key: 'engine.release_ship_ship_help', help_params: { base: '{{ vars.base }}' } },
  ],
};

test('#165 a template label_key picks the key, label_params fill its text in pt-BR', () => {
  I18n.setLanguage('pt-BR');
  const [create, ship] = record(gate, { vars: { n: 3, base: 'main' } }).choices;
  assert.equal(create.label_key, 'engine.issue_review_create_many');
  assert.deepEqual(create.label_params, { count: '3' });
  assert.equal(create.label, 'Criar as 3 issues');
  assert.deepEqual(ship.help_params, { base: 'main' });
  assert.match(ship.help, /o main local/);
});

test('#165 in English the choice keeps its own rendered label and help', () => {
  const [create, ship] = record(gate, { vars: { n: 1, base: 'main' } }).choices;
  assert.equal(create.label_key, 'engine.issue_review_create');
  assert.equal(create.label, 'Create 1 issues');
  assert.equal(ship.help, 'Pushes the local main');
});

test('#165 the answer label carries label_params (gateAnswerLabel)', () => {
  const run = { ...gates, ctx: { inputs: {}, vars: { n: 2 }, steps: {} } };
  assert.deepEqual(run.gateAnswerLabel(gate, 'create'), { label: 'Create 2 issues', label_key: 'engine.issue_review_create_many', label_params: { count: '2' } });
});
