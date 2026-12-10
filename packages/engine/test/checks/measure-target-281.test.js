// #281 review: the measure step's target is a gain in percent, a number ≥ 0; anything else is refused
// (the step answers blocked with the reason) instead of a silent NaN or a negative target that passes a slowdown.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { compareMeasures, parseTarget } = require('../../engine/measure-step');

test('#281 parseTarget: empty is no target; a number or a percent is the target', () => {
  assert.deepEqual(parseTarget(''), { value: null });
  assert.deepEqual(parseTarget(null), { value: null });
  assert.deepEqual(parseTarget('20'), { value: 20 });
  assert.deepEqual(parseTarget(' 12.5% '), { value: 12.5 });
  assert.deepEqual(parseTarget(0), { value: 0 });
});

test('#281 parseTarget: a word or a negative target is an error', () => {
  assert.match(parseTarget('fast').error, /not a gain in percent/);
  assert.match(parseTarget('-20%').error, /not a gain in percent/);
});

test('#281 compareMeasures never passes a slowdown on an invalid target', () => {
  const before = { ms: { n: 3, median: 100, min: 99, max: 101, spread: 2 } };
  const after = { ms: { n: 3, median: 110, min: 109, max: 111, spread: 2 } };
  assert.equal(compareMeasures(before, after, { target_pct: '-20%' }).status, 'fail');
});
