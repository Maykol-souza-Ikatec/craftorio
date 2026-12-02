// #143 review: the roadmap summary in tokens counts the minutes of the items with a token estimate (an unpriced
// Codex item has tokens and minutes, no US$) and lists the items without a token estimate; "By release" reads
// tokens when given the token format.
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../roadmap-summary');

const codex = (id, tokens, minutes) => ({ id, title: `Item ${id}`, status: 'planned', estimate: { usd: null, tokens, minutes } });
const old = (id, usd, minutes) => ({ id, title: `Item ${id}`, status: 'planned', estimate: { usd, minutes } });

test('#143 a Codex-only roadmap: forecastTokens carries the minutes of its token estimates', () => {
  const s = S.stats({ stages: [{ id: 's1', items: [codex('a', 2000000, 25), codex('b', 500000, 40)] }] });
  assert.equal(s.forecast, null);
  assert.deepEqual([s.forecastTokens.tokens, s.forecastTokens.minutes, s.forecastTokens.withoutTokens], [2500000, 40, 0]);
});

test('#143 mixed items: the token forecast lists the items without a token estimate, not the ones without US$', () => {
  const s = S.stats({ stages: [{ id: 's1', items: [codex('a', 1000000, 20), old('b', 1.5, 60)] }] });
  assert.deepEqual(s.forecastTokens.withoutTokenItems.map((x) => x.id), ['b']);
  assert.equal(s.forecastTokens.minutes, 20);
  assert.deepEqual(s.withoutEstimate.map((x) => x.id), ['a']);
  assert.equal(s.forecast.minutes, 60);
});

test('#143 "By release" reads tokens with the token format, US$ without it', () => {
  const roadmap = { stages: [{ id: 's1', items: [codex('a', 1200000, 30)], release: { name: '1.0.0' } }, { id: 's2', items: [old('b', 2, 10)] }] };
  const fmt = { open: true, money: (n) => `$${n.toFixed(2)}`, minutes: (n) => `${n} min` };
  const tokens = S.byReleaseHtml(roadmap, { ...fmt, tokens: (n) => `${n} tokens` });
  assert.match(tokens, /≈ 1200000 tokens · ≈ 30 min/);
  assert.doesNotMatch(tokens, /\$0\.00/);
  const dollars = S.byReleaseHtml(roadmap, fmt);
  assert.match(dollars, /≈ \$0\.00 · ≈ 0 min/);
  assert.match(dollars, /≈ \$2\.00 · ≈ 10 min/);
});
