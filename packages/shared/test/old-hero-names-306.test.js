// #306 (review): both retired heroes of this repository stay aliases of the bundled feature.yaml, so a
// saved setting or roadmap item naming either still runs (ai-development-local-hero → Local,
// ai-development-remote-hero → Remote).
const test = require('node:test');
const assert = require('node:assert/strict');
const { aliasOf, installedFile } = require('../default-workflow');

test('#306 ai-development-remote-hero resolves to feature.yaml in Remote mode', () => {
  assert.deepEqual(aliasOf('ai-development-remote-hero'), { file: 'feature.yaml', inputs: { mode: 'remote' } });
  assert.deepEqual(aliasOf('ai-development-remote-hero.yaml'), { file: 'feature.yaml', inputs: { mode: 'remote' } });
});

test('#306 ai-development-local-hero still resolves to feature.yaml in Local mode', () => {
  assert.deepEqual(aliasOf('ai-development-local-hero'), { file: 'feature.yaml', inputs: { mode: 'local' } });
});

test('#306 a repository that still has its own ai-development-remote-hero.yaml runs that file', () => {
  assert.equal(installedFile('ai-development-remote-hero', ['ai-development-remote-hero.yaml', 'feature.yaml']), 'ai-development-remote-hero.yaml');
  assert.equal(installedFile('ai-development-remote-hero', ['feature.yaml']), 'feature.yaml');
});
