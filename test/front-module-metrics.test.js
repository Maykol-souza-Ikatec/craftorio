// #248 (step 10 of phase 2 of #172): scripts/front-module-metrics.js on a fixture runs folder with two UI
// rounds (and one round that touched no UI), the repository's module graph, and the one map of a screen
// module and its E2E suites (scripts/e2e-screens.js checkScreenModules, moduleSuites).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const metrics = require('../scripts/front-module-metrics');
const { checkScreenModules, moduleSuites } = require('../scripts/e2e-screens');

const ROOT = path.join(__dirname, '..');
const tmp = (t, prefix = 'front-module-metrics-248-') => {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
};
const put = (root, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), text);
};
const events = (rounds) => rounds.flatMap((r, i) => [
  { type: 'step.started', ts: r.ts, step_id: 'suite', visit: i + 1, step_type: 'suite' },
  { type: 'step.finished', ts: r.ts, step_id: 'suite', visit: i + 1, duration_ms: r.ms, output: { selection: r.selection } },
]).map((e) => JSON.stringify(e)).join('\n');

test('#248 medians of the UI rounds of a fixture runs folder', (t) => {
  const dir = tmp(t);
  put(dir, 'runs/a/events.jsonl', events([
    { ts: '2026-11-26T10:00:00Z', ms: 400000, selection: { mode: 'affected', changed: ['fronts/build/views/run/x.js'], files: ['t1', 't2', 't3', 't4'], reasons: { t1: 'imports fronts/build/views/run/x.js', t2: 'imports packages/engine/a.js', t3: 'imports packages/engine/a.js', t4: 'imports packages/shared/i18n/en.json' } } },
    { ts: '2026-11-26T11:00:00Z', ms: 90000, selection: { mode: 'affected', changed: ['packages/engine/a.js'], files: ['t1'], reasons: {} } },
  ]));
  put(dir, 'runs/b/events.jsonl', events([
    { ts: '2026-11-27T10:00:00Z', ms: 600000, selection: { mode: 'affected', changed: ['packages/shared/x.js'], files: ['t1', 't2'], reasons: { t1: 'imports packages/shared/x.js', t2: 'imports packages/shared/x.js' } } },
    { ts: '2026-12-20T10:00:00Z', ms: 1000, selection: { mode: 'affected', changed: ['packages/ui-kit/k.js'], files: ['t9'], reasons: {} } },
  ]));
  const r = metrics.roundMetrics(dir, { since: '2026-11-25', until: '2026-12-02' });
  assert.equal(r.runs, 2);
  assert.deepEqual(r.rounds.map((x) => [x.run, x.files, x.ms]), [['a', 4, 400000], ['b', 2, 600000]]);
  assert.equal(r.medians.files, 3);
  assert.equal(r.medians.suiteS, 500);
  assert.deepEqual(r.byArea, { engine: 33.3, shared: 33.3, screens: 16.7, catalogs: 16.7 });
  // without a date range the round of December counts too
  assert.equal(metrics.roundMetrics(path.join(dir, 'runs')).rounds.length, 3);
});

test('#248 a whole-suite round counts apart and a missing folder gives nothing', (t) => {
  const dir = tmp(t);
  put(dir, 'runs/a/events.jsonl', events([{ ts: '2026-11-26T10:00:00Z', ms: 1000, selection: { mode: 'all', changed: ['fronts/x.js'], files: [] } }]));
  const r = metrics.roundMetrics(dir);
  assert.equal(r.wholeSuite, 1);
  assert.equal(r.medians.files, null);
  assert.equal(metrics.roundMetrics(path.join(dir, 'none')).rounds.length, 0);
});

test('#248 the areas of the changed files and the UI rounds', () => {
  assert.equal(metrics.areaOf('packages/engine/engine/x.js'), 'engine');
  assert.equal(metrics.areaOf('packages/shared/i18n/en.json'), 'catalogs');
  assert.equal(metrics.areaOf('packages/shared/globs.js'), 'shared');
  assert.equal(metrics.areaOf('packages/ui-kit/k.js'), 'kit');
  assert.equal(metrics.areaOf('fronts/ai/views/a.js'), 'screens');
  assert.equal(metrics.areaOf('apps/desktop/renderer/index.html'), 'page');
  assert.equal(metrics.uiRound(['packages/engine/a.js', 'docs/x.md']), false);
  assert.equal(metrics.uiRound(['packages/engine/a.js', 'fronts/ai/views/a.js']), true);
});

test('#248 the repository graph: modules, uses, uses against the layers, cycles', () => {
  const g = metrics.graphMetrics(ROOT);
  assert.ok(g.modules >= g.screens && g.screens > 0);
  assert.ok(g.uses >= g.pairs && g.against <= g.uses);
  assert.ok(Array.isArray(g.cycles));
});

test('#248 the repository: a screen module and its E2E suites agree on files', () => {
  assert.deepEqual(checkScreenModules(ROOT), []);
  // a changed file selects the suites of the module that holds it
  assert.deepEqual(moduleSuites(ROOT, ['fronts/ai/views/oracle/oracle.js']).includes('agents-and-oracle-oracle'), true);
});

test('#248 a module file no suite names, a suite no module names and a suite with no file of the module', (t) => {
  const root = tmp(t, 'screen-modules-248-');
  put(root, 'package.json', JSON.stringify({ name: 'fixture', private: true, workspaces: ['fronts/*'] }));
  put(root, 'fronts/a/package.json', JSON.stringify({ name: '@f/a', version: '1.0.0' }));
  put(root, 'fronts/a/views/one/one.js', 'function one() {}\n');
  put(root, 'fronts/a/views/one/extra.js', 'function extra() {}\n');
  put(root, 'fronts/modules.json', JSON.stringify({ screen_layer: 4, modules: { 'a/one': { layer: 4, suites: ['a/one'], files: ['fronts/a/views/one/**'] } } }));
  const suites = (list) => put(root, 'e2e-suites.json', JSON.stringify({ suites: list }));
  suites([{ front: 'a', suite: 'one', folder: 'fronts/a/features/one', sources: ['fronts/a/views/one/one.js'] }]);
  const text = (r) => r.map((p) => p.message).join('\n');
  assert.match(text(checkScreenModules(root)), /fronts\/a\/views\/one\/extra\.js: is a file of the module a\/one but in no `sources`/);
  suites([{ front: 'a', suite: 'one', folder: 'fronts/a/features/one', sources: ['fronts/a/views/one/**'] }, { front: 'a', suite: 'two', folder: 'fronts/a/features/two', sources: ['fronts/a/views/two/**'] }]);
  assert.match(text(checkScreenModules(root)), /the suite a\/two is in the `suites` of no module/);
  suites([{ front: 'a', suite: 'one', folder: 'fronts/a/features/one', sources: ['fronts/a/views/elsewhere/**'] }]);
  assert.match(text(checkScreenModules(root)), /the suite a\/one of the module a\/one has no file of the module in its sources/);
  suites([{ front: 'a', suite: 'one', folder: 'fronts/a/features/one', sources: ['fronts/a/views/one/**'] }]);
  assert.deepEqual(checkScreenModules(root), []);
});
