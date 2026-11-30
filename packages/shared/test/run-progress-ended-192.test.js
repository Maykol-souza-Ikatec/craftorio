// #189/#192 RunProgress.runEnded / runFailed (run-progress-model.js): the run statuses the Mockups screen
// and its channels share to tell a live run from an ended one (a paused run counts as ended: it waits for
// the owner, not for the designer).
const test = require('node:test');
const assert = require('node:assert/strict');
const { runEnded, runFailed } = require('@craftorio/shared/run-progress-model');

const STATUSES = ['success', 'failed', 'cancelled', 'interrupted', 'paused', 'running', null, undefined, ''];

test('runEnded is true for success, failed, cancelled, interrupted and paused only', () => {
  assert.deepEqual(STATUSES.map((s) => runEnded(s)), [true, true, true, true, true, false, false, false, false]);
});

test('runFailed is true for an ended run that did not succeed', () => {
  assert.deepEqual(STATUSES.map((s) => runFailed(s)), [false, true, true, true, true, false, false, false, false]);
});

test('runEnded ignores an unknown status', () => {
  assert.deepEqual([runEnded('queued'), runFailed('queued'), runEnded('toString')], [false, false, false]);
});
