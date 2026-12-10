// #121: the pure model of the Oracle's drawer (fronts/ai/views/oracle/oracle-chat-model.js) gives its
// feed's words in the interface language: an answer's meta (simulated, tokens), who asked for an action
// (the owner, the Oracle, content it read with and without its source) and a delegation's "Asked the …"
// for a known agent, an unknown one (its raw id) and none. English is checked as a guard.
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const M = require('../../views/oracle/oracle-chat-model');

test.afterEach(() => I18n.setLanguage('en'));

const pt = (fn) => { I18n.setLanguage('pt-BR'); return fn(); };

test('#121 pt-BR: a simulated answer\'s meta says it in Portuguese', () => {
  const parts = pt(() => M.metaParts({ simulated: true, costUsd: 0, tokens: { input: 1200, output: 34 } }));
  assert.equal(parts.includes('simulated'), false, parts.join(' · '));
  assert.equal(parts.includes('simulado'), true, parts.join(' · '));
  assert.equal(parts.some((p) => p.includes('1.234') /* #387: I18n.formatNumber in pt-BR */), true, `the token count is kept: ${parts.join(' · ')}`);
});

test('#121 pt-BR: who asked for an action is in Portuguese (owner, Oracle, content with and without its source)', () => {
  const owner = pt(() => M.actionView({ status: 'proposed', requestedBy: 'owner' }).requester);
  const oracle = pt(() => M.actionView({ status: 'proposed', requestedBy: 'oracle' }).requester);
  const content = pt(() => M.actionView({ status: 'proposed', requestedBy: 'content' }).requester);
  const sourced = pt(() => M.actionView({ status: 'proposed', requestedBy: 'content', source: 'issue #42' }).requester);
  for (const s of [owner, oracle, content, sourced]) assert.equal(/You asked|proposal|Requested by|check it before/.test(s), false, s);
  assert.equal(new Set([owner, oracle, content]).size, 3, `three different requesters: ${owner} | ${oracle} | ${content}`);
  assert.equal(sourced.includes('issue #42'), true, sourced);
  assert.equal(content.includes('issue #42'), false, content);
});

test('#121 pt-BR: a delegation names a known agent in Portuguese', () => {
  const head = pt(() => M.delegationParts({ to: 'issue-draft', costUsd: 0.1 })[0]);
  assert.equal(/Asked the|issue draft/.test(head), false, head);
  assert.equal(head.includes('Product Owner'), true, head);
});

test('#121 pt-BR: a delegation to an unknown agent keeps its raw id, and one with no agent says "agente"', () => {
  const unknown = pt(() => M.delegationParts({ to: 'night-auditor', costUsd: 0 })[0]);
  const none = pt(() => M.delegationParts({ costUsd: 0 })[0]);
  assert.equal(unknown.includes('night-auditor'), true, unknown);
  assert.equal(/Asked the/.test(unknown), false, unknown);
  assert.equal(/Asked the|\bagent\b/.test(none), false, none);
  assert.equal(none.includes('agente'), true, none);
});

test('#121 guard: in English the meta, the requester and the delegation stay English', () => {
  assert.equal(M.metaParts({ simulated: true, costUsd: 0, tokens: { input: 5 } }).includes('simulated'), true);
  assert.equal(M.actionView({ status: 'proposed', requestedBy: 'owner' }).requester, 'You asked for it');
  assert.match(M.delegationParts({ to: 'product-owner' })[0], /^Asked the Product Owner$/);
});
