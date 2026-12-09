// #451: a gate event identical to the gate already open (same run, same step, same message, nothing
// answered in between) does not wake the Oracle again: before, every app start re-emitted the waiting gate
// (a new id after run.recovered) and each one cost a model turn that only said nothing had changed.
// Seam: createWake (packages/engine/domains/oracle/oracle-wake.js) with a stub onWake.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { createWake } = require('../../domains/oracle/oracle-wake');

function wakeOf(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-wake-451-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const events = new EventEmitter();
  const batches = [];
  const wake = createWake({ events, settings: () => ({}), file: () => path.join(dir, 'wake.json'), onWake: (b) => { batches.push(b); return {}; }, batchMs: 60e3 });
  t.after(() => wake.stop());
  return { wake, events, batches };
}

const RUN = '20261207-074417-fa640455';
const gate = (id, extra = {}) => ({ ts: '2026-12-08T10:00:00Z', type: 'approval.requested', run_id: RUN, approval_id: id, step_id: 'edit', message: 'Edit the document?', ...extra });

test('#451 wake: the same open gate re-emitted after a recovery does not wake the Oracle again', async (t) => {
  const { events, wake, batches } = wakeOf(t);
  events.emit('run:event', gate('a1'));
  await wake.flush();
  assert.equal(batches.length, 1, 'the first gate wakes the Oracle');

  events.emit('run:event', { ts: '2026-12-08T11:00:00Z', type: 'run.recovered', run_id: RUN, step_id: 'edit', gate: true, lost_turns: [] });
  events.emit('run:event', gate('a2', { ts: '2026-12-08T11:00:01Z' }));
  events.emit('run:event', gate('a2', { ts: '2026-12-08T11:00:02Z' }));
  await wake.flush();
  assert.equal(batches.length, 1, 'a repeat of the open gate (no answer in between) wakes nothing');
});

test('#451 wake: a gate asked again after it was answered still wakes the Oracle', async (t) => {
  const { events, wake, batches } = wakeOf(t);
  events.emit('run:event', gate('a1'));
  await wake.flush();
  events.emit('run:event', { ts: '2026-12-08T10:05:00Z', type: 'approval.resolved', run_id: RUN, approval_id: 'a1', step_id: 'edit', approved: false });
  events.emit('run:event', gate('a2', { ts: '2026-12-08T10:30:00Z' }));
  await wake.flush();
  assert.equal(batches.length, 2, 'a new visit of the gate is new information');
});
