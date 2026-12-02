// #235: domains/machine/pool.js, the bounded pool shared by the dependency guard's registry checks and the
// rule check's guards: results in the items' order whatever finishes first, at most `limit` at a time,
// nothing new started once the signal aborts. Seam: pool(items, limit, fn, signal).
const test = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../../domains/machine/pool');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('pool resolves to the results in the items\' order, whatever finishes first', async () => {
  const out = await pool([30, 5, 15, 0], 4, async (ms, i) => { await sleep(ms); return `${i}:${ms}`; });
  assert.deepEqual(out, ['0:30', '1:5', '2:15', '3:0']);
});

test('pool runs at most `limit` items at a time, and every item once', async () => {
  let now = 0;
  let peak = 0;
  const seen = [];
  await pool([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
    now += 1; peak = Math.max(peak, now);
    await sleep(5);
    seen.push(n);
    now -= 1;
  });
  assert.equal(peak, 3);
  assert.deepEqual(seen.sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7]);
});

test('pool runs one at a time with a limit of 0 or less, and resolves an empty list to []', async () => {
  let now = 0;
  let peak = 0;
  await pool([1, 2, 3], 0, async () => { now += 1; peak = Math.max(peak, now); await sleep(2); now -= 1; });
  assert.equal(peak, 1);
  assert.deepEqual(await pool([], 4, async () => 1), []);
});

test('pool starts no new item once the signal aborts and rejects with its reason', async () => {
  const ac = new AbortController();
  const started = [];
  const stopped = pool([1, 2, 3, 4], 1, async (n) => { started.push(n); if (n === 2) ac.abort(new Error('run stopped')); }, ac.signal);
  await assert.rejects(stopped, /run stopped/);
  assert.deepEqual(started, [1, 2]);
});

test('pool rejects with the error an item throws', async () => {
  await assert.rejects(pool([1, 2], 2, async (n) => { if (n === 2) throw new Error('registry down'); return n; }), /registry down/);
});
