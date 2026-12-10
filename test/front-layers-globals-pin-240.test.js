// Pins how the front's page globals are found today (#240), before scripts/layers.js reads them:
// the scanners of scripts/source-scan.js (definedGlobals, globalUse, usedNames) and the uses between
// front modules that scripts/front-modules.js derives from them on a fixture page (analyse,
// modulesReport). Characterization: what the code does now; since #558 the uses are the layers rule's
// edges (globalReads: a parameter or a destructured name is no use) and the uses against the layers are
// the ones the rule refuses.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { definedGlobals, globalUse, usedNames } = require('../scripts/source-scan');
const { analyse, modulesReport } = require('../scripts/front-modules');

function tree(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'front-layers-240-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
  }
  return root;
}

// a page with one front (fronts/main) whose files sit in modules of layers 0 (models), 2 (kit),
// 3 (two screens) and 5 (app), loaded by apps/desktop/renderer/index.html in this order
function page(t, files, scripts) {
  return tree(t, {
    'package.json': { name: 'fixture', private: true, workspaces: ['fronts/*'] },
    'fronts/main/package.json': { name: '@fixture/main', version: '0.0.0' },
    'fronts/modules.json': {
      modules: {
        models: { layer: 0, files: ['fronts/main/models/**'] },
        kit: { layer: 2, files: ['fronts/main/kit/**'] },
        settings: { layer: 3, files: ['fronts/main/views/settings/**'] },
        dashboard: { layer: 3, files: ['fronts/main/views/dashboard/**'] },
        app: { layer: 5, files: ['apps/desktop/renderer/**'] },
      },
    },
    'apps/desktop/renderer/index.html': `<html><body>\n${scripts.map((s) => `<script src="${s}"></script>`).join('\n')}\n</body></html>\n`,
    ...files,
  });
}

const usesOf = (facts) => facts.uses.map((u) => `${u.from}->${u.to} ${u.requires}+${u.globals}`);

test('definedGlobals finds window.X =, top-level functions and top-level consts, in that order', () => {
  const text = [
    'const Store = {};',
    'function render() {}',
    'async function load() {}',
    'window.esc = (s) => s;',
    'let notGlobal = 1;',
    'var alsoNot = 2;',
    'class Widget {}',
    '  const indented = 3;',
    '  function nested() {}',
    'export const exported = 4;',
  ].join('\n');
  assert.deepEqual(definedGlobals(text), ['esc', 'render', 'load', 'Store']);
});

test('definedGlobals keeps a name defined twice twice', () => {
  assert.deepEqual(definedGlobals('const a = 1;\nwindow.a = 2;\n'), ['a', 'a']);
});

test('globalUse matches a call, a member read and an optional call, nothing else', () => {
  const esc = globalUse('esc');
  for (const yes of ['esc(x)', 'esc (x)', 'esc.call(x)', 'esc?.(x)', 'a = esc ? 1 : 2', '(esc(x))', '[esc.x]']) {
    assert.equal(esc.test(yes), true, yes);
  }
  for (const no of ['obj.esc(x)', 'unesc(x)', 'esc2(x)', 'esc_(x)', '$esc(x)', 'f(esc)', 'esc[0]', 'x = esc;', '{ esc: 1 }', 'esc', 'esc => 1']) {
    assert.equal(esc.test(no), false, no);
  }
});

test('globalUse escapes a $ in the name', () => {
  assert.equal(globalUse('$').test('$(".a")'), true);
  assert.equal(globalUse('$').test('a$(".a")'), false);
  assert.equal(globalUse('a$b').test('a$b.x'), true);
  assert.equal(globalUse('a$b').test('ab.x'), false);
});

test('usedNames lists every name followed by (, . or ?, never a property or an object key', () => {
  const text = 'showSettingsTab("x"); Settings.open(); maybe?.(); obj.esc(1); const o = { esc: 1 }; plain; arr[0];';
  // `obj` itself is used (followed by `.`); its property `esc` is not
  assert.deepEqual([...usedNames(text)].sort(), ['Settings', 'maybe', 'obj', 'showSettingsTab']);
});

