// #381 the Roadmap card of a planned item that waits (an issue it depends on, or a running item touching the same
// expected file) says why, and the owner can let a file wait go. Acceptance test, written before the code
// (added after the review). fronts/build/views/backlog/backlog-roadmap.js is evaluated whole in a vm sandbox
// (test/roadmap-status-helpers.js loadRoadmap), as renderer-roadmap-waiting-merge-797.test.js.
//
// Contract (the seam these tests assume):
// - The service's item carries `waitReason` (roadmap-schedule.js startable): 'waits for #413: same file settings.js'
//   or 'waits for #413'.
// - The card shows it in `data-testid="roadmap-item-wait-reason"`, not styled as an error; no such line without one.
// - An item waiting for a shared file offers the owner's override, a button `data-rm-item="allow-shared-files"`
//   (it sets `allowSharedFiles`); an item waiting for an issue it depends on does not.
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../roadmap-status-helpers');

const view = { showAll: true, since: 'total' };
const runTitle = (r) => (r && (r.title || r.runId)) || 'workflow';
const FILE_WAIT = 'waits for #413: same file settings.js';

const planned = (extra = {}) => H.item('b', 'planned', 412, 'Hide the button', { runId: null, runs: [], error: null, ...extra });
function render(items) {
  const { R } = H.loadRoadmap({ runTitle });
  return R.html(H.roadmapOf([{ id: 'st1', name: '', note: '', items }]), () => {}, view);
}
const byTestId = (html, id) => H.findEl(html, (e) => e.attrs['data-testid'] === id);
const classes = (el) => String(el.attrs.class || '').split(/\s+/);
const itemButton = (box, action) => H.findEl(box.outer, (e) => e.attrs['data-rm-item'] === action);

test('#381 roadmap card: a planned item that waits for a shared file says why', () => {
  const box = H.itemEl(render([planned({ waitReason: FILE_WAIT })]), 'b');
  const line = byTestId(box.outer, 'roadmap-item-wait-reason');
  assert.equal(line === null, false, 'the card has the wait reason line');
  assert.equal(H.visibleText(line.inner).includes(FILE_WAIT), true, H.visibleText(line.inner));
  assert.equal(classes(line).includes('error'), false);
});

test('#381 roadmap card: a planned item with no wait reason has no wait reason line', () => {
  assert.equal(byTestId(H.itemEl(render([planned()]), 'b').outer, 'roadmap-item-wait-reason'), null);
});

test('#381 roadmap card: an item waiting for a shared file offers the owner\'s override; one waiting for a dependency does not', () => {
  const fileBox = H.itemEl(render([planned({ waitReason: FILE_WAIT })]), 'b');
  const depBox = H.itemEl(render([planned({ waitReason: 'waits for #413' })]), 'b');
  assert.deepEqual([itemButton(fileBox, 'allow-shared-files') === null, itemButton(depBox, 'allow-shared-files') === null], [false, true]);
});
