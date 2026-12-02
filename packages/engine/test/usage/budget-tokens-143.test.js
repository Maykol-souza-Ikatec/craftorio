// #143 acceptance tests (written before the code): budgets settable in tokens. The spending budget the
// roadmaps check (packages/engine/domains/usage/budget.js) and the Oracle's daily budget
// (packages/engine/domains/oracle/oracle.js); a budget in dollars keeps working.
//
// Contract assumed (the developer implements it):
// - settings.budget may hold `dailyTokens` / `nightlyTokens` next to `dailyUsd` / `nightlyUsd`;
//   budgetSettings normalizes them like the US$ caps (null when unset or 0).
// - spentSince(runs, since, opts) → { usd, tokens, estimated, runs }: `tokens` is input + output of the
//   real runs' sessions (Codex included; cache reads and writes left out, session-cost.js sessionTokens).
// - budgetState(...).day (and .night) add `spentTokens` and `limitTokens` (null without a token cap).
// - overBudget(state, next): `next` is a number (US$, as today) or `{ usd, tokens }`. A token cap is
//   passed when spentTokens >= limitTokens or spentTokens + next.tokens > limitTokens; the answer then
//   carries `unit: 'tokens'`, `spentTokens`, `limitTokens`, `nextTokens` (a US$ cap's answer keeps
//   spentUsd / limitUsd / nextUsd, and may say `unit: 'usd'`).
// - pauseMessage(over, stage): `stage` a number (US$) or `{ usd, tokens }`; a token cap's message speaks
//   in tokens ("Budget reached: 800k tokens of 1M tokens today; next stage ≈ 300k tokens. …").
// - The Oracle: settings.oracle.dailyBudgetTokens (0 or unset: no token cap) refuses a question once
//   today's turns used that many tokens (input + output of its usage.jsonl lines, cache left out), with
//   { refused: { reason: 'daily-budget', text } }, the text in tokens.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const loadBudget = () => require('../../domains/usage/budget');
const loadOracle = () => require('../../domains/oracle/oracle');

const NOW = new Date('2026-12-01T12:00:00Z');
const tok = (input, output, cache_read = 0, cache_write = 0) => ({ input, output, cache_read, cache_write, reasoning: 0 });

// today's real run: a Claude session (US$ 0.93) and a Codex one (no US$); 800k tokens, 4.5M of cache;
// a simulated run (mock) that never counts
const RUNS = [
  { runId: 'r1', startedAt: '2026-12-01T09:00:00Z', mock: false, sessions: [
    { provider: 'claude', model: 'claude-opus-5-5', cost_usd: 0.93, tokens: tok(500000, 100000, 3000000, 500000) },
    { provider: 'codex', model: 'gpt-5-codex', cost_usd: null, tokens: tok(150000, 50000, 1000000, 0) },
  ] },
  { runId: 'sim', startedAt: '2026-12-01T10:00:00Z', mock: true, sessions: [{ provider: 'mock', model: 'mock', cost_usd: 0, tokens: tok(9000000, 9000000) }] },
];
const stateWith = (budget) => loadBudget().budgetState({ settings: { budget, timeZone: 'UTC' }, runs: RUNS, now: NOW });

test('#143 spentSince counts input + output tokens of today\'s real runs, Codex included, cache left out', () => {
  const spent = loadBudget().spentSince(RUNS, '2026-12-01T00:00:00Z');
  assert.equal(spent.tokens, 800000);
});

test('#143 budgetState: a daily budget in tokens gives the day its token limit and what it used', () => {
  const { day } = stateWith({ dailyTokens: 1000000 });
  assert.deepEqual({ spentTokens: day.spentTokens, limitTokens: day.limitTokens, limitUsd: day.limitUsd }, { spentTokens: 800000, limitTokens: 1000000, limitUsd: null });
});

