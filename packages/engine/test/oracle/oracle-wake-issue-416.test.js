// #416: a finished run's notice (packages/engine/domains/oracle/oracle-wake.js routineNotice) carries the issue the
// run worked on (summary.issues, backlog.recordedIssues): its key ("#12", "L-3" for a local issue) and title lead
// the sentence instead of the run id; the cost is in the interface language (I18n.formatCost). A run with no issue
// keeps the old sentence with its run id.
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const { routineNotice } = require('../../domains/oracle/oracle-wake');

const RUN = '20261208-110000-0a1b2c3d';
const finished = (summary, extra = {}) => routineNotice({ run_id: RUN, type: 'workflow.finished', status: 'success', summary, ...extra }, 'finished');

test.afterEach(() => I18n.setLanguage('en'));

test('#416: a finished run with a platform issue carries its key and title, and the sentence names them, not the run id', () => {
  const n = finished({ cost_usd: 2.5, issues: [{ number: 12, title: 'Report export', url: 'https://github.com/o/n/issues/12' }] });
  assert.equal(n.issue.key, '#12');
  assert.equal(n.issue.number, 12);
  assert.equal(n.issue.title, 'Report export');
  assert.equal(n.issue.local, false);
  assert.equal(n.issue.url, 'https://github.com/o/n/issues/12');
  assert.equal(n.runId, RUN, 'the run id stays as data');
  assert.match(n.text, /^#12 Report export finished/);
  assert.equal(n.text.includes(RUN), false, n.text);
  assert.equal(n.text.includes(I18n.formatCost(2.5)), true, n.text);
});

test('#416: a local issue reads "L-<n>"', () => {
  const n = finished({ issues: [{ number: 3, title: 'Settings search', local: true }] });
  assert.equal(n.issue.key, 'L-3');
  assert.equal(n.issue.local, true);
  assert.match(n.text, /^L-3 Settings search/);
});

test('#416: several issues keep the first and count the others', () => {
  const n = finished({ issues: [{ number: 12, title: 'A' }, { number: 13, title: 'B' }] });
  assert.equal(n.issue.key, '#12');
  assert.equal(n.issue.more, 1);
});

test('#416: a run with no issue keeps the old sentence with its run id, and issue is null', () => {
  const n = finished({ cost_usd: 1 });
  assert.equal(n.issue, null);
  assert.equal(n.text.includes(RUN), true, n.text);
});

test('#416 pt-BR: the sentence and the money are in Portuguese', () => {
  I18n.setLanguage('pt-BR');
  const n = finished({ cost_usd: 1.25, issues: [{ number: 12, title: 'Report export' }] }, { error: 'boom-416' });
  assert.match(n.text, /^#12 Report export terminou/);
  assert.equal(n.text.includes(I18n.formatCost(1.25, 'pt-BR')), true, n.text);
  assert.equal(n.text.includes('boom-416'), true, 'the error is kept');
});
