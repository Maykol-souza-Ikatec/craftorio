// #520: the suite's module map (packages/engine/modules.json, read by packages/engine/engine/affected-tests.js)
// is generated from the layer rule (scripts/layers.js moduleMap) and `npm run check` (scripts/generated-files.js)
// reports it when it is missing or out of sync.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkModuleMap, MODULE_MAP_FILE, moduleMap, renderModuleMap } = require('../scripts/layers');
const { checkGenerated } = require('../scripts/generated-files');

const ROOT = path.join(__dirname, '..');

function scratch(t, folders) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'module-map-520-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  for (const f of folders) fs.mkdirSync(path.join(dir, f), { recursive: true });
  return dir;
}

test('#520 the committed module map is the layer rule\'s', () => {
  assert.equal(checkModuleMap(ROOT), null);
  const { modules } = JSON.parse(fs.readFileSync(path.join(ROOT, MODULE_MAP_FILE), 'utf8'));
  assert.deepEqual(modules.backlog?.paths, ['domains/backlog/']);
  assert.deepEqual(modules.shared?.paths, ['../shared/']);
  assert.equal('engine' in modules, false, 'the engine area has no test folder of its own: out of the map');
});

test('#520 #528 the map holds every domain folder and the engine\'s other folders, test folder or not', (t) => {
  const dir = scratch(t, [
    'packages/engine/domains/backlog', 'packages/engine/domains/usage', 'packages/engine/domains/fresh', 'packages/engine/service',
    'packages/engine/engine', 'packages/engine/test/backlog', 'packages/engine/test/service', 'packages/engine/test/checks',
  ]);
  assert.deepEqual(moduleMap(dir), { modules: {
    backlog: { layer: 3, paths: ['domains/backlog/'] },
    fresh: { layer: 3, paths: ['domains/fresh/'] },
    insights: { layer: 3, paths: ['domains/usage/'] },
    'run-base': { layer: 2, paths: ['engine/'] },
    service: { layer: 4, paths: ['service/'] },
  } });
});

test('#520 a missing or stale map is a finding of npm run check, naming the command', (t) => {
  const dir = scratch(t, ['packages/engine/domains/backlog', 'packages/engine/test/backlog']);
  const file = path.join(dir, MODULE_MAP_FILE);
  assert.match(String(checkModuleMap(dir)), /missing.*node scripts\/layers\.js --write-map/);
  assert.equal(checkGenerated(dir).some((p) => /modules\.json/.test(p)), true);
  fs.writeFileSync(file, renderModuleMap({ modules: {} }));
  assert.match(String(checkModuleMap(dir)), /is not the module map of scripts\/layers\.js.*--write-map/);
  fs.writeFileSync(file, renderModuleMap(moduleMap(dir)).replace(/\n/g, '\r\n'));
  assert.equal(checkModuleMap(dir), null, 'CRLF line endings are the same map');
  assert.deepEqual(checkGenerated(dir).filter((p) => /modules\.json/.test(p)), []);
});

test('#520 a root without the engine\'s domains has no map to check', (t) => {
  assert.equal(checkModuleMap(scratch(t, ['src'])), null);
});
