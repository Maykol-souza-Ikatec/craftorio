// #182 the Product Owner reads a spec's mockups (packages/engine/domains/po/po-mockups.js, #670) from a
// dated work item: docs/work/YYYY-MM-DD-<name>/ (the folder name is the item id). Acceptance tests
// written before the code; the module is required inside each test.
// The contract assumed here:
// - itemOf(question) gives the dated id a question names (`docs/work/2026-11-29-modular-monolith`);
// - findMockups(projectDir, '<dated id>') finds the item's mockups (paths under the dated folder);
// - findMockups(projectDir, '<old undated name>') accepts the old id and finds the dated item's
//   mockups, their paths under the dated folder (the pointer to the new id).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const load = () => require('../../domains/po/po-mockups');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function project(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'po-dated-182-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const files = {
    'docs/work/2026-11-29-modular-monolith/spec.md': '---\nitem: 2026-11-29-modular-monolith\n---\n# Spec: Modular monolith\n',
    'docs/work/2026-11-29-modular-monolith/images/layers.png': PNG,
  };
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.join(dir, path.dirname(rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }
  return dir;
}

test('#182 itemOf gives the dated id a question names', () => {
  assert.equal(load().itemOf('Propose the issues of docs/work/2026-11-29-modular-monolith/spec.md'), '2026-11-29-modular-monolith');
});

test('#182 findMockups finds a dated item\'s mockups by its dated id', (t) => {
  const dir = project(t);
  assert.deepEqual(load().findMockups(dir, '2026-11-29-modular-monolith').map((m) => m.path), ['docs/work/2026-11-29-modular-monolith/images/layers.png']);
});

test('#182 findMockups accepts the old undated id and finds the dated item\'s mockups', (t) => {
  const dir = project(t);
  assert.deepEqual(load().findMockups(dir, 'modular-monolith').map((m) => m.path), ['docs/work/2026-11-29-modular-monolith/images/layers.png']);
});
