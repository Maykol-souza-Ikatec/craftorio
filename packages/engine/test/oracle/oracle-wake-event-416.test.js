// #416 review: a finished run's notice (packages/engine/domains/oracle/oracle-wake.js routineNotice) is marked
// `event: 'finished'` (the feed groups only those), carries its error as a field and its issue's label (run-pr.js
// defaultTitle: "#12 Title (+1)"); an issue with no title reads with one space. A supervisor retry has no marker.
const test = require('node:test');
const assert = require('node:assert/strict');
const { routineNotice } = require('../../domains/oracle/oracle-wake');

const RUN = '20261208-110000-0a1b2c3d';
const finished = (summary, extra = {}) => routineNotice({ run_id: RUN, type: 'workflow.finished', status: 'success', summary, ...extra }, 'finished');

test('#416: a finished run is marked and carries its error and its issue label', () => {
  const n = finished({ issues: [{ number: 12, title: 'A' }, { number: 13, title: 'B' }] }, { status: 'failed', error: 'tests failed' });
  assert.equal(n.event, 'finished');
  assert.equal(n.error, 'tests failed');
  assert.equal(n.issue.label, '#12 A (+1)');
  assert.match(n.text, /^#12 A \(\+1\) finished: .*\(tests failed\)\.$/);
});

test('#416: an issue with no title reads "#7 finished", one space', () => {
  const n = finished({ issues: [{ number: 7 }] });
  assert.match(n.text, /^#7 finished/);
  assert.equal(n.error, '');
});

test('#416: a supervisor retry has no finished marker', () => {
  const n = routineNotice({ run_id: RUN, type: 'supervisor.decision', action: 'retry' }, 'decision');
  assert.equal(n.event, undefined);
});
