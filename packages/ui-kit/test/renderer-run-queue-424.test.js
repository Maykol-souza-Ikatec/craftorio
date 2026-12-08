// packages/ui-kit/run-queue.js (#424): the sidebar's run queue indicator texts, shared with the Runs screen's Queue
// and Waiting sections. Browser: window.RunQueue; Node: module.exports (indicatorText, reasonText, waitsText).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const load = () => require(path.join(__dirname, '..', 'run-queue.js'));
const q = (queued, waiting) => ({ queued: Array(queued).fill({}), waiting: Array(waiting).fill({}) });

test('#424 indicatorText: "2 queued · 3 waiting", a part at zero left out, empty when both are zero', () => {
  const { indicatorText } = load();
  assert.equal(indicatorText(q(2, 3)), '2 queued · 3 waiting');
  assert.equal(indicatorText(q(1, 0)), '1 queued');
  assert.equal(indicatorText(q(0, 1)), '1 waiting');
  assert.equal(indicatorText(q(0, 0)), '');
  assert.equal(indicatorText(null), '');
});

test('#424 reasonText: a new run waits for a free slot; a returning run says it goes back to fix its PR', () => {
  const { reasonText } = load();
  assert.match(reasonText({ reason: 'slot' }), /free run slot/);
  assert.match(reasonText({ reason: 'returning', pr: 12 }), /PR #12/);
  assert.match(reasonText({ reason: 'returning' }), /going back to work/);
});

test("#424 waitsText: a merge or a person's answer", () => {
  const { waitsText } = load();
  assert.match(waitsText({ waits: 'merge' }), /merge/);
  assert.match(waitsText({ waits: 'gate' }), /person's answer/);
});
