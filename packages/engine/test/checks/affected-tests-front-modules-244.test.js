// #244 (step 6 of phase 2 of #172, acceptance tests written before the code): a run's suite selects the
// front's tests by module, with #175's rule (spec R10 of the frontend modules): the changed modules' own
// tests (by their `tests` folder, page tests included); their direct consumers' contract tests, or their
// whole tests when the changed module's public globals (its entry's `entry_hash`) changed, one level up
// only; the screens calling a changed channel schema; the tests reading a changed path; a base module
// (base/models, base/design-kit, shell/frame, base/run-kit) selects its tests and its consumers'
// contracts, not every page test the page harness reaches; a file in no module keeps today's selection.
//
// Seams:
// - affectedTests({ root, base, scope: 'module' }) of packages/engine/engine/affected-tests.js over a
//   fixture git repository (main, then a branch `work` with the change committed);
// - scripts/affected-tests.js --scope module (the CLI prints the selection and why);
// - docs/features/test-options.md (what a run tests).
//
// The fixture's front (fronts/modules.json, screen_layer 4), who uses whom read from the code as the
// layers rule reads it (page globals of apps/desktop/renderer/index.html's scripts, requires):
//   base/models (0) ← a/two (require)        base/design-kit (1) ← shell/frame (2) ← base/run-kit (3) ← a/one (4)
//   base/design-kit (1) ← a/two (4)          a/one calls getA, a/two calls getB (packages/contract/contract.json)
// Each module's tests live in its `tests` folder; the screens have contract.test.js and a page test that
// loads its module through the page harness (loadApp({ modules: [...] })), which today makes every base
// file reach every page test.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO_ROOT = path.join(__dirname, '..', '..', '..', '..');
const load = () => require('../../engine/affected-tests');
const frontModules = () => require(path.join(REPO_ROOT, 'scripts', 'front-modules.js'));

const emptyConfig = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gitcfg-244-')), 'config');
fs.writeFileSync(emptyConfig, '');
process.env.GIT_CONFIG_GLOBAL = emptyConfig;
process.env.GIT_CONFIG_NOSYSTEM = '1';

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', '-c', 'core.hooksPath=', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const json = (o) => `${JSON.stringify(o, null, 1)}\n`;

const E = 'packages/engine';
const ENGINE_MAP = {
  modules: {
    shared: { layer: 0, paths: ['../shared/'] },
    backlog: { layer: 7, paths: ['domains/backlog/'] },
    po: { layer: 9, paths: ['domains/po/'] },
  },
};

const MODULES = {
  'base/models': { layer: 0, tests: 'packages/shared/test', files: ['packages/shared/**', '!packages/shared/i18n/**'], globals: [], channels: [] },
  'base/i18n': { layer: 0, tests: 'packages/shared/test', files: ['packages/shared/i18n/**'], globals: [], channels: [], namespaces: ['common'] },
  'base/design-kit': { layer: 1, tests: 'packages/ui-kit/test/design-kit', entry: 'packages/ui-kit/entries/design-kit.js', files: ['packages/ui-kit/dom.js', 'packages/ui-kit/entries/design-kit.js'], globals: ['esc'], channels: [] },
  'base/page-api': { layer: 1, tests: 'packages/contract/test', files: ['packages/contract/**'], globals: [], channels: [] },
  'shell/frame': { layer: 2, tests: 'packages/ui-kit/test/frame', entry: 'packages/ui-kit/entries/frame.js', files: ['packages/ui-kit/frame.js', 'packages/ui-kit/entries/frame.js'], globals: ['showView'], channels: [] },
  'base/run-kit': { layer: 3, tests: 'packages/ui-kit/test/run-kit', entry: 'packages/ui-kit/entries/run-kit.js', files: ['packages/ui-kit/run-list.js', 'packages/ui-kit/entries/run-kit.js'], globals: ['runRow'], channels: [] },
  'a/one': { layer: 4, tests: 'fronts/a/test/one', files: ['fronts/a/views/one/**'], globals: ['renderOne'], channels: ['getA'], namespaces: ['one'] },
  'a/two': { layer: 4, tests: 'fronts/a/test/two', files: ['fronts/a/views/two/**'], globals: ['renderTwo'], channels: ['getB'], namespaces: ['two'] },
  'shell/composition': { layer: 5, tests: 'apps/desktop/test', files: ['apps/desktop/renderer/**'], globals: [], channels: [] },
};

