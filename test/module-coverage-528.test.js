// #528: every engine source file belongs to a module of the suite's map (scripts/layers.js moduleMap,
// packages/engine/modules.json): `npm run check` (scripts/check.js, rule `module-map`) names a file in no
// module and the module to pick, so a change there selects by module instead of the import-graph fallback.
// Seam: checkModuleCoverage(root, map) on a scratch tree (the map given, or the generated one) and on this
// repository; check.js's RULES carry it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkModuleCoverage, moduleMap } = require('../scripts/layers');
const { RULES } = require('../scripts/check');

const ROOT = path.join(__dirname, '..');

function scratch(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'module-coverage-528-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  for (const f of files) {
    fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), 'module.exports = 1;\n');
  }
  return dir;
}

test('#528 every engine source file of this repository is in a module of the map', () => {
  assert.deepEqual(checkModuleCoverage(ROOT).map((p) => p.file), []);
});

test('#528 a mapped file passes; tests, fixtures and features are no sources', (t) => {
  const dir = scratch(t, [
    'packages/engine/domains/seed/seeds.js',
    'packages/engine/engine/run/gates.js',
    'packages/engine/test/seed/seeds.test.js',
    'packages/engine/domains/seed/fixtures/sample.js',
    'packages/engine/features/steps.js',
  ]);
  assert.deepEqual(checkModuleCoverage(dir), []);
  assert.deepEqual(moduleMap(dir).modules.project?.paths, ['domains/seed/']);
});

test('#528 a file in no module fails, naming it and a new module when no parent folder is mapped', (t) => {
  const dir = scratch(t, ['packages/engine/domains/backlog/backlog.js', 'packages/engine/tools/probe.js']);
  const found = checkModuleCoverage(dir);
  assert.deepEqual(found.map((p) => p.file), ['packages/engine/tools/probe.js']);
  assert.match(found[0].message, /packages\/engine\/tools\/probe\.js is in no module of packages\/engine\/modules\.json/);
  assert.match(found[0].message, /a new module named after its folder tools\/ in scripts\/layers\.js MODULE_PATHS.*--write-map/);
});

test('#528 an unmapped file names the module of its closest mapped parent folder', (t) => {
  const dir = scratch(t, ['packages/engine/domains/backlog/backlog.js', 'packages/engine/engine/run/gates.js', 'packages/engine/engine/new-step.js']);
  const map = { modules: { backlog: { layer: 3, paths: ['domains/backlog/'] }, run: { layer: 2, paths: ['engine/run/'] } } };
  const found = checkModuleCoverage(dir, map);
  assert.deepEqual(found.map((p) => p.file), ['packages/engine/engine/new-step.js']);
  assert.match(found[0].message, /add its folder to "run", the module of its closest mapped parent folder engine\//);
});

test('#528 npm run check runs the guard as its own rule', async (t) => {
  const dir = scratch(t, ['packages/engine/domains/backlog/backlog.js', 'packages/engine/tools/probe.js']);
  const [, rule] = RULES.find(([name]) => name === 'module-map');
  assert.deepEqual((await rule(dir)).length, 1);
});