test('usedNames also counts keywords and declarations followed by (', () => {
  assert.deepEqual([...usedNames('if (a) {} function f(x) {} while (b) {}')].sort(), ['f', 'if', 'while']);
});

test('analyse counts a global read by another module, once per pair of files', (t) => {
  const root = page(t, {
    'fronts/main/models/status.js': 'function StatusPill(s) { return s; }\n',
    'fronts/main/kit/toast.js': 'function toast(m) { return StatusPill(m) + esc(m) + esc(m); }\n',
    'fronts/main/views/settings/settings.js': 'function showSettingsTab(t) { return t; }\nconst Settings = { open() {} };\n',
    'fronts/main/views/dashboard/dashboard.js': 'function renderDashboard() { showSettingsTab("a"); Settings.open(); }\n',
    'apps/desktop/renderer/app.js': 'window.esc = (s) => s;\nfunction boot() { renderDashboard(); toast("x"); }\n',
  }, [
    '../../../fronts/main/models/status.js',
    '../../../fronts/main/kit/toast.js',
    '../../../fronts/main/views/settings/settings.js',
    '../../../fronts/main/views/dashboard/dashboard.js',
    'app.js',
  ]);
  const facts = analyse(root);
  assert.deepEqual(facts.unmapped, []);
  assert.deepEqual(usesOf(facts), [
    'app->dashboard 0+1',
    'app->kit 0+1',
    'dashboard->settings 0+1',
    'kit->app 0+1',
    'kit->models 0+1',
  ]);
  assert.deepEqual([...facts.offered.settings.globals].sort(), ['Settings', 'showSettingsTab']);
  assert.deepEqual([...facts.offered.app.globals], ['esc', 'boot']);
});

test('analyse skips a name the reading file declares with const, let, var, function or class', (t) => {
  const root = page(t, {
    'fronts/main/views/settings/settings.js': 'function a() {}\nfunction b() {}\nfunction c() {}\nfunction d() {}\nfunction e() {}\n',
    'fronts/main/views/dashboard/dashboard.js': [
      'function x() {',
      '  const a = () => 1; a();',
      '  let b = {}; b.y;',
      '  var c = null; c?.z;',
      '  function d() {} d();',
      '  class e {} e.name;',
      '}',
    ].join('\n'),
  }, ['../../../fronts/main/views/settings/settings.js', '../../../fronts/main/views/dashboard/dashboard.js']);
  assert.deepEqual(usesOf(analyse(root)), []);
});

test('#558: analyse counts no parameter or destructured name as a use of the global', (t) => {
  const root = page(t, {
    'fronts/main/views/settings/settings.js': 'function esc(s) { return s; }\nfunction open() {}\n',
    'fronts/main/views/dashboard/dashboard.js': 'function one(esc) { return esc("x"); }\nconst { open: other } = {};\nfunction two({ open }) { open(); }\n',
  }, ['../../../fronts/main/views/settings/settings.js', '../../../fronts/main/views/dashboard/dashboard.js']);
  assert.deepEqual(usesOf(analyse(root)), []);
});

test('analyse ignores a property access, an object key and a use inside the same module', (t) => {
  const root = page(t, {
    'fronts/main/views/settings/settings.js': 'function esc(s) { return s; }\nfunction helper() { return esc("same"); }\n',
    'fronts/main/views/settings/other.js': 'function more() { return esc("same module"); }\n',
    'fronts/main/views/dashboard/dashboard.js': 'const o = { esc: 1 };\nfunction f(x) { return x.esc(1) + o.esc; }\n',
  }, [
    '../../../fronts/main/views/settings/settings.js',
    '../../../fronts/main/views/settings/other.js',
    '../../../fronts/main/views/dashboard/dashboard.js',
  ]);
  assert.deepEqual(usesOf(analyse(root)), []);
});

test('analyse takes the last script that defines a name as its definer', (t) => {
  const root = page(t, {
    'fronts/main/models/a.js': 'function esc(s) { return s; }\n',
    'fronts/main/kit/b.js': 'function esc(s) { return s; }\n',
    'fronts/main/views/dashboard/dashboard.js': 'function f() { return esc("x"); }\n',
  }, ['../../../fronts/main/models/a.js', '../../../fronts/main/kit/b.js', '../../../fronts/main/views/dashboard/dashboard.js']);
  const facts = analyse(root);
  assert.deepEqual(usesOf(facts), ['dashboard->kit 0+1']);
  assert.deepEqual([...facts.offered.models.globals], ['esc']);
  assert.deepEqual([...facts.offered.kit.globals], ['esc']);
});