const entry = (name, globals) => `// @ts-check\nconst ${name}Entry = {\n${globals.map((g) => `  /** The ${g} global. */\n  ${g},\n`).join('')}};\n`;
const contract = (hashes) => json({ hash: '0', entries: Object.entries(hashes).map(([method, hash]) => ({ channel: `${method}:x`, method, hash })) });
const PLAIN = (name) => `require('node:test')('${name}', () => {});\n`;
const PAGE = (mod) => `const { loadApp } = require('../../../../packages/ui-kit/test/helpers/page');\nrequire('node:test')('page', () => loadApp({ modules: ['${mod}'] }));\n`;

const FILES = {
  'package.json': '{"name":"fx","private":true,"workspaces":["packages/*","fronts/*","apps/*"]}\n',
  'test/guards.json': json([]),
  // a test reading a front file's text (not requiring it)
  'test/reads-two.test.js': "const fs = require('fs');\nconst path = require('path');\nfs.readFileSync(path.join(__dirname, '..', 'fronts', 'a', 'views', 'two', 'two.js'), 'utf8');\n",
  // a front file in no module, required by a test
  'fronts/a/stray.js': 'module.exports = 1;\n',
  'test/stray.test.js': "require('../fronts/a/stray');\n",
  // layer 0: the models (also #175's engine module `shared`)
  'packages/shared/package.json': '{"name":"@craftorio/shared"}\n',
  'packages/shared/models/run.js': "function runLabel(run) { return String(run); }\nif (typeof module !== 'undefined') module.exports = { runLabel };\n",
  'packages/shared/test/run.test.js': "require('../models/run');\nrequire('node:test')('run', () => {});\n",
  // the interface catalog (base/i18n), its keys' namespaces owned by the screens
  'packages/shared/i18n/en.json': json({ 'common.ok': 'OK', 'one.title': 'One', 'two.title': 'Two' }),
  // a script in no module requiring the model, and the test requiring that script
  'scripts/x.js': "require('../packages/shared/models/run');\nmodule.exports = 1;\n",
  'test/x.test.js': "require('../scripts/x');\n",
  // a slow test of a/two (<package>/test/slow/<module folder>)
  'fronts/a/test/slow/two/two.slow.test.js': PLAIN('two slow'),
  // the engine: backlog requires the model, po requires backlog
  [`${E}/package.json`]: '{"name":"@craftorio/engine"}\n',
  [`${E}/modules.json`]: json(ENGINE_MAP),
  [`${E}/domains/backlog/store.js`]: "require('../../../shared/models/run');\nmodule.exports = 1;\n",
  [`${E}/domains/po/plan.js`]: "require('../backlog/store');\nmodule.exports = 1;\n",
  [`${E}/test/backlog/store.test.js`]: "require('../../domains/backlog/store');\n",
  [`${E}/test/po/plan.test.js`]: "require('../../domains/po/plan');\n",
  // layer 1: the page API's channels
  'packages/contract/package.json': '{"name":"@craftorio/contract"}\n',
  'packages/contract/contract.json': contract({ getA: 'aaaa', getB: 'bbbb' }),
  'packages/contract/test/contract.test.js': PLAIN('contract'),
  // layers 1-3: the UI kit (design kit ← frame ← run kit), each with an entry offering its globals
  'packages/ui-kit/package.json': '{"name":"@craftorio/ui-kit"}\n',
  'packages/ui-kit/dom.js': 'function esc(s) { return String(s); }\n',
  'packages/ui-kit/entries/design-kit.js': entry('DesignKit', ['esc']),
  'packages/ui-kit/test/design-kit/dom.test.js': PLAIN('dom'),
  'packages/ui-kit/frame.js': 'function showView(name) { return esc(name); }\n',
  'packages/ui-kit/entries/frame.js': entry('Frame', ['showView']),
  'packages/ui-kit/test/frame/frame.test.js': PLAIN('frame'),
  'packages/ui-kit/run-list.js': 'function runRow(run) { return showView(run); }\n',
  'packages/ui-kit/entries/run-kit.js': entry('RunKit', ['runRow']),
  'packages/ui-kit/test/run-kit/run-list.test.js': PLAIN('run list'),
  // the page harness (a page loader)
  'packages/ui-kit/test/helpers/page.js': 'function loadApp(opts) { return opts; }\nmodule.exports = { loadApp };\n',
  // layer 4: two screens
  'fronts/a/package.json': '{"name":"@craftorio/front-a"}\n',
  'fronts/a/views/one/one.js': 'function renderOne(run) { return window.api.getA().then(() => runRow(run)); }\n',
  'fronts/a/views/two/two.js': "const models = typeof require === 'function' ? require('../../../../packages/shared/models/run') : window;\nfunction renderTwo(run) { return window.api.getB().then(() => esc(models.runLabel(run))); }\n",
  'fronts/a/test/one/contract.test.js': PLAIN('contract one'),
  'fronts/a/test/one/one-page.test.js': PAGE('a/one'),
  'fronts/a/test/two/contract.test.js': PLAIN('contract two'),
  'fronts/a/test/two/two-page.test.js': PAGE('a/two'),
  'fronts/a/test/two/two-logic.test.js': PLAIN('two logic'),
  // layer 5: the page
  'apps/desktop/package.json': '{"name":"@craftorio/desktop"}\n',
  'apps/desktop/renderer/index.html': `<!doctype html>\n<html><body>\n${[
    'packages/shared/models/run.js', 'packages/ui-kit/dom.js', 'packages/ui-kit/frame.js', 'packages/ui-kit/run-list.js',
    'fronts/a/views/one/one.js', 'fronts/a/views/two/two.js',
  ].map((f) => `<script src="../../../${f}"></script>`).join('\n')}\n</body></html>\n`,
  'apps/desktop/test/page.test.js': PLAIN('page'),
};

