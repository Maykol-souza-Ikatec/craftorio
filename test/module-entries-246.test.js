// #246 acceptance: each front module offers typed public globals from one entry.
// Seams: fronts/modules.json (`entry`, `globals`, `entry_hash`) and scripts/front-modules.js (moduleEntries,
// checkFrontModules); the `layers` rule of npm run check (scripts/check.js runChecks) and scripts/layers.js
// checkLayers with its `unoffered` ratchet, on a fixture repository; the page typecheck (tsc with
// jsconfig.pages.json) on a fixture file; the whole page run in a vm (renderer-app-harness loadApp).
// The modules scripts load inside each test: the red check must see each test fail on its own.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const frontModules = () => require('../scripts/front-modules.js');
const layers = () => require('../scripts/layers.js');
const check = () => require('../scripts/check.js');

// The modules the issue names, and where their entry is.
const ENTRIES = {
  'base/design-kit': 'packages/ui-kit/entries/design-kit.js',
  'shell/frame': 'packages/ui-kit/entries/frame.js',
  'base/run-kit': 'packages/ui-kit/entries/run-kit.js',
  'base/page-api': 'packages/ui-kit/entries/page-api.js',
  'build/backlog': 'fronts/build/entries/backlog.js',
  'build/run': 'fronts/build/entries/run.js',
  'build/roadmap': 'fronts/build/entries/roadmap.js',
  'plan/discovery': 'fronts/plan/entries/discovery.js',
  'analyser/city-and-quality': 'fronts/analyser/entries/city-and-quality.js',
};

const readMap = (root = ROOT) => JSON.parse(fs.readFileSync(path.join(root, 'fronts', 'modules.json'), 'utf8'));

// ---- one entry per module ------------------------------------------------------------------------------------

test('#246 each base module and the five first screens name their entry in fronts/modules.json', () => {
  const map = readMap();
  const got = Object.fromEntries(Object.keys(ENTRIES).map((m) => [m, map.modules[m] ? map.modules[m].entry : '(no module)']));
  assert.deepEqual(got, ENTRIES);
});

test('#246 each entry starts with // @ts-check and has JSDoc on every global it offers', () => {
  const entries = frontModules().moduleEntries(ROOT);
  const wrong = [];
  for (const [mod, file] of Object.entries(ENTRIES)) {
    const e = entries[mod];
    if (!e || e.missing) { wrong.push(`${mod}: no entry ${file}`); continue; }
    if (!e.checked) wrong.push(`${mod}: ${file} lacks // @ts-check`);
    if (!e.object) wrong.push(`${mod}: ${file} lists no offered globals`);
    for (const g of e.undocumented) wrong.push(`${mod}: ${g} has no JSDoc`);
  }
  assert.deepEqual(wrong, []);
});

test('#246 the globals fronts/modules.json records for a module with an entry are the ones its entry offers', () => {
  const map = readMap();
  const entries = frontModules().moduleEntries(ROOT);
  const wrong = Object.keys(ENTRIES).filter((m) => JSON.stringify(map.modules[m].globals) !== JSON.stringify([...entries[m].globals].sort()));
  assert.deepEqual(wrong, []);
});

test('#246 the base modules offer what the other modules read: the run kit offers runLabel, the frame showView, the design kit esc', () => {
  const entries = frontModules().moduleEntries(ROOT);
  const has = (mod, g) => `${mod}:${g}:${entries[mod].globals.includes(g)}`;
  assert.deepEqual(
    [has('base/run-kit', 'runLabel'), has('shell/frame', 'showView'), has('base/design-kit', 'esc')],
    ['base/run-kit:runLabel:true', 'shell/frame:showView:true', 'base/design-kit:esc:true'],
  );
});

test('#246 the front-modules rule of npm run check finds the entries, their globals and their hashes up to date', () => {
  assert.deepEqual(frontModules().checkFrontModules(ROOT).map((p) => p.message), []);
});

// ---- the public globals hash -----------------------------------------------------------------------------------

