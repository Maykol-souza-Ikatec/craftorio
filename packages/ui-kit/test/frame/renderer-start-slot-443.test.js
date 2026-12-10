// #443: with concurrent runs off (the default), the Start drawer's button follows the engine's slot rule
// (#423): a run that only waits (at a human gate, for its PR merge; runs:active holdsSlot false) gives
// its slot back and leaves Start free; a run working (holdsSlot true) still blocks it ("A workflow is
// already running"). Driven through the whole page (renderer-app-harness.js): runs:active read when the
// window loads (loadActiveRuns), then the header's renderHeader() labels and disables #btn-start.
// The drawer's own oneRunAtATime is covered in renderer-start-drawer.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('../renderer-app-harness');

const activeRun = (holdsSlot) => ({
  runId: 'r1', workflow: 'fixture', file: 'fixture.yaml', mock: false, status: 'running', inputs: {},
  gates: holdsSlot ? [] : [{ approval_id: 'g1', step_id: 'review', message: 'Merge?' }], waiting: holdsSlot ? 0 : 1, holdsSlot,
});

async function bootWith(list) {
  const page = loadApp({ api: { listActiveRuns: async () => list, runEvents: async () => [] } });
  await page.boot();
  await page.settle(30);
  page.run('renderHeader()');
  return page;
}

test('#443 one run that only waits (holdsSlot false): the Start button is not blocked', async () => {
  const page = await bootWith([activeRun(false)]);
  assert.equal(page.run('oneRunAtATime()'), false);
  assert.notEqual(page.el('#btn-start').textContent, 'A workflow is already running');
});

test('#443 one run working (holdsSlot true): the Start button says a workflow is already running, disabled', async () => {
  const page = await bootWith([activeRun(true)]);
  assert.equal(page.run('oneRunAtATime()'), true);
  assert.equal(page.el('#btn-start').textContent, 'A workflow is already running');
  assert.equal(page.el('#btn-start').disabled, true);
});
