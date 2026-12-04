// Runs board (LAB): the mock data source keeps the contract runsboard.js reads (runsboard-data.js
// header), so a real implementation can replace it without touching the screen.
const test = require('node:test');
const assert = require('node:assert');
const Data = require('../views/runsboard/runsboard-data');

test('runs board data: load returns the snapshot shape, every async', async () => {
  const s = await Data.load({});
  for (const k of ['summary', 'attention', 'running', 'done', 'counts', 'workflows', 'origins']) assert.ok(k in s, k);
  for (const r of s.running) for (const step of Data.STEPS) assert.ok(r.steps[step], `${r.id} has ${step}`);
  assert.equal(s.done[0].day, 'today');
});

test('runs board data: the filters narrow the lists', async () => {
  const failed = await Data.load({ status: 'failed' });
  assert.ok(failed.done[0].runs.every((r) => r.status === 'failed' || r.children?.some((c) => c.status === 'failed')));
  assert.equal(failed.running.length, 0);
  const q = await Data.load({ q: '#202' });
  assert.equal(q.done[0].runs.length, 1);
});

test('runs board data: detail and act resolve for a listed run', async () => {
  const d = await Data.detail('20261203-2150-run202');
  assert.equal(d.status, 'failed');
  assert.ok(d.timeline.length);
  assert.deepEqual(await Data.act('retry', d.id), { ok: true, mock: true, action: 'retry', runId: d.id });
  assert.equal(await Data.detail('nope'), null);
});
