// #121: the Oracle's routine notices (packages/engine/domains/oracle/oracle-wake.js routineNotice) are shown
// in its feed, so they read in the interface language (the engine's I18n follows it). Every variant: a run
// finished (with and without an error), cancelled, seen in another app process, an agent interrupted (with
// and without its step), the app closed during the run, a supervisor retry / resume (with and without a step).
// The run id, the status and the cost stay as data. English is checked as a guard.
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const { routineNotice } = require('../../domains/oracle/oracle-wake');

const RUN = '20261128-120000-0a1b2c3d';
const ENGLISH = /\b(finished|cost|interrupted|another app process|an agent|supervisor decided|nothing for you)\b/;

test.afterEach(() => I18n.setLanguage('en'));

const notice = (lang, ev, kind) => { I18n.setLanguage(lang); return routineNotice({ run_id: RUN, ...ev }, kind); };

const VARIANTS = [
  ['a run that finished with its cost', { type: 'workflow.finished', status: 'success', summary: { cost_usd: 0.4 } }, 'finished'],
  ['a run that finished with an error', { type: 'workflow.finished', status: 'cancelled', error: 'stopped by the owner' }, 'finished'],
  ['a run seen in another app process', { type: 'run.elsewhere' }, 'interrupted'],
  ['an agent interrupted at a step', { type: 'log', kind: 'agent_interrupted', step_id: 'develop' }, 'interrupted'],
  ['an agent interrupted with no step', { type: 'log', kind: 'agent_interrupted' }, 'interrupted'],
  ['a run interrupted by the app closing', { type: 'run.interrupted' }, 'interrupted'],
  ['a supervisor retry at a step', { type: 'supervisor.decision', action: 'retry', step_id: 'tests' }, 'stall'],
  ['a supervisor resume with no step', { type: 'supervisor.decision', decision: 'resume' }, 'stall'],
];

for (const [name, ev, kind] of VARIANTS) {
  test(`#121 pt-BR: the notice of ${name} is in Portuguese and keeps the run id`, () => {
    const n = notice('pt-BR', ev, kind);
    assert.notEqual(n, null, 'a routine event gives a notice');
    assert.equal(n.runId, RUN);
    assert.equal(n.text.includes(RUN), true, n.text);
    assert.equal(ENGLISH.test(n.text), false, n.text);
    if (ev.step_id) assert.equal(n.text.includes(ev.step_id), true, `the step is named: ${n.text}`);
  });
}

test('#121 pt-BR: a finished run\'s notice keeps its cost and the error git or the engine wrote', () => {
  const n = notice('pt-BR', { type: 'workflow.finished', status: 'failed', error: 'FAIL-121 boom', summary: { cost_usd: 1.25 } }, 'finished');
  assert.equal(n.costUsd, 1.25);
  assert.equal(n.status, 'failed');
  // #416: money in the interface language (I18n.formatCost, #387)
  assert.equal(n.text.includes(I18n.formatCost(1.25, 'pt-BR')), true, n.text);
  assert.equal(n.text.includes('FAIL-121 boom'), true, n.text);
});

test('#121 pt-BR: a supervisor decision that needs the owner still gives no notice (it wakes the model)', () => {
  assert.equal(notice('pt-BR', { type: 'supervisor.decision', action: 'escalate' }, 'stall'), null);
});

test('#121 guard: in English the notices still read in English', () => {
  assert.match(notice('en', VARIANTS[0][1], 'finished').text, /finished/);
  assert.match(notice('en', VARIANTS[2][1], 'interrupted').text, /another app process/);
  assert.match(notice('en', VARIANTS[6][1], 'stall').text, /retry/);
});
