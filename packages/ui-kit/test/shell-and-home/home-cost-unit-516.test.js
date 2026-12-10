// #516: Home › Overview's "Cost" tile (homeLast24Html, data-testid="home-cost-24h") in tokens, the
// default of #143: "291,3k tokens" at the tile's 18px was wider than a 130px tile (113px of content)
// and ended in "tok…". The figure keeps the tile's size and its unit reads small beside it
// (.home-well-unit), the text unchanged; in dollars the value has no unit part.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadPage } = require('../agent-chat-page-harness');
const { findEl, visibleText } = require('../page-pieces');

const RUN = () => ({ runId: '20261209-100000-c0571516', status: 'success', mock: false, startedAt: new Date(Date.now() - 3600e3).toISOString(), finishedAt: new Date().toISOString(), costUsd: 1.5, tokens: { input: 200000, output: 91300, cache_read: 0, cache_write: 0 } });

async function costTile(settings, lang) {
  const page = await loadPage({ api: { getSettings: async () => ({ ...settings }) } });
  page.sandbox.__lang = lang;
  page.run('I18n.setLanguage(__lang)');
  page.sandbox.__d = { runs: [RUN()] };
  const el = findEl(String(page.run('homeLast24Html(__d)')), (e) => e.attrs['data-testid'] === 'home-cost-24h');
  assert.ok(el, 'the Cost tile is drawn');
  return el;
}

test('#516 Home\'s Cost tile in tokens (pt-BR): the figure in the tile\'s size, "tokens" as a small unit', async () => {
  const el = await costTile({}, 'pt-BR');
  const b = findEl(el.inner, (e) => e.name === 'b');
  assert.match(b.inner, /^291,3k<span class="home-well-unit"> tokens<\/span>$/);
  assert.match(visibleText(el.inner).replace(/\s+/g, ' '), /291,3k tokens/);
});

test('#516 Home\'s Cost tile in dollars has no unit part', async () => {
  const el = await costTile({ costUnit: 'dollars' }, 'en');
  const b = findEl(el.inner, (e) => e.name === 'b');
  assert.equal(b.inner, '$1.50');
});
