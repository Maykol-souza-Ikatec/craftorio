// Characterization of the layers check before it reads page globals (#240): what the `layers` rule of
// scripts/check.js (the rule `npm run check` runs) reports today for the fronts on a fixture
// repository, through check.js's rule list and the scripts' command lines, never through the exports
// #240 changes. Pins what the code does now: a require from one front into another is forbidden, a
// front may require the kit and shared, the EXCEPTIONS ratchet still names its stale entries, and a
// front page reaching a name through a property, an object key, a parameter or a local declaration
// is no finding. The new global rule (upward uses, the frozen list) is #240's own tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const layersRule = () => require('../scripts/check.js').RULES.find(([name]) => name === 'layers')[1];

// A fixture repository with the engine, shared and UI kit packages and the ai and build fronts
// (real front ids: the fronts' areas come from this checkout), then `files` on top.
function tree(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'layers-globals-pin-240-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const all = {
    'package.json': JSON.stringify({ name: 'fixture', workspaces: ['packages/*', 'fronts/*'] }),
    'packages/engine/package.json': JSON.stringify({ name: '@craftorio/engine' }),
    'packages/shared/package.json': JSON.stringify({ name: '@craftorio/shared' }),
    'packages/ui-kit/package.json': JSON.stringify({ name: '@craftorio/ui-kit' }),
    'fronts/ai/package.json': JSON.stringify({ name: '@craftorio/front-ai', craftorio: { front: 'ai' } }),
    'fronts/build/package.json': JSON.stringify({ name: '@craftorio/front-build', craftorio: { front: 'build' } }),
    ...files,
  };
  for (const [file, text] of Object.entries(all)) {
    const abs = path.join(dir, ...file.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
  return dir;
}

// the rule's messages that name a fixture file (zz-*), so entries the real lists name stay out
const aboutFixture = (messages) => messages.filter((m) => m.includes('zz-'));

test('#240 pin: a require from one front into another is a layers finding naming both areas', async (t) => {
  const dir = tree(t, {
    'fronts/ai/zz-reader.js': "const b = require('../build/zz-other');\nmodule.exports = b;\n",
    'fronts/build/zz-other.js': 'module.exports = {};\n',
  });
  const messages = aboutFixture(await layersRule()(dir));
  assert.equal(messages.includes('fronts/ai/zz-reader.js:1 requires fronts/build/zz-other.js: the front:ai area may require only front:ai, kit, shared, not the front:build area (scripts/layers.js; move the shared code down, or list the exception with its reason)'), true, messages.join('\n'));
});

test('#240 pin: a front may require the UI kit and shared, and a kit file may not require a front', async (t) => {
  const dir = tree(t, {
    'fronts/ai/zz-page.js': "const k = require('../../packages/ui-kit/zz-kit');\nconst s = require('../../packages/shared/zz-model');\nmodule.exports = { k, s };\n",
    'packages/ui-kit/zz-kit.js': "const s = require('../shared/zz-model');\nmodule.exports = s;\n",
    'packages/ui-kit/zz-up.js': "module.exports = require('../../fronts/build/zz-screen');\n",
    'packages/shared/zz-model.js': 'module.exports = {};\n',
    'fronts/build/zz-screen.js': 'module.exports = {};\n',
  });
  const messages = aboutFixture(await layersRule()(dir));
  assert.equal(messages.includes('packages/ui-kit/zz-up.js:1 requires fronts/build/zz-screen.js: the kit area may require only kit, shared, not the front:build area (scripts/layers.js; move the shared code down, or list the exception with its reason)'), true, messages.join('\n'));
  // the downward requires (front -> kit, front -> shared, kit -> shared) are no finding
  assert.deepEqual(messages.filter((m) => m.startsWith('fronts/ai/zz-page.js') || m.startsWith('packages/ui-kit/zz-kit.js')), []);
});

test('#240 pin: a require cycle between two front files is a layers finding', async (t) => {
  const dir = tree(t, {
    'fronts/ai/zz-a.js': "module.exports = () => require('./zz-b');\n",
    'fronts/ai/zz-b.js': "module.exports = require('./zz-a');\n",
  });
  const messages = aboutFixture(await layersRule()(dir));
  assert.equal(messages.includes('require cycle between fronts/ai/zz-a.js, fronts/ai/zz-b.js (lazy requires included): move what both use into a lower module'), true, messages.join('\n'));
});

test('#240 pin: the EXCEPTIONS ratchet still names an engine exception no file needs any more', async (t) => {
  const dir = tree(t, { 'packages/shared/zz-s.js': 'module.exports = {};\n' });
  const messages = await layersRule()(dir);
  assert.equal(messages.includes('packages/engine/engine/run/costs.js -> packages/engine/domains/usage/usage.js is listed in EXCEPTIONS of scripts/layers.js but no such require is left: remove it from the list'), true);
  assert.equal(messages.includes('packages/engine/engine/workflow.js -> packages/engine/domains/agents/skills.js is listed in EXCEPTIONS of scripts/layers.js but no such require is left: remove it from the list'), true);
});

test('#240 pin: a front page reaching another front\'s name through a property, a key, a parameter or a local is no finding', async (t) => {
  const dir = tree(t, {
    'fronts/build/zz-defs.js': 'function zzEsc(s) { return String(s); }\nwindow.zzErr = (e) => String(e);\n',
    'fronts/ai/zz-page.js': [
      'const ui = window.ui || {};',
      'const a = ui.zzEsc(1);',
      'const b = ui?.zzErr?.(2);',
      'const opts = { zzEsc: 3, zzErr: 4 };',
      'function show(zzEsc) { return zzEsc(5); }',
      'function draw() { const zzErr = (x) => x; return zzErr(6); }',
      'const { zzEsc: renamed } = opts;',
      'module.exports = { a, b, opts, show, draw, renamed };',
      '',
    ].join('\n'),
  });
  assert.deepEqual(aboutFixture(await layersRule()(dir)), []);
});

test('#240 pin: node scripts/layers.js prints `layers: ok` and exits 0 on this checkout, the front uses included', { timeout: 120000 }, () => {
  const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'layers.js')], { cwd: ROOT, encoding: 'utf8', timeout: 110000 });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.equal(res.stdout.trim(), 'layers: ok');
});

test('#240 pin: node scripts/dep-map.js still lists the page globals a front defines and another layer uses', { timeout: 120000 }, () => {
  const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'dep-map.js')], { cwd: ROOT, encoding: 'utf8', timeout: 110000 });
  assert.equal(res.status, 0, res.stderr);
  const header = res.stdout.split('\n').find((l) => l.startsWith('## script globals a front defines that another layer uses'));
  assert.equal(typeof header, 'string', 'the globals section is in the report');
  assert.match(header, /^## script globals a front defines that another layer uses \(the fronts' couplings through the page\): \d+$/);
  assert.equal(Number(header.split(': ').pop()) > 0, true);
});
