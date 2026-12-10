// #240: the front modules' layers checked for page globals too, the uses left frozen. A module uses only the
// public globals (and requires only the files) of the layers below it; two modules of one layer (two screens)
// never use each other; the dual-load shared models (layer 0) may require each other. The uses against the
// layers left are frozen file by file with a reason, in a list that only shrinks: a frozen use no file has
// any more fails until it leaves the list. A name the reading file declares, a parameter, a destructured
// name, a property access or an object key is no use of the global.
// Seams: scripts/layers.js checkLayers({ root, frozen }) → [{ file, line, kind, message }] (kind
// 'front-layer' for a use against the layers, 'leave-list' for a stale entry) and FRONT_FROZEN
// ([{ from, to, globals, reason }]); a fixture repository with fronts/modules.json and an app page that
// loads its scripts; docs/agents/renderer/loading-and-composition.md.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const load = () => require('../../../scripts/layers.js');

// The fixture's front modules: the models (layer 0, two modules), the design kit (1), the frame (2), two
// screens (4, one per front) and the app's page (5).
const MODULES = {
  about: 'fixture',
  modules: {
    'zz/models': { layer: 0, files: ['packages/shared/**', '!packages/shared/zz-i18n.js'], globals: [], channels: [] },
    'zz/i18n': { layer: 0, files: ['packages/shared/zz-i18n.js'], globals: [], channels: [] },
    'zz/kit': { layer: 1, files: ['packages/ui-kit/zz-kit.js', 'packages/ui-kit/package.json'], globals: [], channels: [] },
    'zz/frame': { layer: 2, files: ['packages/ui-kit/zz-frame.js'], globals: [], channels: [] },
    'zz/screen-ai': { layer: 4, files: ['fronts/ai/**'], globals: [], channels: [] },
    'zz/screen-build': { layer: 4, files: ['fronts/build/**'], globals: [], channels: [] },
    'zz/page': { layer: 5, files: ['apps/desktop/renderer/**', 'fronts/modules.json'], globals: [], channels: [] },
  },
};

// the page's scripts, in load order (paths from the root)
const SCRIPTS = [
  'packages/shared/zz-i18n.js',
  'packages/shared/zz-model.js',
  'packages/ui-kit/zz-kit.js',
  'packages/ui-kit/zz-frame.js',
  'fronts/ai/zz-a.js',
  'fronts/build/zz-b.js',
];

// Defaults: each script defines one global and reads nothing of another module.
const DEFAULTS = {
  'packages/shared/zz-i18n.js': 'function zzT(k) { return k; }\nif (typeof module !== \'undefined\') module.exports = { zzT };\n',
  'packages/shared/zz-model.js': 'function zzModel(x) { return x; }\nif (typeof module !== \'undefined\') module.exports = { zzModel };\n',
  'packages/ui-kit/zz-kit.js': 'function zzPill(s) { return String(s); }\n',
  'packages/ui-kit/zz-frame.js': 'function zzEsc(s) { return String(s); }\nwindow.zzErrMsg = (e) => String(e);\n',
  'fronts/ai/zz-a.js': 'function zzOpenA() { return 1; }\n',
  'fronts/build/zz-b.js': 'function zzOpenB() { return 2; }\n',
};