const T = {
  models: 'packages/shared/test/run.test.js',
  backlog: `${E}/test/backlog/store.test.js`,
  po: `${E}/test/po/plan.test.js`,
  designKit: 'packages/ui-kit/test/design-kit/dom.test.js',
  frame: 'packages/ui-kit/test/frame/frame.test.js',
  runKit: 'packages/ui-kit/test/run-kit/run-list.test.js',
  oneContract: 'fronts/a/test/one/contract.test.js',
  onePage: 'fronts/a/test/one/one-page.test.js',
  twoContract: 'fronts/a/test/two/contract.test.js',
  twoPage: 'fronts/a/test/two/two-page.test.js',
  twoLogic: 'fronts/a/test/two/two-logic.test.js',
  reads: 'test/reads-two.test.js',
  stray: 'test/stray.test.js',
  composition: 'apps/desktop/test/page.test.js',
  scriptUser: 'test/x.test.js',
  twoSlow: 'fronts/a/test/slow/two/two.slow.test.js',
};

// fronts/modules.json with each entry_hash as the map's check writes it (scripts/front-modules.js)
function writeMap(dir, write) {
  const map = { screen_layer: 4, modules: JSON.parse(JSON.stringify(MODULES)) };
  const entries = frontModules().moduleEntries(dir, map);
  for (const [name, e] of Object.entries(entries)) {
    map.modules[name].entry_hash = e.hash;
    map.modules[name].globals = [...e.globals].sort();
  }
  write('fronts/modules.json', json(map));
}

// the fixture on main, then a branch `work`; change(edits) writes { file: text } (a function of the old
// text), refreshes the map's entry hashes and commits on `work`
function repo(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'affected-front-244-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const write = (f, text) => { fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); };
  for (const [f, text] of Object.entries(FILES)) write(f, text);
  writeMap(dir, write);
  git(dir, 'init', '-q');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', '-b', 'work');
  const change = (edits) => {
    for (const [f, edit] of Object.entries(edits)) write(f, edit(fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : ''));
    writeMap(dir, write);
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', 'change');
  };
  const touch = (...files) => change(Object.fromEntries(files.map((f) => [f, (old) => `${old}// changed\n`])));
  return { dir, change, touch };
}

