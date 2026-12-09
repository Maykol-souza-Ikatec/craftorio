// #435 review: the waiting refactor stage stays last when the owner adds a stage after it (the
// Backlog's add stage, a move to a new last stage). #132: only stages saved before carry it (placeWaiting removed).

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanStages } = require('../../domains/roadmap/roadmap');
const { dropWaitingSuffix, WAITING_STAGE_NAME } = require('../../domains/refactor/refactor-cadence');

const item = (id, number) => ({ id, workflow: 'refactor', number, title: `Issue ${number}`, status: 'planned', files: [] });
const previous = {
  stages: [
    { id: 's1', name: 'One', items: [item('i1', 1)] },
    { id: 'sw', name: WAITING_STAGE_NAME, disabled: true, waiting: true, items: [item('i2', 2)] },
  ],
};

test('a stage the owner adds after the waiting stage goes before it', () => {
  const saved = cleanStages([...previous.stages, { name: '', note: '', items: [item(null, 3)] }], { previous });
  assert.deepEqual(saved.map((s) => s.id === 'sw'), [false, false, true]);
  assert.equal(saved[2].waiting, true);
});

test('a reorder of stored stages is kept as asked', () => {
  const saved = cleanStages([previous.stages[1], previous.stages[0]], { previous });
  assert.deepEqual(saved.map((s) => s.id), ['sw', 's1']);
});

test('a save that enables the waiting stage and adds a stage after it is kept as asked', () => {
  const enabled = { ...previous.stages[1], disabled: false };
  const saved = cleanStages([previous.stages[0], enabled, { name: 'New', note: '', items: [item(null, 3)] }], { previous });
  assert.deepEqual(saved.map((s) => s.id === 's1' || s.id === 'sw' ? s.id : 'new'), ['s1', 'sw', 'new']);
  assert.equal(!!saved[1].disabled, false);
});

test('dropWaitingSuffix removes only the waiting suffix', () => {
  assert.equal(dropWaitingSuffix(WAITING_STAGE_NAME), 'Refactor');
  assert.equal(dropWaitingSuffix('Cleanup'), 'Cleanup');
});