// A fixture repository (the engine, shared and UI kit packages, the ai and build fronts, an app page loading
// SCRIPTS, fronts/modules.json), with `files` replacing the defaults.
function tree(t, files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'layers-front-240-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const html = `<!doctype html>\n<html><body>\n${SCRIPTS.map((s) => `<script src="../../../${s}"></script>`).join('\n')}\n</body></html>\n`;
  const all = {
    'package.json': JSON.stringify({ name: 'fixture', workspaces: ['packages/*', 'fronts/*'] }),
    'packages/engine/package.json': JSON.stringify({ name: '@craftorio/engine' }),
    'packages/shared/package.json': JSON.stringify({ name: '@craftorio/shared' }),
    'packages/ui-kit/package.json': JSON.stringify({ name: '@craftorio/ui-kit' }),
    'fronts/ai/package.json': JSON.stringify({ name: '@craftorio/front-ai', craftorio: { front: 'ai' } }),
    'fronts/build/package.json': JSON.stringify({ name: '@craftorio/front-build', craftorio: { front: 'build' } }),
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

// the front problems (front-layer, leave-list) of the fixture, as plain objects of primitives
function frontProblems(dir, frozen = []) {
  return load().checkLayers({ root: dir, exceptions: [], frozen })
    .filter((p) => p.kind === 'front-layer' || (p.kind === 'leave-list' && p.message.includes('zz-')))
    .map((p) => ({ file: p.file, line: p.line, kind: p.kind, message: p.message }));
}
const show = (list) => list.map((p) => `${p.kind}: ${p.message}`).join('\n') || '(none)';

test('#240: a design kit script reading a global of the frame (a higher layer) fails, naming both files, the global and both modules', (t) => {
  const dir = tree(t, { 'packages/ui-kit/zz-kit.js': 'function zzPill(s) {\n  return zzEsc(s);\n}\n' });
  const problems = frontProblems(dir).filter((p) => p.kind === 'front-layer');
  assert.equal(problems.length, 1, show(problems));
  const [p] = problems;
  assert.equal(p.file, 'packages/ui-kit/zz-kit.js');
  assert.equal(p.line, 2);
  for (const part of ['packages/ui-kit/zz-kit.js', 'packages/ui-kit/zz-frame.js', 'zzEsc', 'zz/kit', 'zz/frame']) {
    assert.equal(p.message.includes(part), true, `the message names ${part}: ${p.message}`);
  }
});

test('#240: a global set on window by a higher layer counts as a use too', (t) => {
  const dir = tree(t, { 'packages/ui-kit/zz-kit.js': 'function zzPill(e) { return zzErrMsg(e); }\n' });
  const problems = frontProblems(dir).filter((p) => p.kind === 'front-layer');
  assert.equal(problems.length, 1, show(problems));
  assert.equal(problems[0].message.includes('zzErrMsg'), true, problems[0].message);
});

test('#240: a screen reading a global of a sibling screen (same layer) fails', (t) => {
  const dir = tree(t, { 'fronts/ai/zz-a.js': 'function zzOpenA() { return zzOpenB(); }\n' });
  const problems = frontProblems(dir).filter((p) => p.kind === 'front-layer');
  assert.equal(problems.length, 1, show(problems));
  for (const part of ['fronts/ai/zz-a.js', 'fronts/build/zz-b.js', 'zzOpenB', 'zz/screen-ai', 'zz/screen-build']) {
    assert.equal(problems[0].message.includes(part), true, `the message names ${part}: ${problems[0].message}`);
  }
});

test('#240: a screen reading the globals of the layers below it passes', (t) => {
  const dir = tree(t, { 'fronts/ai/zz-a.js': 'function zzOpenA(x) { return zzEsc(zzPill(zzModel(zzT(x)))) + zzErrMsg(x); }\n' });
  assert.deepEqual(frontProblems(dir), []);
});

test('#240: a frozen upward use passes', (t) => {
  const dir = tree(t, { 'packages/ui-kit/zz-kit.js': 'function zzPill(s) { return zzEsc(s); }\n' });
  const frozen = [{ from: 'packages/ui-kit/zz-kit.js', to: 'packages/ui-kit/zz-frame.js', globals: ['zzEsc'], reason: 'fixture: until zzEsc moves down' }];
  assert.deepEqual(frontProblems(dir, frozen), []);
});

test('#240: freezing one global of a file does not freeze another global of the same file', (t) => {
  const dir = tree(t, { 'packages/ui-kit/zz-kit.js': 'function zzPill(s) { return zzEsc(s) + zzErrMsg(s); }\n' });
  const frozen = [{ from: 'packages/ui-kit/zz-kit.js', to: 'packages/ui-kit/zz-frame.js', globals: ['zzEsc'], reason: 'fixture' }];
  const problems = frontProblems(dir, frozen);
  assert.equal(problems.length, 1, show(problems));
  assert.equal(problems[0].kind, 'front-layer');
  assert.equal(problems[0].message.includes('zzErrMsg'), true, problems[0].message);
});

test('#240: a frozen use no file has any more fails until it leaves the list', (t) => {
  const dir = tree(t);
  const frozen = [{ from: 'packages/ui-kit/zz-kit.js', to: 'packages/ui-kit/zz-frame.js', globals: ['zzEsc'], reason: 'fixture: already fixed' }];
  const problems = frontProblems(dir, frozen);
  assert.equal(problems.length, 1, show(problems));
  assert.equal(problems[0].kind, 'leave-list');
  for (const part of ['packages/ui-kit/zz-kit.js', 'packages/ui-kit/zz-frame.js', 'zzEsc']) {
    assert.equal(problems[0].message.includes(part), true, `the message names ${part}: ${problems[0].message}`);
  }
});

// Each way of hiding the frame's global zzEsc, alone in the design kit's script (one fixture each, so no
// other declaration of the file hides the name): the frame's zzEsc read plainly fails (first test above).
const NOT_A_USE = [
  ['a parameter', 'function zzPill(zzEsc) { return zzEsc(1); }'],
  ['a destructured parameter', 'function zzPill({ zzEsc }) { return zzEsc(1); }'],
  ['a destructured const', 'function zzPill(o) { const { zzEsc } = o; return zzEsc(1); }'],
  ['a property access', 'function zzPill(o) { return o.zzEsc(1); }'],
  ['an optional property access', 'function zzPill(o) { return o?.zzEsc?.(1); }'],
  ['an object key', 'function zzPill(s) { return { zzEsc: s }; }'],
  ['a const', 'function zzPill() { const zzEsc = (x) => x; return zzEsc(1); }'],
  ['a let', 'function zzPill() { let zzEsc = (x) => x; return zzEsc(1); }'],
  ['a var', 'function zzPill() { var zzEsc = (x) => x; return zzEsc(1); }'],
  ['a nested function', 'function zzPill() { function zzEsc(x) { return x; } return zzEsc(1); }'],
];
for (const [what, line] of NOT_A_USE) {
  test(`#240: the frame's global hidden by ${what} in the reading file is no use`, (t) => {
    const dir = tree(t, { 'packages/ui-kit/zz-kit.js': `${line}\n` });
    assert.deepEqual(frontProblems(dir), []);
  });
}

test('#240: a require from a front module into a higher layer fails, naming both files and modules', (t) => {
  const dir = tree(t, {
    'packages/ui-kit/zz-kit.js': "const frame = require('./zz-frame');\nfunction zzPill(s) { return String(s); }\nif (typeof module !== 'undefined') module.exports = { frame, zzPill };\n",
    'packages/ui-kit/zz-frame.js': 'function zzEsc(s) { return String(s); }\nif (typeof module !== \'undefined\') module.exports = { zzEsc };\n',
  });
  const problems = frontProblems(dir).filter((p) => p.kind === 'front-layer');
  assert.equal(problems.length, 1, show(problems));
  assert.equal(problems[0].file, 'packages/ui-kit/zz-kit.js');
  assert.equal(problems[0].line, 1);
  for (const part of ['packages/ui-kit/zz-kit.js', 'packages/ui-kit/zz-frame.js', 'zz/kit', 'zz/frame']) {
    assert.equal(problems[0].message.includes(part), true, `the message names ${part}: ${problems[0].message}`);
  }
});

test('#240: the dual-load shared models (layer 0) may require each other across their modules', (t) => {
  const dir = tree(t, {
    'packages/shared/zz-model.js': "const { zzT } = require('./zz-i18n');\nfunction zzModel(x) { return zzT(x); }\nif (typeof module !== 'undefined') module.exports = { zzModel };\n",
    'packages/shared/zz-i18n.js': 'function zzT(k) { return k; }\nif (typeof module !== \'undefined\') module.exports = { zzT };\n',
  });
  assert.deepEqual(frontProblems(dir), []);
});

test('#240: the frozen list gives each entry its reading file, its defining file, its globals and a reason, and freezes exactly the uses against the layers of this checkout', () => {
  const { FRONT_FROZEN, checkLayers } = load();
  assert.equal(Array.isArray(FRONT_FROZEN), true);
  // #245 emptied the list (the app.js split); an entry added back must still meet the rules below
  assert.equal(FRONT_FROZEN.length, 0, 'the frozen list is empty since #245');
  let uses = 0;
  for (const x of FRONT_FROZEN) {
    const id = `${x.from} -> ${x.to}`;
    assert.equal(typeof x.from === 'string' && fs.existsSync(path.join(ROOT, x.from)), true, `${id}: the reading file exists`);
    assert.equal(typeof x.to === 'string' && fs.existsSync(path.join(ROOT, x.to)), true, `${id}: the defining file exists`);
    assert.equal(typeof x.reason === 'string' && x.reason.trim().length > 0, true, `${id}: has a reason`);
    const names = [...(x.globals || []), ...(x.require ? ['require'] : [])];
    assert.equal(names.length > 0, true, `${id}: freezes at least one global or the require`);
    uses += names.length;
  }
  // the issue counted 56 at bdd07ff8 and asks for a recount on the branch: the list holds every use left
  const unfrozen = checkLayers({ frozen: [] }).filter((p) => p.kind === 'front-layer').length;
  assert.equal(uses, unfrozen, `the frozen uses (${uses}) are the uses against the layers without the list (${unfrozen})`);
  // the list only shrinks: 57 on #240's recount, 0 since #245 split app.js; lower it when an entry goes
  assert.equal(uses <= 0, true, `the frozen uses only shrink, to none since #245: ${uses}`);
  const left = checkLayers().filter((p) => p.kind === 'front-layer' || (p.kind === 'leave-list' && p.message.includes('FRONT_FROZEN')));
  assert.deepEqual(left.map((p) => p.message), [], 'with the list, no front use fails and no entry is stale');
  const keys = FRONT_FROZEN.map((x) => `${x.from} -> ${x.to}`);
  assert.equal(new Set(keys).size, keys.length, 'one entry per pair of files');
});

test('#240: the renderer docs explain the front layer rule and its usual fixes', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'agents', 'renderer', 'loading-and-composition.md'), 'utf8');
  for (const part of ['scripts/layers.js', 'FRONT_FROZEN']) assert.equal(doc.includes(part), true, `the doc names ${part}`);
  assert.match(doc, /move[sd]? (it |the [a-z ]+ )?down/i, 'the doc says how to move a shared piece down');
  assert.match(doc, /regist/i, 'the doc names the registry fix');
  assert.match(doc, /through the frame/i, 'the doc names navigation through the frame');
});
