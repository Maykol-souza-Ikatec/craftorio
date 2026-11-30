// #194 internals: the designer CLI's default model (shared by the Mockups channel and the New mockup
// dialog) and the other CLIs priced by their adapter id.
const test = require('node:test');
const assert = require('node:assert/strict');
const MockupModel = require('../mockup-model');

test('Claude (or no CLI) defaults to Fable 5.2, never its first listed model', () => {
  assert.equal(MockupModel.defaultDesignerModel('claude', ['claude-opus-5-5', 'claude-fable-5-2']), 'claude-fable-5-2');
  assert.equal(MockupModel.defaultDesignerModel(null), 'claude-fable-5-2');
});

test('another CLI defaults to its first model, Fable when it lists none', () => {
  assert.equal(MockupModel.defaultDesignerModel('codex', ['gpt-5.5', 'gpt-5.4']), 'gpt-5.5');
  assert.equal(MockupModel.defaultDesignerModel('grok', []), 'claude-fable-5-2');
});

test('a Codex model is priced by the CLI, whatever its name', () => {
  const a = MockupModel.estimateCost('generate-screen', { provider: 'codex', model: 'o9-mini' });
  const b = MockupModel.estimateCost('generate-screen', { provider: 'codex', model: 'gpt-5.5' });
  assert.deepEqual([a.min, a.max], [b.min, b.max]);
});
