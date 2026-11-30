// #194 the mockup designer's model (acceptance tests, written before the code): a new mockup defaults to Fable 5.2
// (claude-fable-5-2) and the estimate follows the model the run will use (packages/shared/mockup-model.js).
// The contract assumed (the most natural extension of today's estimateCost(action)):
// - estimateCost(action, { provider, model }) → { model, min, max } (USD): `model` is the model given (the one the
//   run uses), with that model's price range; without a model, generate-screen and recreate-screen use
//   claude-fable-5-2 (COSTS['generate-screen'].model);
// - a model's range never comes from another model's: Fable, Opus and a Codex model differ;
// - an unknown action still throws.
// Required inside each test: a missing behaviour fails its own test only.
const { test } = require('node:test');
const assert = require('node:assert/strict');

const load = () => require('../mockup-model');
const FABLE = 'claude-fable-5-2';
const OPUS = 'claude-opus-5-5';
const CODEX = 'gpt-6-luna'; // the Codex CLI's model in the provider registry (packages/shared/providers/codex.js)
const range = (e) => [e?.min, e?.max];
const priced = (e) => Number.isFinite(e?.min) && Number.isFinite(e?.max) && e.min > 0 && e.max >= e.min;

test('#194 a new screen\'s estimate (generate-screen, no model chosen) names claude-fable-5-2', () => {
  const { estimateCost } = load();
  assert.equal(estimateCost('generate-screen').model, FABLE);
});

test('#194 the generate-screen default model in COSTS is claude-fable-5-2, not opus', () => {
  const { COSTS, estimateCost } = load();
  const model = COSTS ? COSTS['generate-screen']?.model : estimateCost('generate-screen').model;
  assert.deepEqual([model, /opus/i.test(String(model))], [FABLE, false]);
});

test('#194 a recreated screen\'s estimate (recreate-screen, no model chosen) names claude-fable-5-2', () => {
  const { estimateCost } = load();
  assert.equal(estimateCost('recreate-screen').model, FABLE);
});

test('#194 with Fable chosen, the estimate names Fable and never opus', () => {
  const { estimateCost } = load();
  const e = estimateCost('generate-screen', { provider: 'claude', model: FABLE });
  assert.deepEqual([e.model, /opus/i.test(JSON.stringify(e)), priced(e)], [FABLE, false, true]);
});

test('#194 with Opus chosen, the estimate names claude-opus-5-5 with a price range other than Fable\'s', () => {
  const { estimateCost } = load();
  const opus = estimateCost('generate-screen', { provider: 'claude', model: OPUS });
  const fable = estimateCost('generate-screen', { provider: 'claude', model: FABLE });
  assert.deepEqual([opus.model, priced(opus), JSON.stringify(range(opus)) === JSON.stringify(range(fable))], [OPUS, true, false]);
});

test('#194 with a Codex model chosen, the estimate names that model with its own price range', () => {
  const { estimateCost } = load();
  const codex = estimateCost('generate-screen', { provider: 'codex', model: CODEX });
  const fable = estimateCost('generate-screen', { provider: 'claude', model: FABLE });
  const opus = estimateCost('generate-screen', { provider: 'claude', model: OPUS });
  const same = (a, b) => JSON.stringify(range(a)) === JSON.stringify(range(b));
  assert.deepEqual([codex.model, priced(codex), same(codex, fable) && same(codex, opus)], [CODEX, true, false]);
});

test('#194 a recreate with a chosen model names that model', () => {
  const { estimateCost } = load();
  assert.deepEqual([OPUS, CODEX].map((model) => estimateCost('recreate-screen', { model }).model), [OPUS, CODEX]);
});

test('#194 a chat edit with the screen\'s model names that model (the chat follows the screen\'s model)', () => {
  const { estimateCost } = load();
  assert.deepEqual([FABLE, CODEX].map((model) => estimateCost('chat-edit', { model }).model), [FABLE, CODEX]);
});

test('#194 a model the table does not price (Grok) is still the model named, with a usable range', () => {
  const { estimateCost } = load();
  const e = estimateCost('generate-screen', { provider: 'grok', model: 'grok-4.7' });
  assert.deepEqual([e.model, priced(e)], ['grok-4.7', true]);
});

test('#194 unchanged: an unknown action still throws, with or without a model', () => {
  const { estimateCost } = load();
  assert.throws(() => estimateCost('paint-the-moon', { model: FABLE }));
  assert.throws(() => estimateCost('paint-the-moon'));
});