const select = (dir) => load().affectedTests({ root: dir, base: 'main', scope: 'module', remote: false });
const has = (sel, f) => sel.files.includes(f);
const shown = (sel) => JSON.stringify({ mode: sel.mode, why: sel.why, reasons: sel.reasons });
const includes = (sel, files) => { for (const f of files) assert.equal(has(sel, f), true, `selects ${f}: ${shown(sel)}`); };
const excludes = (sel, files) => { for (const f of files) assert.equal(has(sel, f), false, `leaves out ${f}: ${shown(sel)}`); };

test('#244 own tests: a changed screen file selects every test of its module, page tests included, and no other screen\'s', (t) => {
  const r = repo(t);
  r.touch('fronts/a/views/two/two.js');
  const sel = select(r.dir);
  assert.equal(sel.mode, 'module', shown(sel));
  includes(sel, [T.twoContract, T.twoPage, T.twoLogic]);
  assert.match(String(sel.reasons[T.twoPage]), /a\/two/, shown(sel));
  assert.match(String(sel.reasons[T.twoLogic]), /a\/two/, shown(sel));
  excludes(sel, [T.oneContract, T.onePage, T.designKit, T.frame, T.runKit, T.models, T.backlog, T.po, T.composition]);
});

test('#244 consumers: a base module\'s internal change (its entry unchanged) selects its tests and its direct consumers\' contract tests only', (t) => {
  const r = repo(t);
  r.touch('packages/ui-kit/dom.js');
  const sel = select(r.dir);
  assert.equal(sel.mode, 'module', shown(sel));
  includes(sel, [T.designKit, T.twoContract]);
  assert.match(String(sel.reasons[T.twoContract]), /base\/design-kit/, shown(sel));
  // a/two's other tests, and every test of a/one (no direct use of the design kit), are left out,
  // although the page harness loads the design kit in every page test
  excludes(sel, [T.twoPage, T.twoLogic, T.oneContract, T.onePage, T.runKit, T.composition]);
});

test('#244 consumers: a changed public globals hash (the entry) selects the direct consumers\' whole tests, one level up only', (t) => {
  const r = repo(t);
  r.change({
    'packages/ui-kit/dom.js': (old) => `${old}function fmt(n) { return String(n); }\n`,
    'packages/ui-kit/entries/design-kit.js': () => entry('DesignKit', ['esc', 'fmt']),
  });
  const sel = select(r.dir);
  assert.equal(sel.mode, 'module', shown(sel));
  // the design kit's own tests, then its direct consumers' (shell/frame, a/two) whole tests
  includes(sel, [T.designKit, T.frame, T.twoContract, T.twoPage, T.twoLogic]);
  assert.match(String(sel.reasons[T.twoPage]), /base\/design-kit/, shown(sel));
  // base/run-kit uses the frame, a/one uses the run kit: two and three levels up, not selected
  excludes(sel, [T.runKit, T.oneContract, T.onePage, T.composition]);
});

test('#244 base modules: a changed shell/frame file selects its tests and its consumer\'s contract, not the screens above it', (t) => {
  const r = repo(t);
  r.touch('packages/ui-kit/frame.js');
  const sel = select(r.dir);
  assert.equal(sel.mode, 'module', shown(sel));
  includes(sel, [T.frame]);
  excludes(sel, [T.onePage, T.oneContract, T.twoPage, T.twoContract, T.twoLogic, T.designKit, T.composition]);
});

test('#244 base modules: a changed base/run-kit file selects its tests and the contract of the screen using it, not its page tests', (t) => {
  const r = repo(t);
  r.touch('packages/ui-kit/run-list.js');
  const sel = select(r.dir);
  assert.equal(sel.mode, 'module', shown(sel));
  includes(sel, [T.runKit, T.oneContract]);
  assert.match(String(sel.reasons[T.oneContract]), /base\/run-kit/, shown(sel));
  excludes(sel, [T.onePage, T.twoPage, T.twoContract, T.twoLogic, T.frame, T.composition]);
});

