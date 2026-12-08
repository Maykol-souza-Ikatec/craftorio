// #416: the Oracle's run notices as sentences (fronts/ai/views/oracle/oracle-chat-model.js): noticeView gives the
// issue's label (the engine's, "L-3 Title") as a link (L-n for a local issue, #n for the platform's), says where the
// link goes on hover, ends with the run's error, and falls back to the notice's own text for an older notice;
// groupNotices groups the finished runs that arrived together ("2 runs finished"), never a supervisor retry nor
// notices far apart; showSuggestions keeps the suggested questions until the owner's first question.
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const M = require('../views/oracle/oracle-chat-model');

test.afterEach(() => I18n.setLanguage('en'));

const RUN = '20261208-110000-0a1b2c3d';
const TS = '2026-12-08T11:00:00Z';
const notice = (id, issue, extra = {}) => ({ id, ts: TS, role: 'system', kind: 'notice', event: 'finished', runId: RUN, status: 'success', runCostUsd: 1.5, text: `Run ${RUN} finished`, ...(issue ? { issue } : {}), ...extra });

test('#416: a notice with a platform issue links its label to the issue, the run id not in the sentence', () => {
  const v = M.noticeView(notice('a', { key: '#12', label: '#12 Report export', number: 12, title: 'Report export', url: 'https://github.com/o/n/issues/12' }));
  assert.equal(v.link.label, '#12 Report export');
  assert.deepEqual(v.link.target, { kind: 'issue', number: 12, repo: 'o/n', runId: RUN });
  const sentence = `${v.before}${v.link.label}${v.after}`;
  assert.equal(sentence.includes(RUN), false, sentence);
  assert.equal(sentence.includes(I18n.formatCost(1.5)), true, sentence);
  assert.equal(v.title, 'Open #12 in the Backlog', 'the hover says where the link goes');
});

test('#416: a local issue reads L-<n> and its link carries the key', () => {
  const v = M.noticeView(notice('a', { label: 'L-3 Settings search', number: 3, title: 'Settings search', local: true }));
  assert.equal(v.link.label, 'L-3 Settings search');
  assert.equal(v.link.target.local, true);
  assert.equal(v.link.target.key, 'L-3');
});

test('#416: a failed run keeps its error in the visible sentence', () => {
  const v = M.noticeView(notice('a', { key: '#12', label: '#12 Report export', number: 12 }, { status: 'failed', runError: 'tests failed' }));
  assert.match(v.after, /\(tests failed\)/);
});

test('#416: a failed run\'s notice last in the history is not the chat\'s error state', () => {
  const messages = [{ id: 'u', ts: TS, role: 'user', text: 'Hi?' }, { id: 'o', ts: TS, role: 'oracle', text: 'Hello.' },
    notice('a', { key: '#12', label: '#12 Report export', number: 12 }, { status: 'failed', runError: 'tests failed' })];
  const v = M.chatView({ messages, service: { available: true }, open: true });
  assert.notEqual(v.state, 'error');
  assert.equal(v.resendText, '');
});

test('#416: an older notice (no issue) is its own text, with no link', () => {
  const v = M.noticeView(notice('a', null));
  assert.equal(v.link, null);
  assert.equal(v.before, `Run ${RUN} finished`);
});

test('#416 pt-BR: the sentence and the money are in Portuguese', () => {
  I18n.setLanguage('pt-BR');
  const v = M.noticeView(notice('a', { key: '#12', label: '#12 Report export', number: 12, title: 'Report export' }));
  assert.match(v.after, /terminou/);
  assert.equal(v.after.includes(I18n.formatCost(1.5, 'pt-BR')), true, v.after);
});

test('#416: consecutive finished runs group, a lone notice and other messages stay', () => {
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

test('#416: a supervisor retry next to a finished run does not group with it', () => {
  const retry = { id: 'r', ts: TS, role: 'system', kind: 'notice', runId: RUN, status: 'retry', text: 'Supervisor decided retry' };
  const out = M.groupNotices([retry, notice('a', null)]);
  assert.deepEqual(out.map((m) => m.kind), ['notice', 'notice']);
});

test('#416: finished runs far apart in time do not group', () => {
  const out = M.groupNotices([notice('a', null), notice('b', null, { ts: '2026-12-09T11:00:00Z' }), notice('c', null, { ts: '2026-12-09T11:00:20Z' })]);
  assert.deepEqual(out.map((m) => m.kind), ['notice', 'notice-group']);
  assert.deepEqual(out[1].items.map((m) => m.id), ['b', 'c']);
});

test('#416: the suggestions show until the owner asks, run notices alone do not hide them', () => {
  assert.equal(M.showSuggestions([], 'empty'), true);
  assert.equal(M.showSuggestions([notice('a', null)], 'conversation'), true);
  assert.equal(M.showSuggestions([{ role: 'user', text: 'q' }], 'conversation'), false);
  assert.equal(M.showSuggestions([], 'unavailable'), false);
  assert.equal(M.showSuggestions([], 'paused'), false);
});