test('#246 fronts/modules.json records a 16-hex-digit entry_hash for each module with an entry, its entry\'s hash', () => {
  const map = readMap();
  const entries = frontModules().moduleEntries(ROOT);
  const wrong = [];
  for (const mod of Object.keys(ENTRIES)) {
    const h = map.modules[mod].entry_hash;
    if (!/^[0-9a-f]{16}$/.test(String(h))) wrong.push(`${mod}: entry_hash ${h}`);
    else if (h !== entries[mod].hash) wrong.push(`${mod}: entry_hash ${h} is not the entry's ${entries[mod].hash}`);
  }
  assert.deepEqual(wrong, []);
});

// a fixture root holding one entry file, read through moduleEntries
function entryHash(t, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'module-entry-246-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'entries'));
  fs.writeFileSync(path.join(dir, 'entries', 'zz.js'), text);
  const map = { modules: { 'zz/kit': { layer: 1, files: ['entries/**'], entry: 'entries/zz.js' } } };
  return frontModules().moduleEntries(dir, map)['zz/kit'];
}

const ENTRY = (doc, globals = ['zzEsc'], header = '// The zz kit.') => [
  '// @ts-check', header, '',
  '/** The globals zz/kit offers. */',
  'const ZzEntry = {',
  ...globals.flatMap((g) => [`  /** ${doc} */`, `  ${g},`]),
  '};', '',
].join('\n');

test('#246 an entry\'s hash changes when the JSDoc of an offered global changes', (t) => {
  const a = entryHash(t, ENTRY('A value escaped for HTML.'));
  const b = entryHash(t, ENTRY('A value escaped for HTML attributes.'));
  assert.deepEqual(a.globals, ['zzEsc']);
  assert.notEqual(a.hash, b.hash);
});

test('#246 an entry\'s hash changes when it offers one more global', (t) => {
  const a = entryHash(t, ENTRY('Doc.'));
  const b = entryHash(t, ENTRY('Doc.', ['zzEsc', 'zzPill']));
  assert.deepEqual(b.globals, ['zzEsc', 'zzPill']);
  assert.notEqual(a.hash, b.hash);
});

test('#246 an entry\'s hash stays the same when only a comment outside its offered globals changes', (t) => {
  const a = entryHash(t, ENTRY('Doc.', ['zzEsc'], '// The zz kit.'));
  const b = entryHash(t, ENTRY('Doc.', ['zzEsc'], '// The zz kit, reworded.'));
  assert.equal(a.hash, b.hash);
});

test('#246 an entry\'s hash does not depend on the line endings (CRLF on Windows)', (t) => {
  const a = entryHash(t, ENTRY('Doc.'));
  const b = entryHash(t, ENTRY('Doc.').replace(/\n/g, '\r\n'));
  assert.equal(a.hash, b.hash);
});

test('#246 an offered global without JSDoc above it is reported undocumented', (t) => {
  const e = entryHash(t, '// @ts-check\nconst ZzEntry = {\n  /** Doc. */\n  zzEsc,\n  zzPill,\n};\n');
  assert.deepEqual([e.globals, e.undocumented], [['zzEsc', 'zzPill'], ['zzPill']]);
});

// ---- an unoffered global fails npm run check -------------------------------------------------------------------

// A fixture repository: the frame (layer 2) defines zzEsc and zzInternal, its entry offers zzEsc only;
// the screen (layer 4) may read the frame by the layers.
const MODULES = {
  about: 'fixture',
  screen_layer: 4,
  modules: {
    'zz/models': { layer: 0, files: ['packages/shared/**'], globals: [], channels: [] },
    'zz/frame': { layer: 2, files: ['packages/ui-kit/zz-frame.js', 'packages/ui-kit/entries/zz-frame.js', 'packages/ui-kit/package.json'], entry: 'packages/ui-kit/entries/zz-frame.js', globals: ['zzEsc'], channels: [] },
    'zz/screen-ai': { layer: 4, files: ['fronts/ai/**'], globals: [], channels: [] },
    'zz/page': { layer: 5, files: ['apps/desktop/renderer/**', 'fronts/modules.json'], globals: [], channels: [] },
  },
};
const SCRIPTS = ['packages/shared/zz-model.js', 'packages/ui-kit/zz-frame.js', 'fronts/ai/zz-a.js'];
const DEFAULTS = {
  'packages/shared/zz-model.js': 'function zzModel(x) { return x; }\nif (typeof module !== \'undefined\') module.exports = { zzModel };\n',
  'packages/ui-kit/zz-frame.js': 'function zzEsc(s) { return String(s); }\nfunction zzInternal(s) { return s; }\n',
  'packages/ui-kit/entries/zz-frame.js': '// @ts-check\n/** The globals zz/frame offers. */\nconst ZzFrameEntry = {\n  /** A value escaped for HTML. */\n  zzEsc,\n};\n',
  'fronts/ai/zz-a.js': 'function zzOpenA() { return 1; }\n',
};

