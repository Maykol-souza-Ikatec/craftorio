// #165 in the morning summary (packages/engine/domains/night/night-watch.js nightMetrics + morningSummary): a gate the
// supervisor on call answered alone with a choice whose catalog text names the run's values (label_params, recorded
// with label and label_key on supervisor.decision by the engine's routeGateAnswer) reads them in the interface
// language, as the Run screen does (gate-panel.js gateAnswerText).
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const night_ = require('../../domains/night/night-watch');

const W0 = Date.parse('2026-11-26T22:00:00.000Z');
const iso = (m) => new Date(W0 + m * 60e3).toISOString();
const night = { startedAt: iso(0), until: iso(540) };
const NOW = W0 + 540 * 60e3;
const REASON = 'The three issues are ready and none is a duplicate.';

test.afterEach(() => I18n.setLanguage('en'));

const run = (decision) => ({
  runId: 'r165',
  events: [
    { type: 'workflow.started', run_id: 'r165', ts: iso(10), project_id: 'p1', issues: [] },
    { type: 'step.started', run_id: 'r165', ts: iso(60), step_id: 'review' },
    { type: 'supervisor.started', run_id: 'r165', ts: iso(60), step_id: 'review', kind: 'escalation', error: 'escalation gate' },
    { type: 'supervisor.decision', run_id: 'r165', ts: iso(61), step_id: 'review', kind: 'escalation', action: 'route', route: 'create', goto: null, cause_class: null, explanation: REASON, instruction: null, ...decision },
    { type: 'step.finished', run_id: 'r165', ts: iso(61), step_id: 'review', visit: 1, output: { choice: 'create', feedback: '', by: 'supervisor' } },
    { type: 'workflow.finished', run_id: 'r165', ts: iso(120), status: 'success', summary: { cost_usd: 1 } },
  ],
});

const strings = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

function line(lang, decision) {
  I18n.setLanguage(lang);
  const s = night_.morningSummary(night_.nightMetrics({ night, log: [], runs: [run(decision)], now: NOW }));
  return strings(s).find((x) => x.includes(REASON)) || '';
}

const WITH_PARAMS = { label: 'Create the 3 issues', label_key: 'engine.issue_review_create_many', label_params: { count: '3' } };

test('#165 morningSummary: in pt-BR the supervisor\'s answer with label_params names the run\'s values', () => {
  const l = line('pt-BR', WITH_PARAMS);
  assert.equal(l.includes('Criar as 3 issues'), true, l);
  assert.equal(l.includes('{count}'), false, l);
});

test('#165 morningSummary: in English the supervisor\'s answer keeps the label with its values', () => {
  const l = line('en', WITH_PARAMS);
  assert.equal(l.includes('Create the 3 issues'), true, l);
});

test('#165 morningSummary: an answer without label_params keeps today\'s translation in pt-BR', () => {
  const l = line('pt-BR', { label: 'Revise: send my note to the writer', label_key: 'engine.issue_review_revise', route: 'revise' });
  assert.equal(l.includes('Revisar: enviar a minha nota ao redator'), true, l);
});