test('#244 base modules: a changed base/models file selects its tests and its front consumer\'s contract, not the transitive engine reach', (t) => {
  const r = repo(t);
  r.touch('packages/shared/models/run.js');
  const sel = select(r.dir);
  assert.equal(sel.mode, 'module', shown(sel));
  includes(sel, [T.models, T.twoContract]);
  // po reaches the model only through backlog: the engine's reach two levels up is left out, as are the
  // page tests the harness reaches
  excludes(sel, [T.po, T.twoPage, T.twoLogic, T.onePage, T.oneContract, T.composition]);
});

test('#244 channels: a changed channel schema selects the tests of the screens calling it under scope module', (t) => {
  const r = repo(t);
  r.change({ 'packages/contract/contract.json': () => contract({ getA: 'dddd', getB: 'bbbb' }) });
  const sel = select(r.dir);
  includes(sel, [T.oneContract, T.onePage]);
  assert.match(String(sel.reasons[T.onePage]), /getA/, shown(sel));
  excludes(sel, [T.twoPage, T.twoLogic]);
});

test('#244 unchanged elsewhere: a test reading a changed front file still runs with a module selection', (t) => {
  const r = repo(t);
  r.touch('fronts/a/views/two/two.js');
  const sel = select(r.dir);
  includes(sel, [T.reads]);
  assert.match(String(sel.reasons[T.reads]), /reads/, shown(sel));
});

test('#244 unchanged elsewhere: a front file in no module keeps today\'s selection (the tests importing it)', (t) => {
  const r = repo(t);
  r.touch('fronts/a/stray.js');
  const sel = select(r.dir);
  includes(sel, [T.stray]);
  excludes(sel, [T.twoPage, T.onePage]);
});

test('#244 unchanged elsewhere: a direct consumer in no module of a changed base/models file keeps its tests', (t) => {
  const r = repo(t);
  r.touch('packages/shared/models/run.js');
  const sel = select(r.dir);
  includes(sel, [T.scriptUser]);
  assert.match(String(sel.reasons[T.scriptUser]), /imports scripts\/x\.js, in no module, which requires packages\/shared\/models\/run\.js/, shown(sel));
});

test('#244 own tests: a changed screen file puts its module\'s slow tests (test/slow/<folder>) in slow, not in files', (t) => {
  const r = repo(t);
  r.touch('fronts/a/views/two/two.js');
  const sel = select(r.dir);
  assert.equal([...(sel.slow || [])].includes(T.twoSlow), true, shown({ ...sel, why: `${sel.why}; slow: ${[...(sel.slow || [])].join(', ')}` }));
  excludes(sel, [T.twoSlow]);
});

test('#244 catalogs: under scope module a changed key selects its namespace owner\'s tests, not another screen\'s', (t) => {
  const r = repo(t);
  r.change({ 'packages/shared/i18n/en.json': () => json({ 'common.ok': 'OK', 'one.title': 'One', 'two.title': 'Second' }) });
  const sel = select(r.dir);
  includes(sel, [T.twoPage]);
  assert.match(String(sel.reasons[T.twoPage]), /two/, shown(sel));
  excludes(sel, [T.onePage, T.oneContract]);
});

test('#244 scripts/affected-tests.js --scope module prints the front module selection and why', (t) => {
  const r = repo(t);
  r.touch('fronts/a/views/two/two.js');
  const out = execFileSync(process.execPath, [path.join(REPO_ROOT, 'scripts', 'affected-tests.js'), '--root', r.dir, '--base', 'main', '--scope', 'module'], { encoding: 'utf8' });
  const line = out.split('\n').find((l) => l.includes(T.twoPage));
  assert.equal(typeof line, 'string', out);
  assert.match(line, /a\/two/, out);
  assert.equal(out.includes(T.onePage), false, out);
});

test('#244 docs: test-options.md says what a run tests for the front (fronts/modules.json)', () => {
  const doc = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'features', 'test-options.md'), 'utf8');
  assert.match(doc, /fronts\/modules\.json/);
  assert.match(doc, /contract\.test\.js/);
});