function tree(t, files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'module-entries-246-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const html = `<!doctype html>\n<html><body>\n${SCRIPTS.map((s) => `<script src="../../../${s}"></script>`).join('\n')}\n</body></html>\n`;
  const all = {
    'package.json': JSON.stringify({ name: 'fixture', workspaces: ['packages/*', 'fronts/*'] }),
    'packages/engine/package.json': JSON.stringify({ name: '@craftorio/engine' }),
    'packages/shared/package.json': JSON.stringify({ name: '@craftorio/shared' }),
    'packages/ui-kit/package.json': JSON.stringify({ name: '@craftorio/ui-kit' }),
    'fronts/ai/package.json': JSON.stringify({ name: '@craftorio/front-ai', craftorio: { front: 'ai' } }),
    'fronts/modules.json': JSON.stringify(MODULES, null, 2),
    'apps/desktop/renderer/index.html': html,
    ...DEFAULTS,
    ...files,
  };
  for (const [file, text] of Object.entries(all)) {
    const abs = path.join(dir, ...file.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
  return dir;
}

const layersLines = async (dir) => {
  const { RULES, runChecks } = check();
  return (await runChecks(dir, RULES.filter(([name]) => name === 'layers'))).filter((l) => l.includes('zz'));
};
const READS_INTERNAL = { 'fronts/ai/zz-a.js': 'function zzOpenA() {\n  return zzInternal(1);\n}\n' };

test('#246 a screen reading a global the frame\'s entry offers passes the layers rule', async (t) => {
  const dir = tree(t, { 'fronts/ai/zz-a.js': 'function zzOpenA() {\n  return zzEsc(1);\n}\n' });
  assert.deepEqual(await layersLines(dir), []);
});

test('#246 a screen reading a global the frame\'s entry does not offer fails npm run check, naming both modules', async (t) => {
  const lines = await layersLines(tree(t, READS_INTERNAL));
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.equal(lines[0].startsWith('layers: '), true, lines[0]);
  for (const part of ['fronts/ai/zz-a.js:2', 'packages/ui-kit/zz-frame.js', 'zzInternal', 'zz/screen-ai', 'zz/frame', 'packages/ui-kit/entries/zz-frame.js']) {
    assert.equal(lines[0].includes(part), true, `the line names ${part}: ${lines[0]}`);
  }
});

test('#246 the unoffered read is an `unoffered-global` problem of checkLayers', (t) => {
  const dir = tree(t, READS_INTERNAL);
  const found = layers().checkLayers({ root: dir, unoffered: [] }).filter((p) => p.kind === 'unoffered-global');
  assert.deepEqual(found.map((p) => `${p.file}:${p.line}`), ['fronts/ai/zz-a.js:2']);
});

test('#246 a frozen unoffered read is no problem', (t) => {
  const dir = tree(t, READS_INTERNAL);
  const frozen = [{ from: 'fronts/ai/zz-a.js', to: 'packages/ui-kit/zz-frame.js', globals: ['zzInternal'] }];
  const kinds = layers().checkLayers({ root: dir, unoffered: frozen }).filter((p) => p.file.includes('zz')).map((p) => p.kind);
  assert.deepEqual(kinds, []);
});

test('#246 the frozen list only shrinks: a frozen read no file has any more is a leave-list problem', (t) => {
  const dir = tree(t);
  const frozen = [{ from: 'fronts/ai/zz-a.js', to: 'packages/ui-kit/zz-frame.js', globals: ['zzInternal'] }];
  const found = layers().checkLayers({ root: dir, unoffered: frozen }).filter((p) => p.file.includes('zz'));
  assert.deepEqual(found.map((p) => p.kind), ['leave-list']);
  assert.equal(found[0].message.includes('zzInternal'), true, found[0].message);
});

test('#246 the frozen list only shrinks: a frozen read the entry offers now is a leave-list problem', (t) => {
  const dir = tree(t, { 'fronts/ai/zz-a.js': 'function zzOpenA() {\n  return zzEsc(1);\n}\n' });
  const frozen = [{ from: 'fronts/ai/zz-a.js', to: 'packages/ui-kit/zz-frame.js', globals: ['zzEsc'] }];
  const kinds = layers().checkLayers({ root: dir, unoffered: frozen }).filter((p) => p.file.includes('zz')).map((p) => p.kind);
  assert.deepEqual(kinds, ['leave-list']);
});

test('#246 the repository\'s frozen unoffered reads are a list, and the repository has no unfrozen one', () => {
  const l = layers();
  assert.equal(Array.isArray(l.UNOFFERED_FROZEN), true);
  const found = l.checkLayers({ root: ROOT }).filter((p) => p.kind === 'unoffered-global' || (p.kind === 'leave-list' && p.message.includes('UNOFFERED_FROZEN')));
  assert.deepEqual(found.map((p) => p.message), []);
});

// ---- what the front-modules rule says about a broken entry (fixture) ------------------------------------------

// The fixture with its map rewritten from the code (node scripts/front-modules.js --write), then `files`
// written over it: the front-modules messages about zz/frame or its entry.
function entryRule(t, files = {}) {
  const dir = tree(t);
  frontModules().writeFrontModules(dir);
  for (const [file, text] of Object.entries(files)) {
    const abs = path.join(dir, ...file.split('/'));
    if (text === null) fs.rmSync(abs);
    else fs.writeFileSync(abs, text);
  }
  return frontModules().checkFrontModules(dir).map((p) => p.message).filter((m) => m.includes('zz/frame') || m.includes('entries/zz-frame.js'));
}
const FRAME_ENTRY = 'packages/ui-kit/entries/zz-frame.js';
const ENTRY_OF = (body, first = '// @ts-check') => `${first}\n/** The globals zz/frame offers. */\nconst ZzFrameEntry = {\n${body}};\n`;
const oneMessage = (messages, parts) => {
  assert.equal(messages.length, 1, messages.join('\n'));
  for (const part of parts) assert.equal(messages[0].includes(part), true, `the message names ${part}: ${messages[0]}`);
};

test('#246 --write records the entry\'s globals (not the module\'s internals) and its entry_hash', (t) => {
  const dir = tree(t);
  frontModules().writeFrontModules(dir);
  const m = readMap(dir).modules['zz/frame'];
  const e = frontModules().moduleEntries(dir)['zz/frame'];
  assert.deepEqual([m.globals, m.entry_hash, /^[0-9a-f]{16}$/.test(m.entry_hash)], [['zzEsc'], e.hash, true]);
});

test('#246 a fixture whose entry is complete and whose map is up to date has no front-modules problem', (t) => {
  assert.deepEqual(entryRule(t), []);
});

test('#246 the front-modules rule reports a module whose entry file does not exist', (t) => {
  const messages = entryRule(t, { [FRAME_ENTRY]: null });
  assert.equal(messages.some((m) => m.includes(FRAME_ENTRY) && m.includes('zz/frame') && m.includes('does not exist')), true, messages.join('\n'));
});

test('#246 the front-modules rule reports an entry that does not start with // @ts-check', (t) => {
  const messages = entryRule(t, { [FRAME_ENTRY]: ENTRY_OF('  /** A value escaped for HTML. */\n  zzEsc,\n', '// The zz frame.') });
  assert.equal(messages.some((m) => m.includes(FRAME_ENTRY) && m.includes('@ts-check')), true, messages.join('\n'));
});

test('#246 the front-modules rule reports an entry offering a global none of its module\'s scripts defines', (t) => {
  const messages = entryRule(t, { [FRAME_ENTRY]: ENTRY_OF('  /** A value escaped for HTML. */\n  zzEsc,\n  /** Nowhere. */\n  zzGhost,\n') });
  assert.equal(messages.some((m) => m.includes(FRAME_ENTRY) && m.includes('zzGhost') && m.includes('zz/frame')), true, messages.join('\n'));
});

test('#246 the front-modules rule reports an offered global without JSDoc', (t) => {
  const messages = entryRule(t, { [FRAME_ENTRY]: ENTRY_OF('  zzEsc,\n') });
  assert.equal(messages.some((m) => m.includes(FRAME_ENTRY) && m.includes('zzEsc') && m.includes('JSDoc')), true, messages.join('\n'));
});

test('#246 the front-modules rule reports an entry_hash out of date when an offered global\'s JSDoc changes', (t) => {
  const messages = entryRule(t, { [FRAME_ENTRY]: ENTRY_OF('  /** A value escaped for HTML text and attributes. */\n  zzEsc,\n') });
  oneMessage(messages, ['entry_hash', 'zz/frame', '--write']);
});

// ---- the typed page --------------------------------------------------------------------------------------------

// One tsc run of the page (jsconfig.pages.json) with a fixture script: its diagnostics on the fixture, by line.
// Line 3: an entry's global typed against what the script defines (a wrong JSDoc); line 6: a module's public
// globals as one type, not `any`; lines 8-9: the right types pass.
const FIXTURE = [
  '// @ts-check',
  'const ZzWrongEntry = {',
  '  /** @type {number} */ esc: esc,',
  '};',
  '/** @type {DesignKitGlobals[\'esc\']} */',
  'const zzNotAFunction = 5;',
  '/** @type {RunKitGlobals[\'runLabel\']} */',
  'const zzRunLabel = runLabel;',
  'const ZzRightEntry = { /** A value escaped for HTML. */ esc };',
  '',
].join('\n');

let typecheck;
function pageTypecheck() {
  if (typecheck) return typecheck;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'module-entries-tsc-246-'));
  try {
    fs.writeFileSync(path.join(dir, 'zz-fixture.js'), FIXTURE);
    const config = {
      extends: path.join(ROOT, 'jsconfig.pages.json').replace(/\\/g, '/'),
      // the config sits outside the repository: find its @types where the repository's config does
      compilerOptions: { typeRoots: [path.join(ROOT, 'node_modules', '@types').replace(/\\/g, '/')] },
      files: [path.join(ROOT, 'packages', 'contract', 'page-globals.js').replace(/\\/g, '/'), './zz-fixture.js'],
    };
    fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify(config, null, 2));
    const tsc = require.resolve('typescript/bin/tsc');
    const r = spawnSync(process.execPath, [tsc, '--noEmit', '--pretty', 'false', '-p', path.join(dir, 'tsconfig.json')], { cwd: ROOT, encoding: 'utf8', timeout: 240000 });
    const out = `${r.stdout}\n${r.stderr}`;
    const lines = out.split(/\r?\n/).filter((l) => l.includes('zz-fixture.js(')).map((l) => Number((l.match(/zz-fixture\.js\((\d+),/) || [])[1]));
    const elsewhere = out.split(/\r?\n/).filter((l) => /error TS/.test(l) && !l.includes('zz-fixture.js('));
    typecheck = { lines: [...new Set(lines)].sort((a, b) => a - b), elsewhere, out };
    return typecheck;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('#246 the page typecheck refuses an entry global whose JSDoc type is not the type of the script defining it', () => {
  const r = pageTypecheck();
  assert.equal(r.lines.includes(3), true, r.out.slice(0, 3000));
});

test('#246 page-globals.js types a module\'s offered globals from its entry, not as any', () => {
  const r = pageTypecheck();
  assert.equal(r.lines.includes(6), true, r.out.slice(0, 3000));
});

test('#246 an entry global with a matching type passes the page typecheck, and the rest of the page has no error', () => {
  const r = pageTypecheck();
  assert.deepEqual([r.lines.filter((l) => l > 6), r.elsewhere], [[], []]);
});

// ---- behaviour unchanged -------------------------------------------------------------------------------------

test('#246 the page loads no entry: none of the entry objects is a page global, and the page runs without errors', () => {
  const { loadApp } = require('../packages/ui-kit/test/renderer-app-harness');
  const app = loadApp();
  assert.equal(app.errors.length, 0, app.errors.map((e) => `${e.script}: ${e.message}`).join('\n'));
  const names = ['DesignKitEntry', 'FrameEntry', 'RunKitEntry', 'PageApiEntry', 'BacklogEntry', 'RunScreenEntry', 'RoadmapEntry', 'DiscoveryEntry', 'CityAndQualityEntry'];
  assert.deepEqual(names.map((n) => `${n}:${app.run(`typeof ${n}`)}`), names.map((n) => `${n}:undefined`));
});
