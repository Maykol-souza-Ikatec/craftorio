// #416: the Oracle's run notices as sentences (fronts/ai/views/oracle/oracle-chat-model.js): noticeView gives the
// issue's key and title as a link (L-n for a local issue, #n for the platform's) with the run id only on hover,
// and falls back to the notice's own text for an older notice; groupNotices groups the notices that arrived
// together ("2 runs finished"); showSuggestions keeps the suggested questions until the owner's first question.
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const M = require('../views/oracle/oracle-chat-model');

test.afterEach(() => I18n.setLanguage('en'));

const RUN = '20261208-110000-0a1b2c3d';
const notice = (id, issue, extra = {}) => ({ id, ts: '2026-12-08T11:00:00Z', role: 'system', kind: 'notice', runId: RUN, status: 'success', runCostUsd: 1.5, text: `Run ${RUN} finished`, ...(issue ? { issue } : {}), ...extra });

test('#416: a notice with a platform issue links its key and title to the issue, the run id only on hover', () => {
  const v = M.noticeView(notice('a', { key: '#12', number: 12, title: 'Report export', url: 'https://github.com/o/n/issues/12' }));
  assert.equal(v.link.label, '#12 Report export');
  assert.deepEqual(v.link.target, { kind: 'issue', number: 12, repo: 'o/n', runId: RUN });
  const sentence = `${v.before}${v.link.label}${v.after}`;
  assert.equal(sentence.includes(RUN), false, sentence);
  assert.equal(sentence.includes(I18n.formatCost(1.5)), true, sentence);
  assert.equal(v.title.includes(RUN), true, 'the run id is on hover');
});

test('#416: a local issue reads L-<n> (its key computed when the notice has none)', () => {
  const v = M.noticeView(notice('a', { number: 3, title: 'Settings search', local: true }));
  assert.equal(v.link.label, 'L-3 Settings search');
  assert.equal(v.link.target.local, true);
});

test('#416: an older notice (no issue) is its own text, with no link', () => {
  const v = M.noticeView(notice('a', null));
  assert.equal(v.link, null);
  assert.equal(v.before, `Run ${RUN} finished`);
});

test('#416 pt-BR: the sentence and the money are in Portuguese', () => {
  I18n.setLanguage('pt-BR');
  const v = M.noticeView(notice('a', { key: '#12', number: 12, title: 'Report export' }));
  assert.match(v.after, /terminou/);
  assert.equal(v.after.includes(I18n.formatCost(1.5, 'pt-BR')), true, v.after);
});

test('#416: consecutive notices group, a lone notice and other messages stay', () => {
  const user = { id: 'u', role: 'user', text: 'hi' };
  const out = M.groupNotices([notice('a', null), notice('b', null), notice('c', null), user, notice('d', null)]);
  assert.equal(out.length, 3);
  assert.equal(out[0].kind, 'notice-group');
  assert.equal(out[0].id, 'a');
  assert.deepEqual(out[0].items.map((m) => m.id), ['a', 'b', 'c']);
  assert.equal(out[1], user);
  assert.equal(out[2].kind, 'notice');
  assert.equal(I18n.t('oracle_chat_model.runs_finished', { count: 2 }), '2 runs finished');
});

test('#416: the suggestions show until the owner asks, run notices alone do not hide them', () => {
  assert.equal(M.showSuggestions([], 'empty'), true);
  assert.equal(M.showSuggestions([notice('a', null)], 'conversation'), true);
  assert.equal(M.showSuggestions([{ role: 'user', text: 'q' }], 'conversation'), false);
  assert.equal(M.showSuggestions([], 'unavailable'), false);
  assert.equal(M.showSuggestions([], 'paused'), false);
});
