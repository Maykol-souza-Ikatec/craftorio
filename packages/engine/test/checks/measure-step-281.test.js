// #281: the `type: measure` step's arithmetic (the Perf workflow's baseline and after measures), checked
// through its pure functions, without running a command. Acceptance tests, written before the code: the
// module is loaded inside each test.
// Contract assumed by these tests (packages/engine/engine/measure-step.js):
// - parseMeasure(text) → { <name>: <number> }: the numbers one run of the measure command printed. The
//   measure command prints a JSON object on a line of its own (e.g. {"duration_ms": 120, "rss_mb": 80});
//   the LAST such line wins, other lines (logs, progress) are ignored, non-numeric fields are dropped.
//   No JSON line: {} (the step then records the command's own wall time, which needs no parsing).
// - summarize(samples) → { n, median, min, max, spread }: the N runs of one measure; spread = max - min.
// - compareMeasures(before, after, { metric, target_pct }) → { status: 'pass' | 'fail', gain_pct,
//   regressions: [<name>], rows }: before/after are { <name>: summarize(...) }; lower is better for every
//   measure (time, memory, size, tokens). `metric` is the measure the target is about (default: the first
//   one of `before`); `target_pct` the gain the issue asks for, in percent (20 = 20% lower). Without a
//   target, any significant gain (beyond the measure's noise, its spread) passes. A tracked measure that
//   got worse beyond its noise is a regression and fails the comparison, whatever the gain.
// - measureTable(comparison) → a Markdown before/after table (metric, before median, after median, change).
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../../engine/measure-step');
const stats = (median, spread = 0) => ({ n: 5, median, min: median - spread / 2, max: median + spread / 2, spread });

test('#281 parseMeasure reads the numbers of the JSON line the measure command printed, ignoring the other lines', () => {
  const { parseMeasure } = load();
  const text = 'warming up...\nrun 1/1 done\n{"duration_ms": 120.5, "rss_mb": 80, "label": "cold"}\nbye\n';
  assert.deepEqual({ ...parseMeasure(text) }, { duration_ms: 120.5, rss_mb: 80 });
});

test('#281 parseMeasure: the last JSON line wins', () => {
  const { parseMeasure } = load();
  assert.deepEqual({ ...parseMeasure('{"duration_ms": 300}\n{"duration_ms": 110, "bundle_kb": 512}\n') }, { duration_ms: 110, bundle_kb: 512 });
});

test('#281 parseMeasure: an output without a JSON line (or an empty one) gives no measure', () => {
  const { parseMeasure } = load();
  assert.deepEqual({ ...parseMeasure('') }, {});
  assert.deepEqual({ ...parseMeasure('Done in 1.2s\nnot json {oops\n') }, {});
});

test('#281 summarize gives the median and the spread of an odd number of runs', () => {
  const { summarize } = load();
  const s = summarize([10, 12, 11, 30, 9]);
  assert.deepEqual([s.n, s.median, s.min, s.max, s.spread], [5, 11, 9, 30, 21]);
});

test('#281 summarize: an even number of runs takes the mean of the two middle values; one run has no spread', () => {
  const { summarize } = load();
  assert.equal(summarize([4, 1, 3, 2]).median, 2.5);
  const one = summarize([42]);
  assert.deepEqual([one.n, one.median, one.spread], [1, 42, 0]);
});

test('#281 compareMeasures: the gain meets the issue\'s target → pass, with the gain in percent', () => {
  const { compareMeasures } = load();
  const out = compareMeasures({ duration_ms: stats(100, 2) }, { duration_ms: stats(75, 2) }, { metric: 'duration_ms', target_pct: 20 });
  assert.equal(out.status, 'pass');
  assert.equal(Math.round(out.gain_pct), 25);
  assert.deepEqual(Array.from(out.regressions), []);
});

test('#281 compareMeasures: a real gain below the issue\'s target → fail', () => {
  const { compareMeasures } = load();
  const out = compareMeasures({ duration_ms: stats(100, 2) }, { duration_ms: stats(90, 2) }, { metric: 'duration_ms', target_pct: 20 });
  assert.equal(out.status, 'fail');
  assert.equal(Math.round(out.gain_pct), 10);
});

test('#281 compareMeasures without a target: a significant gain passes, a gain within the noise does not', () => {
  const { compareMeasures } = load();
  assert.equal(compareMeasures({ duration_ms: stats(100, 2) }, { duration_ms: stats(80, 2) }, {}).status, 'pass');
  assert.equal(compareMeasures({ duration_ms: stats(100, 20) }, { duration_ms: stats(98, 20) }, {}).status, 'fail');
});

test('#281 compareMeasures: a tracked measure that regresses fails the comparison even when the target is met', () => {
  const { compareMeasures } = load();
  const before = { duration_ms: stats(100, 2), rss_mb: stats(50, 1) };
  const after = { duration_ms: stats(60, 2), rss_mb: stats(80, 1) };
  const out = compareMeasures(before, after, { metric: 'duration_ms', target_pct: 20 });
  assert.equal(out.status, 'fail');
  assert.deepEqual(Array.from(out.regressions), ['rss_mb']);
});

test('#281 compareMeasures: a tracked measure a little worse but within its noise is not a regression', () => {
  const { compareMeasures } = load();
  const before = { duration_ms: stats(100, 2), rss_mb: stats(50, 4) };
  const after = { duration_ms: stats(60, 2), rss_mb: stats(51, 4) };
  const out = compareMeasures(before, after, { metric: 'duration_ms', target_pct: 20 });
  assert.equal(out.status, 'pass');
  assert.deepEqual(Array.from(out.regressions), []);
});

test('#281 measureTable: a Markdown before/after table with one row per measure', () => {
  const { compareMeasures, measureTable } = load();
  const before = { duration_ms: stats(100, 2), rss_mb: stats(50, 1) };
  const after = { duration_ms: stats(75, 2), rss_mb: stats(50, 1) };
  const table = String(measureTable(compareMeasures(before, after, { metric: 'duration_ms', target_pct: 20 })));
  const lines = table.trim().split('\n');
  assert.match(lines[0], /^\|.*\|$/, 'a Markdown table header');
  assert.match(lines[1], /^\|[\s:|-]+\|$/, 'its separator row');
  const row = lines.find((l) => l.includes('duration_ms'));
  assert.ok(row, table);
  assert.match(row, /100/);
  assert.match(row, /75/);
  assert.match(row, /-25(\.0)?\s*%/);
  assert.ok(lines.some((l) => l.includes('rss_mb')), table);
});
