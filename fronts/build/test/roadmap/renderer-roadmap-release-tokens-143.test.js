// #143: the Roadmap's release block (its release run's cost) and dashed version line (the shipped
// release's cost) follow Settings › "Show costs in" through RoadmapMeters.costOf
// (fronts/build/views/backlog/backlog-roadmap-meters.js, backlog-roadmap.js release block):
// Tokens (the default) reads runTokens / costTokens; Dollars reads runCost / cost as before (#291).
// A release with no token figure shows no cost in Tokens, never a "$" or "0 tokens".
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../roadmap-status-helpers');

const ALL = { showAll: true, since: 'total' };
const load = (settings) => { const loaded = H.loadRoadmap(); if (settings) loaded.sandbox.state.settings = settings; return loaded; };
const done = (id, n, runId) => H.item(id, 'done', n, `Issue ${n}`, { runId, runs: [runId] });

function fixture(rel) {
  return {
    roadmap: {
      state: 'paused',
      stages: [
        { id: 'st1', name: 'Login', note: '', items: [done('i1', 1, 'r1'), done('i2', 2, 'r2')] },
        { kind: 'release', id: 'rel-entry-100', name: '1.0.0', status: 'shipped', runId: 'rel-100' },
        { id: 'st2', name: 'Reports', note: '', items: [H.item('i3', 'planned', 3, 'Issue 3')] },
      ],
    },
    issues: [1, 2, 3].map((n) => ({ number: n, title: `Issue ${n}`, labels: [], epic: 'E1' })),
    epics: [{ id: 'E1', title: 'Accounts' }],
    releases: {
      releases: [{
        version: '1.0.0', status: 'shipped', runId: 'rel-100', tag: 'v1.0.0', date: '2026-10-05T12:00:00Z',
        commit: 'abc1234def567890abc1234def567890abc12345', issues: [{ number: 1 }, { number: 2 }], runs: ['r1', 'r2', 'rel-100'],
        durationMs: 30 * 60000, cost: 4.5, runCost: 2.46, ...rel,
      }],
    },
  };
}

const byTestId = (html, id) => H.findAll(html, (e) => e.attrs['data-testid'] === id);
const blockText = (html) => { const el = byTestId(html, 'roadmap-release-block').find((e) => e.attrs['data-release'] === '1.0.0'); assert.ok(el, 'a roadmap-release-block for 1.0.0'); return H.visibleText(el.inner); };
const lineText = (html) => { const el = byTestId(html, 'roadmap-release-line').find((e) => H.visibleText(e.inner).includes('1.0.0')); assert.ok(el, 'a roadmap-release-line for 1.0.0'); return `${H.visibleText(el.inner)} ${el.attrs['aria-label'] || ''}`; };

test('#143 Tokens (default): the release block shows its release run\'s tokens and the version line the release\'s tokens, no $', () => {
  const html = load().R.html(fixture({ runTokens: 230000, costTokens: 1200000 }), () => {}, ALL);
  const block = blockText(html);
  assert.match(block, /230k\s*tokens/);
  assert.doesNotMatch(block, /\$/);
  const line = lineText(html);
  assert.match(line, /1[.,]2M\s*tokens/);
  assert.doesNotMatch(line, /\$\s*4[.,]50/);
});

test('#143 Dollars: the release block and the version line read in US$ as before', () => {
  const html = load({ costUnit: 'dollars' }).R.html(fixture({ runTokens: 230000, costTokens: 1200000 }), () => {}, ALL);
  const block = blockText(html);
  assert.match(block, /\$2[.,]46/);
  assert.doesNotMatch(block, /tokens/);
  const line = lineText(html);
  assert.match(line, /\$4[.,]50/);
  assert.doesNotMatch(line, /1[.,]2M/);
});

test('#143 Tokens: a release with no token figure shows no cost (no $, no "0 tokens")', () => {
  const html = load({ costUnit: 'tokens' }).R.html(fixture({ runTokens: null, costTokens: null }), () => {}, ALL);
  for (const text of [blockText(html), lineText(html)]) {
    assert.doesNotMatch(text, /\$/);
    assert.doesNotMatch(text, /\btokens\b/);
  }
  assert.match(lineText(html), /v1\.0\.0/);
});
