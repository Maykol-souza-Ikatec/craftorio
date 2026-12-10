// #143: the Roadmap header's Forecast column (backlog-live.js statsHtml, from RoadmapSummary.stats
// forecastTokens) in Tokens (the default): "≈ <tokens>" summed from the items with a token estimate,
// its time from those same items (longest per stage), and the "+ n without estimate" hint counting and
// naming the items with no token estimate (an older US$-only estimate included). Dollars reads as in #421.
// Sandbox as renderer-roadmap-summary-421.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const H = require('../roadmap-status-helpers');

const VIEW = { showAll: false, since: 'total' };
const SUMMARY = ['..', '..', '..', 'packages', 'shared', 'roadmap-summary.js'];

function load(settings) {
  const out = H.loadRoadmap();
  if (settings) out.sandbox.state.settings = settings;
  vm.runInContext(H.read(...SUMMARY), out.sandbox);
  vm.runInContext(H.read('views', 'backlog', 'backlog-live.js'), out.sandbox);
  return out;
}

const estimate = (usd, tokens, minutes) => ({ usd, tokens, minutes, runs: 3, basis: 'From 3 past runs' });
// left: i2 400k tokens / 20 min (Codex, no US$), i3 $1.00 / 40 min with no tokens (an older estimate),
// i4 no estimate (stage 2), i5 800k tokens / $3.00 / 60 min (stage 3)
function fixture() {
  return {
    roadmap: {
      state: 'paused',
      stages: [
        { id: 'st2', name: 'Profile', note: '', items: [
          H.item('i2', 'planned', 2, 'Issue 2', { estimate: estimate(null, 400000, 20) }),
          H.item('i3', 'planned', 3, 'Issue 3', { estimate: estimate(1, null, 40) }),
          H.item('i4', 'planned', 4, 'Issue 4', { estimate: null }),
        ] },
        { id: 'st3', name: 'Reports', note: '', items: [H.item('i5', 'planned', 5, 'Issue 5', { estimate: estimate(3, 800000, 60) })] },
      ],
    },
    issues: [2, 3, 4, 5].map((n) => ({ number: n, title: `Issue ${n}`, labels: [] })),
  };
}

const byTestId = (html, id) => H.findAll(html, (e) => e.attrs['data-testid'] === id);
function forecast(settings) {
  const html = load(settings).R.html(fixture(), () => {}, VIEW);
  const stats = byTestId(html, 'roadmap-stats')[0];
  assert.ok(stats, 'the numbers band of the header');
  const col = byTestId(stats.outer, 'roadmap-stat').find((c) => H.visibleText(byTestId(c.outer, 'roadmap-stat-label')[0].inner).trim() === 'Forecast');
  assert.ok(col, 'a "Forecast" column');
  const tips = H.elements(col.outer).flatMap((e) => [e.attrs.title || '', e.attrs['aria-label'] || '']).join('\n');
  return { text: H.visibleText(col.inner), tips };
}

test('#143 Tokens (default): the Forecast sums the token estimates and its time counts only those items', () => {
  const { text } = forecast();
  assert.match(text, /≈ 1[.,]2M\s*tokens/, text);
  assert.match(text, /1 h 20 min/, text);
  assert.doesNotMatch(text, /\$/, text);
});

test('#143 Tokens: "+ 2 without estimate" names the item with only a US$ estimate and the one with none', () => {
  const { text, tips } = forecast({ costUnit: 'tokens' });
  assert.match(text, /\+ ?2 without estimate/, text);
  assert.match(tips, /Issue 3/);
  assert.match(tips, /Issue 4/);
  assert.doesNotMatch(tips, /Issue 2|Issue 5/);
});

test('#143 Dollars: the Forecast reads in US$ and the hint names the items with no US$ estimate (the Codex one included)', () => {
  const { text, tips } = forecast({ costUnit: 'dollars' });
  assert.match(text, /≈ \$4[.,]00/, text);
  assert.doesNotMatch(text, /tokens/, text);
  assert.match(text, /\+ ?2 without estimate/, text);
  assert.match(tips, /Issue 2/);
  assert.match(tips, /Issue 4/);
  assert.doesNotMatch(tips, /Issue 3|Issue 5/);
});