test('#143 overBudget refuses a start whose token estimate would pass the daily token budget, not one within it', () => {
  const { overBudget } = loadBudget();
  const state = stateWith({ dailyTokens: 1000000 });
  const over = overBudget(state, { usd: 1, tokens: 300000 });
  assert.ok(over, '800k used + 300k next passes a 1M budget');
  assert.deepEqual({ period: over.period, unit: over.unit, spentTokens: over.spentTokens, limitTokens: over.limitTokens, nextTokens: over.nextTokens }, { period: 'day', unit: 'tokens', spentTokens: 800000, limitTokens: 1000000, nextTokens: 300000 });
  assert.equal(overBudget(state, { usd: 1, tokens: 100000 }), null, '800k + 100k stays within 1M');
});

test('#143 a budget in dollars keeps working when the next start is given in both units', () => {
  const over = loadBudget().overBudget(stateWith({ dailyUsd: 1 }), { usd: 0.5, tokens: 10 });
  assert.ok(over, 'US$ 0.93 spent + US$ 0.50 next passes a US$ 1 budget');
  assert.deepEqual({ period: over.period, spentUsd: over.spentUsd, limitUsd: over.limitUsd }, { period: 'day', spentUsd: 0.93, limitUsd: 1 });
});

test('#143 pauseMessage: a token budget\'s pause speaks in tokens', () => {
  const { overBudget, pauseMessage } = loadBudget();
  const over = overBudget(stateWith({ dailyTokens: 1000000 }), { usd: 1, tokens: 300000 });
  assert.ok(over, 'the start is over the budget');
  const text = pauseMessage(over, { usd: 1, tokens: 300000 });
  assert.match(text, /800k tokens/);
  assert.match(text, /1M tokens/);
  assert.match(text, /300k tokens/);
  assert.doesNotMatch(text, /\$/);
});

// ---- the Oracle's daily budget ----------------------------------------------------------------------

function oracleIn(t, settings, lines) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-tokens-143-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'usage.jsonl'), `${lines.map((l) => JSON.stringify({ provider: 'claude', model: 'claude-opus-5-5', ts: new Date().toISOString(), ...l })).join('\n')}\n`);
  const o = loadOracle().createOracle({
    dir: () => dir,
    tools: () => [],
    bridge: { start: async () => { throw new Error('not needed'); } },
    mcpCommand: () => { throw new Error('not needed'); },
    skillsDirs: () => [],
    resolveCommand: () => { throw new Error('not needed'); },
    refuseReal: () => { throw new Error('Simulation only: no real model in tests.'); },
    agent: () => ({ model: 'claude-opus-5-5', effort: 'high' }),
    settings: () => settings,
  });
  t.after(() => o.release());
  return o;
}

test('#143 Oracle: a daily budget in tokens refuses a question once today\'s turns used it', async (t) => {
  // 900k + 200k = 1.1M tokens today, US$ 0.50 (far under the default US$ 20 budget)
  const o = oracleIn(t, { oracle: { dailyBudgetTokens: 1000000 } }, [{ sessionId: 's-a', costUsd: 0.5, tokens: tok(900000, 200000, 5000000, 0) }]);
  const out = await o.ask({ question: 'Refused by tokens 143', mock: true });
  assert.ok(out.refused, 'the question is refused');
  assert.equal(out.refused.reason, 'daily-budget');
  assert.match(String(out.refused.text || ''), /tokens/);
});

test('#143 Oracle: cache tokens do not count against its daily token budget', async (t) => {
  // 300k + 100k = 400k tokens under a 1M budget; the 5M of cache would pass it if counted
  const o = oracleIn(t, { oracle: { dailyBudgetTokens: 1000000 } }, [{ sessionId: 's-a', costUsd: 0.5, tokens: tok(300000, 100000, 5000000, 0) }]);
  const out = await o.ask({ question: 'Answered 143', mock: true });
  assert.equal(out.refused, undefined);
  assert.equal(out.message?.role, 'oracle');
});
