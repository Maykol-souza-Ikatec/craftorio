// #41 (review, iteration 3): a manifest entry's optional `description_key`, the catalog key of its
// `description` (the Workflows screen and the assign dialog show it in the interface language).
// #306: this repository's own manifest names no workflow with a description_key any more (bundled only).
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseManifest } = require('../../domains/project/project-manifest');

test('#41 a manifest entry keeps its description_key', () => {
  const m = parseManifest('workflows:\n  - name: hero\n    file: workflows/hero.yaml\n    description: Mine\n    description_key: workflow_texts.hero_manifest_description\n');
  assert.deepEqual(m.errors, []);
  assert.equal(m.workflows[0].description_key, 'workflow_texts.hero_manifest_description');
});

test('#41 an entry without description_key has none', () => {
  const m = parseManifest('workflows:\n  - name: fix\n    description: Mine\n');
  assert.equal('description_key' in m.workflows[0], false);
});
