// #528: every engine source file must belong to a module of the map (packages/engine/modules.json, generated
// by scripts/layers.js moduleMap, #520). The map left out the domain modules without a test folder of their
// own and the engine areas (domains/seed among them), so the probe #523 changed domains/seed/seeds.js and the
// suite step logged "by import graph: packages/engine/domains/seed/seeds.js is in no module" instead of
// selecting by module (#175, #178).
// Seam: affectedTests({ root, changed, scope: 'module' }) on this repository (`changed` is given: no git diff
// needed), and the committed map read the way affected-tests.js reads it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { affectedTests } = require('../../engine/affected-tests');

const REPO_ROOT = path.join(__dirname, '..', '..', '..', '..');
const ENGINE_ROOT = path.join(__dirname, '..', '..');
const E = 'packages/engine';
const shown = (sel) => JSON.stringify({ mode: sel.mode, why: sel.why, reasons: sel.reasons }).slice(0, 4000);

test('#528 a change in domains/seed of this repository selects by module, not by the import-graph fallback', () => {
  const sel = affectedTests({ root: REPO_ROOT, changed: [`${E}/domains/seed/seeds.js`], scope: 'module' });
  assert.doesNotMatch(sel.why, /is in no module/, shown(sel));
  assert.equal(sel.mode, 'module', shown(sel));
});

// The engine's source files: code outside tests, fixtures and node_modules (paths relative to packages/engine)
function engineSources(dir = ENGINE_ROOT, rel = '') {
  const out = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) {
      if (['node_modules', 'test', 'tests', '__tests__', 'fixtures'].includes(d.name)) continue;
      out.push(...engineSources(path.join(dir, d.name), r));
    } else if (/\.(c|m)?[jt]sx?$/.test(d.name) && !/\.(test|spec)\./.test(d.name)) out.push(r);
  }
  return out;
}

test('#528 every engine source file belongs to a module of the committed map', () => {
  const { modules } = JSON.parse(fs.readFileSync(path.join(ENGINE_ROOT, 'modules.json'), 'utf8'));
  const paths = Object.values(modules).flatMap((m) => m.paths);
  const unmapped = engineSources().filter((f) => !paths.some((p) => f.startsWith(p)));
  const folders = [...new Set(unmapped.map((f) => path.posix.dirname(f)))].sort();
  assert.deepEqual(folders, [], `${unmapped.length} engine source files in no module, in: ${folders.join(', ')}`);
});