test('analyse sees globals only in the scripts the page loads, and reads uses only from them', (t) => {
  const root = page(t, {
    'fronts/main/views/settings/settings.js': 'function showSettingsTab() {}\n',
    'fronts/main/views/dashboard/dashboard.js': 'function f() { showSettingsTab(); }\n',
    'fronts/main/kit/unloaded.js': 'function g() { showSettingsTab(); }\n',
  }, ['../../../fronts/main/views/settings/settings.js', '../../../fronts/main/views/dashboard/dashboard.js']);
  assert.deepEqual(usesOf(analyse(root)), ['dashboard->settings 0+1']);
});

test('analyse counts a require between modules as a require, not also as a global', (t) => {
  const root = page(t, {
    'fronts/main/models/status.js': 'function StatusPill(s) { return s; }\nif (typeof module !== "undefined") module.exports = { StatusPill };\n',
    'fronts/main/kit/toast.js': 'const status = require("../models/status");\nfunction toast() { return StatusPill("x") + status.StatusPill("y"); }\n',
    'fronts/main/kit/pill.js': 'function pill() { return StatusPill("z"); }\n',
  }, ['../../../fronts/main/models/status.js', '../../../fronts/main/kit/toast.js', '../../../fronts/main/kit/pill.js']);
  assert.deepEqual(usesOf(analyse(root)), ['kit->models 1+1']);
});

test('modulesReport lists the uses against the layers: a lower layer using a higher one', (t) => {
  const root = page(t, {
    'fronts/main/models/status.js': 'function StatusPill(s) { return $(s); }\n',
    'fronts/main/kit/dom.js': 'function $(s) { return s; }\nfunction toast() { return showSettingsTab(); }\n',
    'fronts/main/views/settings/settings.js': 'function showSettingsTab() { return renderDashboard(); }\n',
    'fronts/main/views/dashboard/dashboard.js': 'function renderDashboard() { return StatusPill(1); }\n',
  }, [
    '../../../fronts/main/models/status.js',
    '../../../fronts/main/kit/dom.js',
    '../../../fronts/main/views/settings/settings.js',
    '../../../fronts/main/views/dashboard/dashboard.js',
  ]);
  const text = modulesReport(root);
  const section = (title) => {
    const lines = text.split('\n');
    const at = lines.findIndex((l) => l.startsWith(title));
    assert.notEqual(at, -1, title);
    const end = lines.findIndex((l, i) => i > at && l === '');
    return lines.slice(at, end === -1 ? undefined : end).map((l) => l.replace(/\s+/g, ' ').trim());
  };
  assert.deepEqual(section('## uses per pair of modules'), [
    '## uses per pair of modules (user -> used: requires + globals, one per pair of files): 4 pairs, 4 uses',
    'dashboard -> models 0 + 1',
    'kit -> settings 0 + 1',
    'models -> kit 0 + 1',
    'settings -> dashboard 0 + 1',
  ]);
  // #558: as for the layers rule, a screen using a sibling screen of the same layer is against the layers
  assert.deepEqual(section('## uses against the layers'), [
    '## uses against the layers (a module using a module of its own or a higher layer, scripts/layers.js): 3 of 4',
    'kit [2] -> settings [3] 0 + 1',
    'models [0] -> kit [2] 0 + 1',
    'settings [3] -> dashboard [3] 0 + 1',
  ]);
  assert.deepEqual(section('## cycles between modules'), [
    '## cycles between modules: 1',
    '4 modules: dashboard kit models settings',
  ]);
});

test('modulesReport on the repository prints the uses against the layers as "N of M"', () => {
  const line = modulesReport().split('\n').find((l) => l.startsWith('## uses against the layers'));
  assert.match(line, /^## uses against the layers \(a module using a module of its own or a higher layer, scripts\/layers\.js\): \d+ of \d+$/);
});
